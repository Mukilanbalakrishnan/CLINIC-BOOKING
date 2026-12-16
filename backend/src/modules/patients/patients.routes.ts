import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '../../config/database';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { authorizePermission, hasUserPermission } from '../../middleware/permissions';
import { recordAuditLog } from '../../utils/audit';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';

const createPatientSchema = z.object({
  fullName: z.string().trim().min(2).max(150),
  phone: z.string().trim().min(7).max(30),
  email: z.string().trim().email().max(150).optional().or(z.literal('')),
  address: z.string().max(500).optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  gender: z.enum(['FEMALE', 'MALE', 'OTHER', 'PREFER_NOT_TO_SAY']).optional(),
  skinType: z.string().max(80).optional(),
  allergies: z.string().max(500).optional(),
  medicalNotes: z.string().max(1000).optional(),
  emergencyContact: z.string().max(100).optional(),
  clinicId: z.string().uuid().optional(),
  createLoginAccount: z.boolean().optional(),
  password: z.string().min(8).max(100).optional(),
});

const updatePatientSchema = createPatientSchema.partial();

const credentialsSchema = z.object({
  email: z.string().trim().email().max(150).optional(),
  newPassword: z.string().min(8).max(100).optional(),
  isActive: z.boolean().optional(),
});

async function generatePatientCode(clinicId: string): Promise<string> {
  const res = await query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM patients WHERE clinic_id = $1`,
    [clinicId]
  );
  const next = Number(res.rows[0]?.cnt ?? 0) + 1;
  return `PAT-${String(next).padStart(4, '0')}`;
}

export async function patientsRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/',
    { preHandler: [authenticate, authorizePermission('patients', 'view')] },
    async (request, reply) => {
      const q = request.query as {
        search?: string;
        clinicId?: string;
        accountStatus?: string;
        page?: string;
        limit?: string;
      };
      const page = Math.max(1, Number(q.page || 1));
      const limit = Math.min(100, Math.max(1, Number(q.limit || 25)));
      const offset = (page - 1) * limit;

      const clinicId =
        request.user!.role === 'SUPER_ADMIN' ? q.clinicId || null : request.user!.clinicId;

      const params: unknown[] = [];
      const conditions: string[] = [];

      if (clinicId) {
        params.push(clinicId);
        conditions.push(`p.clinic_id = $${params.length}`);
      }
      if (q.search && q.search.trim()) {
        params.push(`%${q.search.trim()}%`);
        const idx = params.length;
        conditions.push(
          `(p.full_name ILIKE $${idx} OR p.phone ILIKE $${idx} OR COALESCE(p.email, '') ILIKE $${idx} OR COALESCE(p.patient_code, '') ILIKE $${idx})`
        );
      }
      if (q.accountStatus === 'ACTIVE') {
        conditions.push(`u.id IS NOT NULL AND u.is_active = TRUE`);
      } else if (q.accountStatus === 'INACTIVE') {
        conditions.push(`u.id IS NOT NULL AND u.is_active = FALSE`);
      } else if (q.accountStatus === 'WALK_IN') {
        conditions.push(`u.id IS NULL`);
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await query<{ total: string }>(
        `SELECT COUNT(*) AS total
         FROM patients p
         LEFT JOIN users u ON u.id = p.user_id
         ${where}`,
        params
      );

      params.push(limit, offset);
      const listRes = await query(
        `SELECT p.*,
                u.is_active AS account_is_active,
                u.last_login_at,
                (u.id IS NOT NULL) AS has_login_account,
                (SELECT COUNT(*)::int FROM appointments a WHERE a.patient_id = p.id) AS total_appointments,
                COALESCE((SELECT SUM(a.fee_amount) FROM appointments a WHERE a.patient_id = p.id AND a.status NOT IN ('CANCELLED', 'RESCHEDULED')), 0)::float AS total_billed,
                COALESCE((SELECT SUM(pt.amount_paid) FROM payment_transactions pt WHERE pt.patient_id = p.id), 0)::float AS total_paid,
                COALESCE((SELECT SUM(pr.refund_amount) FROM payment_refunds pr WHERE pr.patient_id = p.id AND pr.status = 'COMPLETED'), 0)::float AS total_refunded
         FROM patients p
         LEFT JOIN users u ON u.id = p.user_id
         ${where}
         ORDER BY p.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      return reply.send({
        success: true,
        data: listRes.rows,
        meta: {
          page,
          limit,
          total: Number(countRes.rows[0]?.total || 0),
        },
      });
    }
  );

  fastify.post(
    '/',
    { preHandler: [authenticate, authorizePermission('patients', 'create')] },
    async (request, reply) => {
      const body = createPatientSchema.parse(request.body);
      const clinicId =
        body.clinicId ||
        request.user!.clinicId ||
        (await query<{ id: string }>('SELECT id FROM clinics WHERE is_active = TRUE LIMIT 1')).rows[0]
          ?.id;
      if (!clinicId) throw new NotFoundError('Clinic not found');

      const existing = await query<{
        id: string;
        full_name: string;
        phone: string;
        email: string | null;
        patient_code: string | null;
      }>(
        `SELECT id, full_name, phone, email, patient_code
         FROM patients
         WHERE clinic_id = $1 AND REGEXP_REPLACE(phone, '[^0-9+]', '', 'g') = REGEXP_REPLACE($2, '[^0-9+]', '', 'g')
         LIMIT 1`,
        [clinicId, body.phone]
      );
      if (existing.rows[0]) {
        const p = existing.rows[0];
        throw new ConflictError(
          `A patient with this phone number is already registered (${p.full_name})`,
          {
            field: 'phone',
            existingPatient: {
              id: p.id,
              full_name: p.full_name,
              phone: p.phone,
              email: p.email,
              patient_code: p.patient_code,
            },
          }
        );
      }

      if (body.email && body.email.trim()) {
        const dupEmail = await query<{
          id: string;
          full_name: string;
          phone: string;
          email: string | null;
          patient_code: string | null;
        }>(
          'SELECT id, full_name, phone, email, patient_code FROM patients WHERE clinic_id = $1 AND LOWER(email) = LOWER($2) LIMIT 1',
          [clinicId, body.email.trim()]
        );
        if (dupEmail.rows[0]) {
          const p = dupEmail.rows[0];
          throw new ConflictError(
            `A patient with this email address is already registered (${p.full_name})`,
            {
              field: 'email',
              existingPatient: {
                id: p.id,
                full_name: p.full_name,
                phone: p.phone,
                email: p.email,
                patient_code: p.patient_code,
              },
            }
          );
        }
      }

      const patientCode = await generatePatientCode(clinicId);

      const created = await withTransaction(async (client) => {
        let userId: string | null = null;
        if (body.createLoginAccount && body.email && body.password) {
          const dupUser = await query<{ id: string }>(
            'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
            [body.email.trim()],
            client
          );
          if (dupUser.rows[0]) {
            throw new ConflictError('A user account with this email already exists');
          }
          const roleRes = await query<{ id: string }>(
            "SELECT id FROM roles WHERE name = 'PATIENT' LIMIT 1",
            [],
            client
          );
          const hash = await bcrypt.hash(body.password, 10);
          const uRes = await query<{ id: string }>(
            `INSERT INTO users (clinic_id, role_id, email, password_hash, full_name, phone)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
            [clinicId, roleRes.rows[0].id, body.email.trim().toLowerCase(), hash, body.fullName, body.phone],
            client
          );
          userId = uRes.rows[0].id;
        }

        const res = await query(
          `INSERT INTO patients (
             clinic_id, user_id, patient_code, full_name, phone, email, address, date_of_birth, gender,
             skin_type, allergies, medical_notes, emergency_contact
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           RETURNING *`,
          [
            clinicId,
            userId,
            patientCode,
            body.fullName,
            body.phone,
            body.email ? body.email.trim().toLowerCase() : null,
            body.address ?? null,
            body.dateOfBirth || null,
            body.gender ?? null,
            body.skinType ?? null,
            body.allergies ?? null,
            body.medicalNotes ?? null,
            body.emergencyContact ?? null,
          ],
          client
        );

        await recordAuditLog(
          {
            clinicId,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: 'patients',
            action: 'PATIENT_CREATED',
            entityType: 'patient',
            entityId: res.rows[0].id as string,
            details: { patientCode, fullName: body.fullName, phone: body.phone },
            newValues: res.rows[0],
            ipAddress: request.ip,
          },
          client
        );

        return res.rows[0];
      });

      return reply.status(201).send({ success: true, data: created });
    }
  );

  fastify.get('/:id', { preHandler: [authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = await query(
      `SELECT p.*, u.is_active AS account_is_active, u.last_login_at, (u.id IS NOT NULL) AS has_login_account
       FROM patients p
       LEFT JOIN users u ON u.id = p.user_id
       WHERE p.id = $1 LIMIT 1`,
      [id]
    );
    const patient = res.rows[0];
    if (!patient) throw new NotFoundError('Patient not found');

    if (request.user!.role === 'PATIENT') {
      if (request.user!.patientId !== patient.id) {
        throw new ForbiddenError('You can only view your own patient profile');
      }
    } else if (
      request.user!.role !== 'SUPER_ADMIN' &&
      request.user!.clinicId !== patient.clinic_id
    ) {
      throw new ForbiddenError('Cannot access patient outside your clinic');
    }

    return reply.send({ success: true, data: patient });
  });

  fastify.get(
    '/:id/summary',
    { preHandler: [authenticate, authorizePermission('patients', 'view')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const pRes = await query(
        `SELECT p.*, u.is_active AS account_is_active, u.last_login_at, (u.id IS NOT NULL) AS has_login_account
         FROM patients p
         LEFT JOIN users u ON u.id = p.user_id
         WHERE p.id = $1 LIMIT 1`,
        [id]
      );
      const patient = pRes.rows[0];
      if (!patient) throw new NotFoundError('Patient not found');

      if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId !== patient.clinic_id) {
        throw new ForbiddenError('Cannot access patient outside your clinic');
      }

      const [apptsRes, tokensRes, paymentsRes, refundsRes] = await Promise.all([
        query(
          `SELECT a.id, to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
                  COALESCE(a.booked_at, a.created_at) AS booked_at,
                  a.status, a.booking_source, a.fee_amount, a.notes,
                  d.full_name AS doctor_name, ct.name AS consultation_type_name,
                  t.token_number,
                  COALESCE((SELECT SUM(pt.amount_paid) FROM payment_transactions pt WHERE pt.appointment_id = a.id), 0)::float AS paid_amount
           FROM appointments a
           JOIN doctors d ON d.id = a.doctor_id
           JOIN consultation_types ct ON ct.id = a.consultation_type_id
           LEFT JOIN tokens t ON t.appointment_id = a.id
           WHERE a.patient_id = $1
           ORDER BY a.appointment_date DESC, a.created_at DESC`,
          [id]
        ),
        query(
          `SELECT t.id, t.token_number, t.token_sequence, to_char(t.appointment_date, 'YYYY-MM-DD') AS appointment_date,
                  t.booking_source, t.status, t.checked_in_at, t.called_at,
                  t.consultation_started_at, t.consultation_completed_at,
                  d.full_name AS doctor_name
           FROM tokens t
           JOIN doctors d ON d.id = t.doctor_id
           WHERE t.patient_id = $1
           ORDER BY t.appointment_date DESC, t.token_sequence DESC`,
          [id]
        ),
        query(
          `SELECT pt.*, d.full_name AS doctor_name, ct.name AS consultation_type_name,
                  u.full_name AS recorded_by_name, r.receipt_number
           FROM payment_transactions pt
           JOIN doctors d ON d.id = pt.doctor_id
           JOIN consultation_types ct ON ct.id = pt.consultation_type_id
           LEFT JOIN users u ON u.id = pt.recorded_by_user_id
           LEFT JOIN receipts r ON r.payment_transaction_id = pt.id
           WHERE pt.patient_id = $1
           ORDER BY pt.payment_date DESC`,
          [id]
        ),
        query(
          `SELECT pr.*, u.full_name AS refunded_by_name
           FROM payment_refunds pr
           LEFT JOIN users u ON u.id = pr.refunded_by_user_id
           WHERE pr.patient_id = $1
           ORDER BY pr.refunded_at DESC`,
          [id]
        ),
      ]);

      const totalBilled = apptsRes.rows
        .filter((a) => !['CANCELLED', 'RESCHEDULED'].includes(a.status as string))
        .reduce((sum, a) => sum + Number(a.fee_amount || 0), 0);
      const totalPaid = paymentsRes.rows.reduce((sum, p) => sum + Number(p.amount_paid || 0), 0);
      const totalRefunded = refundsRes.rows
        .filter((r) => r.status === 'COMPLETED')
        .reduce((sum, r) => sum + Number(r.refund_amount || 0), 0);

      return reply.send({
        success: true,
        data: {
          patient,
          appointments: apptsRes.rows,
          tokens: tokensRes.rows,
          payments: paymentsRes.rows,
          refunds: refundsRes.rows,
          financialSummary: {
            totalBilled: Number(totalBilled.toFixed(2)),
            totalPaid: Number(totalPaid.toFixed(2)),
            totalRefunded: Number(totalRefunded.toFixed(2)),
            netPaid: Number((totalPaid - totalRefunded).toFixed(2)),
            outstandingBalance: Number(Math.max(0, totalBilled - (totalPaid - totalRefunded)).toFixed(2)),
          },
        },
      });
    }
  );

  fastify.patch('/:id', { preHandler: [authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = updatePatientSchema.parse(request.body);

    const existingRes = await query<Record<string, unknown>>(
      'SELECT * FROM patients WHERE id = $1 LIMIT 1',
      [id]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Patient not found');

    if (request.user!.role === 'PATIENT') {
      if (request.user!.patientId !== existing.id) {
        throw new ForbiddenError('You can only update your own profile');
      }
    } else {
      const canEdit = await hasUserPermission(request.user!.id, request.user!.role, 'patients', 'edit');
      if (!canEdit) throw new ForbiddenError('Permission denied: requires patients:edit');
      if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId !== existing.clinic_id) {
        throw new ForbiddenError('Cannot update patient outside your clinic');
      }
    }

    const updated = await query(
      `UPDATE patients
       SET full_name = COALESCE($1, full_name),
           phone = COALESCE($2, phone),
           email = COALESCE($3, email),
           address = COALESCE($4, address),
           date_of_birth = COALESCE($5, date_of_birth),
           gender = COALESCE($6, gender),
           skin_type = COALESCE($7, skin_type),
           allergies = COALESCE($8, allergies),
           medical_notes = COALESCE($9, medical_notes),
           emergency_contact = COALESCE($10, emergency_contact),
           updated_at = NOW()
       WHERE id = $11
       RETURNING *`,
      [
        body.fullName ?? null,
        body.phone ?? null,
        body.email ? body.email.trim().toLowerCase() : null,
        body.address ?? null,
        body.dateOfBirth || null,
        body.gender ?? null,
        body.skinType ?? null,
        body.allergies ?? null,
        request.user!.role === 'PATIENT' ? null : body.medicalNotes ?? null,
        body.emergencyContact ?? null,
        id,
      ]
    );

    if (existing.user_id && (body.fullName || body.phone)) {
      await query('UPDATE users SET full_name = COALESCE($1, full_name), phone = COALESCE($2, phone) WHERE id = $3', [
        body.fullName ?? null,
        body.phone ?? null,
        existing.user_id,
      ]);
    }

    await recordAuditLog({
      clinicId: existing.clinic_id as string,
      actorUserId: request.user!.id,
      actorRole: request.user!.role,
      module: 'patients',
      action: 'PATIENT_UPDATED',
      entityType: 'patient',
      entityId: id,
      oldValues: existing,
      newValues: updated.rows[0],
      ipAddress: request.ip,
    });

    return reply.send({ success: true, data: updated.rows[0] });
  });

  fastify.post(
    '/:id/credentials',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST'), authorizePermission('patients', 'edit')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = credentialsSchema.parse(request.body);

      const pRes = await query<{
        id: string;
        clinic_id: string;
        user_id: string | null;
        full_name: string;
        phone: string;
        email: string | null;
      }>(`SELECT * FROM patients WHERE id = $1 LIMIT 1`, [id]);
      const patient = pRes.rows[0];
      if (!patient) throw new NotFoundError('Patient not found');

      if (request.user!.role !== 'SUPER_ADMIN' && patient.clinic_id !== request.user!.clinicId) {
        throw new ForbiddenError('Cannot manage patient outside your clinic');
      }

      const result = await withTransaction(async (client) => {
        if (patient.user_id) {
          if (body.newPassword) {
            const hash = await bcrypt.hash(body.newPassword, 10);
            await query(`UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`, [hash, patient.user_id], client);
            await query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [patient.user_id], client);
          }
          if (body.isActive !== undefined) {
            await query(`UPDATE users SET is_active = $1, updated_at = NOW() WHERE id = $2`, [body.isActive, patient.user_id], client);
          }
          if (body.email) {
            await query(`UPDATE users SET email = $1, updated_at = NOW() WHERE id = $2`, [body.email.toLowerCase(), patient.user_id], client);
            await query(`UPDATE patients SET email = $1, updated_at = NOW() WHERE id = $2`, [body.email.toLowerCase(), id], client);
          }
        } else {
          const email = body.email?.toLowerCase() || patient.email?.toLowerCase();
          if (!email || !body.newPassword) {
            throw new ConflictError('Email and initial password are required to create a patient login account');
          }
          const dupUser = await query<{ id: string }>(
            'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
            [email],
            client
          );
          if (dupUser.rows[0]) {
            throw new ConflictError('An account with this email already exists');
          }
          const roleRes = await query<{ id: string }>("SELECT id FROM roles WHERE name = 'PATIENT' LIMIT 1", [], client);
          const hash = await bcrypt.hash(body.newPassword, 10);
          const uRes = await query<{ id: string }>(
            `INSERT INTO users (clinic_id, role_id, email, password_hash, full_name, phone, is_active)
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
            [patient.clinic_id, roleRes.rows[0].id, email, hash, patient.full_name, patient.phone, body.isActive ?? true],
            client
          );
          await query(`UPDATE patients SET user_id = $1, email = $2, updated_at = NOW() WHERE id = $3`, [uRes.rows[0].id, email, id], client);
        }

        await recordAuditLog(
          {
            clinicId: patient.clinic_id,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: 'patients',
            action: 'PATIENT_CREDENTIALS_UPDATED',
            entityType: 'patient',
            entityId: id,
            details: { resetPassword: Boolean(body.newPassword), isActive: body.isActive },
            ipAddress: request.ip,
          },
          client
        );

        const refreshed = await query(
          `SELECT p.*, u.is_active AS account_is_active, (u.id IS NOT NULL) AS has_login_account
           FROM patients p LEFT JOIN users u ON u.id = p.user_id WHERE p.id = $1`,
          [id],
          client
        );
        return refreshed.rows[0];
      });

      return reply.send({ success: true, data: result });
    }
  );
}
