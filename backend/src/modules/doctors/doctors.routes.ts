import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '../../config/database';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { authorizePermission, hasUserPermission } from '../../middleware/permissions';
import { recordAuditLog } from '../../utils/audit';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { getClinicDateStr } from '../../utils/timezone';
import { recalculateAndBroadcastDoctorQueue } from '../queue/queue.service';

const consultationTypeOverrideSchema = z.object({
  consultationTypeId: z.string().uuid(),
  customDurationMinutes: z.number().int().min(5).max(240).nullable().optional(),
  customCapacity: z.number().int().min(1).max(50).nullable().optional(),
  customFeeAmount: z.number().min(0).nullable().optional(),
});

const createDoctorSchema = z.object({
  clinicId: z.string().uuid().optional(),
  fullName: z.string().trim().min(2).max(150),
  specialization: z.string().trim().min(2).max(150),
  qualification: z.string().trim().min(2).max(200),
  medicalRegistrationNumber: z.string().trim().max(80).optional().or(z.literal('')),
  contactPhone: z.string().trim().min(7).max(30),
  email: z.string().trim().email().max(150),
  profileImageUrl: z.string().url().optional().or(z.literal('')),
  bio: z.string().max(1000).optional(),
  consultationFee: z.number().min(0).default(800),
  followUpFee: z.number().min(0).default(500),
  defaultConsultationDurationMinutes: z.number().int().min(5).max(240).default(15),
  maxDailyCapacity: z.number().int().min(1).max(300).default(40),
  isActive: z.boolean().optional().default(true),
  password: z.string().min(8).optional(),
  consultationTypes: z.array(consultationTypeOverrideSchema).optional(),
});

const updateDoctorSchema = createDoctorSchema.omit({ password: true }).partial();

