import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '../../config/database';
import { authenticate } from '../../middleware/auth';
import { authorizePermission } from '../../middleware/permissions';
import { recordAuditLog } from '../../utils/audit';
import { ConflictError, NotFoundError } from '../../utils/errors';

const doctorOverrideSchema = z.object({
  doctorId: z.string().uuid(),
  customDurationMinutes: z.number().int().min(5).max(240).nullable().optional(),
  customCapacity: z.number().int().min(1).max(50).nullable().optional(),
  customFeeAmount: z.number().min(0).nullable().optional(),
});

const consultationTypeSchema = z.object({
  clinicId: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(150),
  category: z.string().trim().min(2).max(80).default('CONSULTATION'),
  description: z.string().max(1000).optional().default(''),
  estimatedDurationMinutes: z.number().int().min(5).max(240),
  defaultCapacity: z.number().int().min(1).max(50).default(1),
  feeAmount: z.number().min(0).default(0),
  isFollowUpEligible: z.boolean().default(true),
  colorCode: z.string().max(20).default('#0F766E'),
  isActive: z.boolean().optional().default(true),
  doctorIds: z.array(z.string().uuid()).optional(),
  doctorOverrides: z.array(doctorOverrideSchema).optional(),
});

const updateConsultationTypeSchema = consultationTypeSchema.partial();

