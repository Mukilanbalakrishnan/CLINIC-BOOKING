import { z } from 'zod';
import { FastifyInstance } from 'fastify';
import { query, withTransaction } from '../../config/database';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { recordAuditLog } from '../../utils/audit';
import { NotFoundError } from '../../utils/errors';

const updateSettingsSchema = z.object({
  historicalLookbackDays: z.number().int().min(1).max(365).optional(),
  checkInEarlyWindowMinutes: z.number().int().min(0).max(720).optional(),
  lateArrivalGraceMinutes: z.number().int().min(0).max(180).optional(),
  allowOnlineCancelHoursBefore: z.number().int().min(0).max(168).optional(),
  emergencyPriorityMode: z
    .enum(['IMMEDIATE_NEXT', 'TOP_OF_QUEUE', 'PRIORITY_WEIGHTED'])
    .optional(),
  defaultSlotCapacity: z.number().int().min(1).max(50).optional(),
  defaultConsultationDurationMinutes: z.number().int().min(5).max(240).optional(),
  notificationsEnabled: z.boolean().optional(),
  whatsappEnabled: z.boolean().optional(),
  smsEnabled: z.boolean().optional(),
});

const createClinicSchema = z.object({
  name: z.string().trim().min(2).max(150),
  code: z.string().trim().min(2).max(30).toUpperCase(),
  address: z.string().trim().min(3),
  city: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(7).max(30),
  email: z.string().trim().email().max(150),
  timezone: z.string().trim().default('Asia/Kolkata'),
});

export async function getClinicSettings(clinicId: string) {
  const res = await query(
    `SELECT cs.*, c.name AS clinic_name, c.code AS clinic_code, c.timezone
     FROM clinic_settings cs
     JOIN clinics c ON c.id = cs.clinic_id
     WHERE cs.clinic_id = $1`,
    [clinicId]
  );
  if (!res.rows[0]) {
    throw new NotFoundError('Clinic settings not found');
  }
  return res.rows[0];
}

export async function settingsRoutes(fastify: FastifyInstance) {
  // Public clinic summary for patient portal
  fastify.get('/clinics', async (_request, reply) => {
    const res = await query(
      `SELECT id, name, code, address, city, phone, email, timezone, is_active
       FROM clinics WHERE is_active = TRUE ORDER BY created_at ASC`
    );
    return reply.send({ success: true, data: res.rows });
  });

  fastify.post(
    '/clinics',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN')] },
    async (request, reply) => {
      const body = createClinicSchema.parse(request.body);
      const clinic = await withTransaction(async (client) => {
        const res = await query(
          `INSERT INTO clinics (name, code, address, city, phone, email, timezone)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *`,
          [body.name, body.code, body.address, body.city, body.phone, body.email, body.timezone],
          client
        );
        const created = res.rows[0];
        await query(
          `INSERT INTO clinic_settings (clinic_id) VALUES ($1) ON CONFLICT DO NOTHING`,
          [created.id],
          client
        );
        await recordAuditLog(
          {
            clinicId: created.id,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            action: 'CLINIC_CREATED',
            entityType: 'clinic',
            entityId: created.id,
            ipAddress: request.ip,
          },
          client
        );
        return created;
      });
      return reply.status(201).send({ success: true, data: clinic });
    }
  );

  fastify.get(
    '/',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')] },
    async (request, reply) => {
      const clinicId =
        (request.query as { clinicId?: string }).clinicId ||
        request.user!.clinicId ||
        (await query<{ id: string }>('SELECT id FROM clinics WHERE is_active = TRUE LIMIT 1')).rows[0]
          ?.id;
      if (!clinicId) throw new NotFoundError('No active clinic found');
      const settings = await getClinicSettings(clinicId);
      return reply.send({ success: true, data: settings });
    }
  );

  fastify.patch(
    '/',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN')] },
    async (request, reply) => {
      const body = updateSettingsSchema.parse(request.body);
      const clinicId =
        (request.query as { clinicId?: string }).clinicId ||
        request.user!.clinicId ||
        (await query<{ id: string }>('SELECT id FROM clinics WHERE is_active = TRUE LIMIT 1')).rows[0]
          ?.id;
      if (!clinicId) throw new NotFoundError('No active clinic found');

      const res = await query(
        `UPDATE clinic_settings
         SET historical_lookback_days = COALESCE($1, historical_lookback_days),
             check_in_early_window_minutes = COALESCE($2, check_in_early_window_minutes),
             late_arrival_grace_minutes = COALESCE($3, late_arrival_grace_minutes),
             allow_online_cancel_hours_before = COALESCE($4, allow_online_cancel_hours_before),
             emergency_priority_mode = COALESCE($5, emergency_priority_mode),
             default_slot_capacity = COALESCE($6, default_slot_capacity),
             default_consultation_duration_minutes = COALESCE($7, default_consultation_duration_minutes),
             notifications_enabled = COALESCE($8, notifications_enabled),
             whatsapp_enabled = COALESCE($9, whatsapp_enabled),
             sms_enabled = COALESCE($10, sms_enabled),
             updated_at = NOW()
         WHERE clinic_id = $11
         RETURNING *`,
        [
          body.historicalLookbackDays ?? null,
          body.checkInEarlyWindowMinutes ?? null,
          body.lateArrivalGraceMinutes ?? null,
          body.allowOnlineCancelHoursBefore ?? null,
          body.emergencyPriorityMode ?? null,
          body.defaultSlotCapacity ?? null,
          body.defaultConsultationDurationMinutes ?? null,
          body.notificationsEnabled ?? null,
          body.whatsappEnabled ?? null,
          body.smsEnabled ?? null,
          clinicId,
        ]
      );
      if (!res.rows[0]) throw new NotFoundError('Clinic settings not found');

      await recordAuditLog({
        clinicId,
        actorUserId: request.user!.id,
        actorRole: request.user!.role,
        action: 'SETTINGS_UPDATED',
        entityType: 'clinic_settings',
        entityId: res.rows[0].id as string,
        details: body,
        ipAddress: request.ip,
      });

      return reply.send({ success: true, data: res.rows[0] });
    }
  );
}