const availabilityStatusSchema = z.object({
  availabilityStatus: z.enum(['AVAILABLE', 'PAUSED', 'ON_BREAK', 'OFFLINE']),
  reason: z.string().max(300).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const doctorSelectSql = `
  d.*,
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', ct.id,
      'treatmentCode', ct.treatment_code,
      'name', ct.name,
      'category', ct.category,
      'description', ct.description,
      'estimatedDurationMinutes', COALESCE(dct.custom_duration_minutes, ct.estimated_duration_minutes),
      'defaultCapacity', COALESCE(dct.custom_capacity, ct.default_capacity),
      'feeAmount', COALESCE(dct.custom_fee_amount, ct.fee_amount),
      'customFeeAmount', dct.custom_fee_amount,
      'baseFeeAmount', ct.fee_amount,
      'colorCode', ct.color_code
    ) ORDER BY ct.name)
    FROM doctor_consultation_types dct
    JOIN consultation_types ct ON ct.id = dct.consultation_type_id
    WHERE dct.doctor_id = d.id AND dct.is_active = TRUE AND ct.is_active = TRUE),
    '[]'::json
  ) AS consultation_types,
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', ds.id,
      'dayOfWeek', ds.day_of_week,
      'startTime', to_char(ds.start_time, 'HH24:MI'),
      'endTime', to_char(ds.end_time, 'HH24:MI'),
      'slotDurationMinutes', ds.slot_duration_minutes,
      'slotCapacity', ds.slot_capacity,
      'isActive', ds.is_active
    ) ORDER BY ds.day_of_week)
    FROM doctor_schedules ds
    WHERE ds.doctor_id = d.id AND ds.is_active = TRUE),
    '[]'::json
  ) AS schedules
`;

async function generateDoctorCode(clinicId: string): Promise<string> {
  const countRes = await query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM doctors WHERE clinic_id = $1`,
    [clinicId]
  );
  const next = Number(countRes.rows[0]?.cnt ?? 0) + 1;
  return `DOC-${String(next).padStart(3, '0')}`;
}

export async function doctorsRoutes(fastify: FastifyInstance) {
  fastify.get('/', async (request, reply) => {
    const q = request.query as { clinicId?: string; includeInactive?: string; search?: string };
    const params: unknown[] = [];
    const conditions: string[] = [];

    if (q.clinicId) {
      params.push(q.clinicId);
      conditions.push(`d.clinic_id = $${params.length}`);
    }
    if (q.includeInactive !== 'true') {
      conditions.push(`d.is_active = TRUE`);
    }
    if (q.search && q.search.trim()) {
      params.push(`%${q.search.trim()}%`);
      const idx = params.length;
      conditions.push(
        `(d.full_name ILIKE $${idx} OR d.specialization ILIKE $${idx} OR COALESCE(d.doctor_code, '') ILIKE $${idx} OR d.email ILIKE $${idx})`
      );
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await query(
      `SELECT ${doctorSelectSql}
       FROM doctors d
       ${where}
       ORDER BY d.full_name ASC`,
      params
    );

    return reply.send({ success: true, data: res.rows });
  });

  fastify.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = await query(
      `SELECT ${doctorSelectSql},
              COALESCE(
                (SELECT json_agg(json_build_object(
                  'id', db.id,
                  'title', db.title,
                  'breakType', db.break_type,
                  'dayOfWeek', db.day_of_week,
                  'breakDate', to_char(db.break_date, 'YYYY-MM-DD'),
                  'startTime', to_char(db.start_time, 'HH24:MI'),
                  'endTime', to_char(db.end_time, 'HH24:MI'),
                  'isActive', db.is_active
                ) ORDER BY db.start_time)
                FROM doctor_breaks db
                WHERE db.doctor_id = d.id AND db.is_active = TRUE),
                '[]'::json
              ) AS breaks
       FROM doctors d
       WHERE d.id = $1`,
      [id]
    );
    if (!res.rows[0]) throw new NotFoundError('Doctor not found');
    return reply.send({ success: true, data: res.rows[0] });
  });

  // Full CRM / ERP profile with appointments, revenue, and performance (Admin & self-Doctor only)
  fastify.get(
    '/:id/profile',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'DOCTOR'), authorizePermission('doctors', 'view')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      if (request.user!.role === 'DOCTOR' && request.user!.doctorId !== id) {
        throw new ForbiddenError('Doctors can only view their own profile');
      }
      const q = request.query as { from?: string; to?: string };

      const docRes = await query(`SELECT ${doctorSelectSql} FROM doctors d WHERE d.id = $1`, [id]);
      const doctor = docRes.rows[0];
      if (!doctor) throw new NotFoundError('Doctor not found');

      if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId !== doctor.clinic_id) {
        throw new ForbiddenError('Cannot access doctor outside your clinic');
      }

      const dateFilterParams: unknown[] = [id];
      let dateClause = '';
      if (q.from && q.to) {
        dateFilterParams.push(q.from, q.to);
        dateClause = `AND a.appointment_date BETWEEN $2::date AND $3::date`;
      }

      const perfRes = await query(
        `SELECT
           COUNT(*)::int AS total_appointments,
           COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_count,
           COUNT(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled_count,
           COUNT(*) FILTER (WHERE status = 'NO_SHOW')::int AS no_show_count,
           COUNT(*) FILTER (WHERE status IN ('ARRIVED', 'WAITING', 'CALLED', 'IN_CONSULTATION'))::int AS active_queue_count,
           COALESCE(ROUND(AVG(cs.actual_duration_minutes)::numeric, 1), $2)::float AS avg_duration_minutes
         FROM appointments a
         LEFT JOIN consultation_sessions cs ON cs.appointment_id = a.id AND cs.completed_at IS NOT NULL
         WHERE a.doctor_id = $1`,
        [id, doctor.default_consultation_duration_minutes]
      );

      const revRes = await query(
        `SELECT
           COALESCE((SELECT SUM(pt.amount_paid) FROM payment_transactions pt WHERE pt.doctor_id = $1), 0)::float AS gross_collections,
           COALESCE((SELECT SUM(pr.refund_amount)
                     FROM payment_refunds pr
                     JOIN payment_transactions pt ON pt.id = pr.payment_transaction_id
                     WHERE pt.doctor_id = $1 AND pr.status = 'COMPLETED'), 0)::float AS total_refunds`,
        [id]
      );
      const gross = Number(revRes.rows[0]?.gross_collections ?? 0);
      const refunds = Number(revRes.rows[0]?.total_refunds ?? 0);

      const apptsRes = await query(
        `SELECT a.id, to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
                a.status, a.booking_source, a.fee_amount, COALESCE(a.booked_at, a.created_at) AS booked_at,
                p.full_name AS patient_name, p.phone AS patient_phone, p.patient_code,
                ct.name AS consultation_type_name,
                t.token_number,
                COALESCE((SELECT SUM(pt.amount_paid) FROM payment_transactions pt WHERE pt.appointment_id = a.id), 0)::float AS paid_amount
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN consultation_types ct ON ct.id = a.consultation_type_id
         LEFT JOIN tokens t ON t.appointment_id = a.id
         WHERE a.doctor_id = $1 ${dateClause}
         ORDER BY a.appointment_date DESC, a.created_at DESC
         LIMIT 50`,
        dateFilterParams
      );

      const leavesRes = await query(
        `SELECT id, to_char(leave_date, 'YYYY-MM-DD') AS leave_date,
                to_char(start_time, 'HH24:MI') AS start_time,
                to_char(end_time, 'HH24:MI') AS end_time,
                leave_type, reason, is_approved
         FROM doctor_leaves WHERE doctor_id = $1 ORDER BY leave_date DESC LIMIT 25`,
        [id]
      );

      return reply.send({
        success: true,
        data: {
          doctor,
          performance: perfRes.rows[0],
          revenue: {
            grossCollections: gross,
            totalRefunds: refunds,
            netRevenue: Number((gross - refunds).toFixed(2)),
          },
          recentAppointments: apptsRes.rows,
          leaves: leavesRes.rows,
        },
      });
    }
  );

  fastify.post(
    '/',
    { preHandler: [authenticate, authorizePermission('doctors', 'create')] },
    async (request, reply) => {
      const body = createDoctorSchema.parse(request.body);
      const clinicId =
        body.clinicId ||
        request.user!.clinicId ||
        (await query<{ id: string }>('SELECT id FROM clinics WHERE is_active = TRUE LIMIT 1')).rows[0]
          ?.id;
      if (!clinicId) throw new NotFoundError('Clinic not found');

      const dup = await query<{ id: string }>(
        'SELECT id FROM doctors WHERE clinic_id = $1 AND LOWER(email) = LOWER($2)',
        [clinicId, body.email]
      );
      if (dup.rows[0]) {
        throw new ConflictError('A doctor with this email already exists in the clinic');
      }

      const doctorCode = await generateDoctorCode(clinicId);

      const doctor = await withTransaction(async (client) => {
        let userId: string | null = null;
        if (body.password) {
          const userDup = await query<{ id: string }>(
            'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
            [body.email],
            client
          );
          if (userDup.rows[0]) {
            throw new ConflictError('A user account with this email already exists');
          }
          const roleRes = await query<{ id: string }>(
            "SELECT id FROM roles WHERE name = 'DOCTOR' LIMIT 1",
            [],
            client
          );
          const hash = await bcrypt.hash(body.password, 10);
          const username = body.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '_') + '_' + doctorCode.toLowerCase();
          const userRes = await query<{ id: string }>(
            `INSERT INTO users (clinic_id, role_id, email, username, password_hash, full_name, phone)
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
            [
              clinicId,
              roleRes.rows[0].id,
              body.email.toLowerCase(),
              username,
              hash,
              body.fullName,
              body.contactPhone,
            ],
            client
          );
          userId = userRes.rows[0].id;

          await query(
            `INSERT INTO staff_profiles (user_id, clinic_id, employee_code, department, designation)
             VALUES ($1, $2, $3, 'Dermatology & Clinical', 'Consultant Dermatologist')
             ON CONFLICT (user_id) DO NOTHING`,
            [userId, clinicId, `EMP-${doctorCode}`],
            client
          );
        }

        const inserted = await query(
          `INSERT INTO doctors (
             clinic_id, user_id, doctor_code, full_name, specialization, qualification,
             medical_registration_number, contact_phone, email, profile_image_url, bio,
             consultation_fee, follow_up_fee,
             default_consultation_duration_minutes, max_daily_capacity, is_active
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
           RETURNING *`,
          [
            clinicId,
            userId,
            doctorCode,
            body.fullName,
            body.specialization,
            body.qualification,
            body.medicalRegistrationNumber || null,
            body.contactPhone,
            body.email.toLowerCase(),
            body.profileImageUrl || null,
            body.bio || null,
            body.consultationFee,
            body.followUpFee,
            body.defaultConsultationDurationMinutes,
            body.maxDailyCapacity,
            body.isActive,
          ],
          client
        );
        const doc = inserted.rows[0];

        if (body.consultationTypes && body.consultationTypes.length > 0) {
          for (const ct of body.consultationTypes) {
            await query(
              `INSERT INTO doctor_consultation_types (
                 doctor_id, consultation_type_id, custom_duration_minutes, custom_capacity, custom_fee_amount
               ) VALUES ($1, $2, $3, $4, $5)
               ON CONFLICT (doctor_id, consultation_type_id) DO UPDATE
               SET custom_duration_minutes = EXCLUDED.custom_duration_minutes,
                   custom_capacity = EXCLUDED.custom_capacity,
                   custom_fee_amount = EXCLUDED.custom_fee_amount,
                   is_active = TRUE`,
              [
                doc.id,
                ct.consultationTypeId,
                ct.customDurationMinutes ?? null,
                ct.customCapacity ?? null,
                ct.customFeeAmount ?? null,
              ],
              client
            );
          }
        }

        await recordAuditLog(
          {
            clinicId,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: 'doctors',
            action: 'DOCTOR_CREATED',
            entityType: 'doctor',
            entityId: doc.id as string,
            details: { doctorCode, fullName: body.fullName },
            newValues: doc,
            ipAddress: request.ip,
          },
          client
        );

        return doc;
      });

      return reply.status(201).send({ success: true, data: doctor });
    }
  );

  fastify.patch(
    '/:id',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateDoctorSchema.parse(request.body);

      const isSelfDoctor = request.user!.role === 'DOCTOR' && request.user!.doctorId === id;
      if (!isSelfDoctor) {
        const canEdit = await hasUserPermission(
          request.user!.id,
          request.user!.role,
          'doctors',
          'edit'
        );
        if (!canEdit) {
          throw new ForbiddenError('Permission denied: requires doctors:edit');
        }
      }

      const existingRes = await query<Record<string, unknown>>(
        'SELECT * FROM doctors WHERE id = $1',
        [id]
      );
      const existing = existingRes.rows[0];
      if (!existing) throw new NotFoundError('Doctor not found');

      if (
        request.user!.role !== 'SUPER_ADMIN' &&
        request.user!.clinicId &&
        existing.clinic_id !== request.user!.clinicId
      ) {
        throw new ForbiddenError('Cannot update doctor outside your clinic');
      }

      const updated = await withTransaction(async (client) => {
        const res = await query(
          `UPDATE doctors
           SET full_name = COALESCE($1, full_name),
               specialization = COALESCE($2, specialization),
               qualification = COALESCE($3, qualification),
               medical_registration_number = COALESCE($4, medical_registration_number),
               contact_phone = COALESCE($5, contact_phone),
               email = COALESCE($6, email),
               profile_image_url = COALESCE($7, profile_image_url),
               bio = COALESCE($8, bio),
               consultation_fee = COALESCE($9, consultation_fee),
               follow_up_fee = COALESCE($10, follow_up_fee),
               default_consultation_duration_minutes = COALESCE($11, default_consultation_duration_minutes),
               max_daily_capacity = COALESCE($12, max_daily_capacity),
               is_active = COALESCE($13, is_active),
               updated_at = NOW()
           WHERE id = $14
           RETURNING *`,
          [
            body.fullName ?? null,
            body.specialization ?? null,
            body.qualification ?? null,
            body.medicalRegistrationNumber === undefined ? null : body.medicalRegistrationNumber || null,
            body.contactPhone ?? null,
            body.email ? body.email.toLowerCase() : null,
            body.profileImageUrl === undefined ? null : body.profileImageUrl || null,
            body.bio ?? null,
            body.consultationFee ?? null,
            body.followUpFee ?? null,
            body.defaultConsultationDurationMinutes ?? null,
            body.maxDailyCapacity ?? null,
            request.user!.role === 'DOCTOR' ? null : body.isActive ?? null,
            id,
          ],
          client
        );

        if (existing.user_id && body.isActive !== undefined && request.user!.role !== 'DOCTOR') {
          await query(
            `UPDATE users SET is_active = $1, updated_at = NOW() WHERE id = $2`,
            [body.isActive, existing.user_id],
            client
          );
        }

        if (body.consultationTypes && request.user!.role !== 'DOCTOR') {
          await query('DELETE FROM doctor_consultation_types WHERE doctor_id = $1', [id], client);
          for (const ct of body.consultationTypes) {
            await query(
              `INSERT INTO doctor_consultation_types (
                 doctor_id, consultation_type_id, custom_duration_minutes, custom_capacity, custom_fee_amount
               ) VALUES ($1, $2, $3, $4, $5)`,
              [
                id,
                ct.consultationTypeId,
                ct.customDurationMinutes ?? null,
                ct.customCapacity ?? null,
                ct.customFeeAmount ?? null,
              ],
              client
            );
          }
        }

        await recordAuditLog(
          {
            clinicId: existing.clinic_id as string,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: 'doctors',
            action: 'DOCTOR_UPDATED',
            entityType: 'doctor',
            entityId: id,
            details: body as Record<string, unknown>,
            oldValues: existing,
            newValues: res.rows[0],
            ipAddress: request.ip,
          },
          client
        );

        return res.rows[0];
      });

      return reply.send({ success: true, data: updated });
    }
  );

  // Pause / resume consultation availability or set ON_BREAK / OFFLINE
  fastify.patch(
    '/:id/availability-status',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = availabilityStatusSchema.parse(request.body);

      const isSelfDoctor = request.user!.role === 'DOCTOR' && request.user!.doctorId === id;
      if (!isSelfDoctor && !['SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST'].includes(request.user!.role)) {
        const canEdit = await hasUserPermission(request.user!.id, request.user!.role, 'doctors', 'edit');
        if (!canEdit) throw new ForbiddenError('Insufficient permissions to update doctor availability');
      }

      const isAvailable = body.availabilityStatus === 'AVAILABLE';
      const res = await query<{
        id: string;
        clinic_id: string;
        availability_status: string;
        is_available_for_consultation: boolean;
      }>(
        `UPDATE doctors
         SET availability_status = $1,
             is_available_for_consultation = $2,
             status_reason = $3,
             paused_at = CASE WHEN $2 THEN NULL ELSE NOW() END,
             updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [body.availabilityStatus, isAvailable, body.reason ?? null, id]
      );
      if (!res.rows[0]) throw new NotFoundError('Doctor not found');

      await recordAuditLog({
        clinicId: res.rows[0].clinic_id,
        actorUserId: request.user!.id,
        actorRole: request.user!.role,
        module: 'doctors',
        action: 'DOCTOR_AVAILABILITY_CHANGED',
        entityType: 'doctor',
        entityId: id,
        details: body,
        ipAddress: request.ip,
      });

      const targetDate = body.date || getClinicDateStr();
      await recalculateAndBroadcastDoctorQueue(id, targetDate);

      return reply.send({ success: true, data: res.rows[0] });
    }
  );
}