async function generateTreatmentCode(clinicId: string): Promise<string> {
  const res = await query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM consultation_types WHERE clinic_id = $1`,
    [clinicId]
  );
  const next = Number(res.rows[0]?.cnt ?? 0) + 1;
  return `TRT-${String(next).padStart(3, '0')}`;
}

export async function consultationTypesRoutes(fastify: FastifyInstance) {
  fastify.get('/', async (request, reply) => {
    const q = request.query as { clinicId?: string; doctorId?: string; includeInactive?: string; category?: string };
    const params: unknown[] = [];
    const conditions: string[] = [];

    if (q.clinicId) {
      params.push(q.clinicId);
      conditions.push(`ct.clinic_id = $${params.length}`);
    }
    if (q.includeInactive !== 'true') {
      conditions.push(`ct.is_active = TRUE`);
    }
    if (q.category) {
      params.push(q.category);
      conditions.push(`ct.category = $${params.length}`);
    }

    let joinFilter = '';
    if (q.doctorId) {
      params.push(q.doctorId);
      joinFilter = `JOIN doctor_consultation_types dct_filter
        ON dct_filter.consultation_type_id = ct.id
       AND dct_filter.doctor_id = $${params.length}
       AND dct_filter.is_active = TRUE`;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await query(
      `SELECT ct.*,
              COALESCE(
                (SELECT json_agg(json_build_object(
                  'doctorId', d.id,
                  'doctorName', d.full_name,
                  'specialization', d.specialization,
                  'customDurationMinutes', dct.custom_duration_minutes,
                  'customCapacity', dct.custom_capacity,
                  'customFeeAmount', dct.custom_fee_amount
                ) ORDER BY d.full_name)
                FROM doctor_consultation_types dct
                JOIN doctors d ON d.id = dct.doctor_id
                WHERE dct.consultation_type_id = ct.id AND dct.is_active = TRUE AND d.is_active = TRUE),
                '[]'::json
              ) AS applicable_doctors
       FROM consultation_types ct
       ${joinFilter}
       ${where}
       ORDER BY ct.name ASC`,
      params
    );

    return reply.send({ success: true, data: res.rows });
  });

  fastify.post(
    '/',
    { preHandler: [authenticate, authorizePermission('treatments', 'create')] },
    async (request, reply) => {
      const body = consultationTypeSchema.parse(request.body);
      const clinicId =
        body.clinicId ||
        request.user!.clinicId ||
        (await query<{ id: string }>('SELECT id FROM clinics WHERE is_active = TRUE LIMIT 1')).rows[0]
          ?.id;
      if (!clinicId) throw new NotFoundError('Clinic not found');

      const existing = await query<{ id: string }>(
        'SELECT id FROM consultation_types WHERE clinic_id = $1 AND LOWER(name) = LOWER($2)',
        [clinicId, body.name]
      );
      if (existing.rows[0]) {
        throw new ConflictError('A consultation type with this name already exists');
      }

      const treatmentCode = await generateTreatmentCode(clinicId);

      const created = await withTransaction(async (client) => {
        const res = await query(
          `INSERT INTO consultation_types (
             clinic_id, treatment_code, name, category, description, estimated_duration_minutes,
             default_capacity, fee_amount, is_follow_up_eligible, color_code, is_active
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           RETURNING *`,
          [
            clinicId,
            treatmentCode,
            body.name,
            body.category,
            body.description,
            body.estimatedDurationMinutes,
            body.defaultCapacity,
            body.feeAmount,
            body.isFollowUpEligible,
            body.colorCode,
            body.isActive,
          ],
          client
        );
        const ct = res.rows[0];

        if (body.doctorOverrides && body.doctorOverrides.length > 0) {
          for (const ov of body.doctorOverrides) {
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
                ov.doctorId,
                ct.id,
                ov.customDurationMinutes ?? null,
                ov.customCapacity ?? null,
                ov.customFeeAmount ?? null,
              ],
              client
            );
          }
        } else if (body.doctorIds && body.doctorIds.length > 0) {
          for (const doctorId of body.doctorIds) {
            await query(
              `INSERT INTO doctor_consultation_types (doctor_id, consultation_type_id)
               VALUES ($1, $2) ON CONFLICT DO NOTHING`,
              [doctorId, ct.id],
              client
            );
          }
        }

        await recordAuditLog(
          {
            clinicId,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: 'treatments',
            action: 'CONSULTATION_TYPE_CREATED',
            entityType: 'consultation_type',
            entityId: ct.id as string,
            details: { treatmentCode, name: body.name, feeAmount: body.feeAmount },
            newValues: ct,
            ipAddress: request.ip,
          },
          client
        );

        return ct;
      });

      return reply.status(201).send({ success: true, data: created });
    }
  );

  fastify.patch(
    '/:id',
    { preHandler: [authenticate, authorizePermission('treatments', 'edit')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateConsultationTypeSchema.parse(request.body);

      const existingRes = await query<Record<string, unknown>>(
        'SELECT * FROM consultation_types WHERE id = $1',
        [id]
      );
      const existing = existingRes.rows[0];
      if (!existing) throw new NotFoundError('Consultation type not found');

      const updated = await withTransaction(async (client) => {
        const res = await query(
          `UPDATE consultation_types
           SET name = COALESCE($1, name),
               category = COALESCE($2, category),
               description = COALESCE($3, description),
               estimated_duration_minutes = COALESCE($4, estimated_duration_minutes),
               default_capacity = COALESCE($5, default_capacity),
               fee_amount = COALESCE($6, fee_amount),
               is_follow_up_eligible = COALESCE($7, is_follow_up_eligible),
               color_code = COALESCE($8, color_code),
               is_active = COALESCE($9, is_active),
               updated_at = NOW()
           WHERE id = $10
           RETURNING *`,
          [
            body.name ?? null,
            body.category ?? null,
            body.description ?? null,
            body.estimatedDurationMinutes ?? null,
            body.defaultCapacity ?? null,
            body.feeAmount ?? null,
            body.isFollowUpEligible ?? null,
            body.colorCode ?? null,
            body.isActive ?? null,
            id,
          ],
          client
        );

        if (body.doctorOverrides) {
          await query('DELETE FROM doctor_consultation_types WHERE consultation_type_id = $1', [id], client);
          for (const ov of body.doctorOverrides) {
            await query(
              `INSERT INTO doctor_consultation_types (
                 doctor_id, consultation_type_id, custom_duration_minutes, custom_capacity, custom_fee_amount
               ) VALUES ($1, $2, $3, $4, $5)`,
              [
                ov.doctorId,
                id,
                ov.customDurationMinutes ?? null,
                ov.customCapacity ?? null,
                ov.customFeeAmount ?? null,
              ],
              client
            );
          }
        } else if (body.doctorIds) {
          await query('DELETE FROM doctor_consultation_types WHERE consultation_type_id = $1', [id], client);
          for (const doctorId of body.doctorIds) {
            await query(
              `INSERT INTO doctor_consultation_types (doctor_id, consultation_type_id)
               VALUES ($1, $2) ON CONFLICT DO NOTHING`,
              [doctorId, id],
              client
            );
          }
        }

        await recordAuditLog(
          {
            clinicId: existing.clinic_id as string,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: 'treatments',
            action: 'CONSULTATION_TYPE_UPDATED',
            entityType: 'consultation_type',
            entityId: id,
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
}
