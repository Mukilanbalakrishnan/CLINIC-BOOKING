import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '../../config/database';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { recordAuditLog } from '../../utils/audit';
import { getClinicDateStr } from '../../utils/timezone';
import { BadRequestError, NotFoundError } from '../../utils/errors';
import { recalculateAndBroadcastDoctorQueue } from '../queue/queue.service';

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

const upsertScheduleSchema = z.object({
  doctorId: z.string().uuid(),
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(timeRegex),
  endTime: z.string().regex(timeRegex),
  slotDurationMinutes: z.number().int().min(5).max(240).default(15),
  slotCapacity: z.number().int().min(1).max(50).nullable().optional(),
  isActive: z.boolean().default(true),
});

const updateScheduleSchema = upsertScheduleSchema
  .omit({ doctorId: true, dayOfWeek: true })
  .partial();

const createBreakSchema = z.object({
  doctorId: z.string().uuid(),
  title: z.string().trim().min(2).max(120),
  breakType: z.enum(['LUNCH', 'BREAK', 'TEMPORARY_UNAVAILABILITY']).default('BREAK'),
  dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
  breakDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  startTime: z.string().regex(timeRegex),
  endTime: z.string().regex(timeRegex),
});

const createLeaveSchema = z.object({
  doctorId: z.string().uuid(),
  leaveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(timeRegex).nullable().optional(),
  endTime: z.string().regex(timeRegex).nullable().optional(),
  leaveType: z.enum(['HOLIDAY', 'LEAVE', 'CONFERENCE', 'EMERGENCY']).default('LEAVE'),
  reason: z.string().max(500).default(''),
});

export async function schedulesRoutes(fastify: FastifyInstance) {
  fastify.get('/', async (request, reply) => {
    const q = request.query as { doctorId?: string };
    const params: unknown[] = [];
    const where = q.doctorId ? `WHERE ds.doctor_id = $1` : '';
    if (q.doctorId) params.push(q.doctorId);

    const schedulesRes = await query(
      `SELECT ds.id, ds.doctor_id, d.full_name AS doctor_name, ds.day_of_week,
              to_char(ds.start_time, 'HH24:MI') AS start_time,
              to_char(ds.end_time, 'HH24:MI') AS end_time,
              ds.slot_duration_minutes, ds.slot_capacity, ds.is_active
       FROM doctor_schedules ds
       JOIN doctors d ON d.id = ds.doctor_id
       ${where}
       ORDER BY d.full_name ASC, ds.day_of_week ASC`,
      params
    );

    const breaksWhere = q.doctorId ? `WHERE db.doctor_id = $1 AND db.is_active = TRUE` : `WHERE db.is_active = TRUE`;
    const breaksRes = await query(
      `SELECT db.id, db.doctor_id, db.title, db.break_type, db.day_of_week,
              to_char(db.break_date, 'YYYY-MM-DD') AS break_date,
              to_char(db.start_time, 'HH24:MI') AS start_time,
              to_char(db.end_time, 'HH24:MI') AS end_time,
              db.is_active
       FROM doctor_breaks db
       ${breaksWhere}
       ORDER BY db.start_time ASC`,
      params
    );

    const leavesWhere = q.doctorId ? `WHERE dl.doctor_id = $1` : '';
    const leavesRes = await query(
      `SELECT dl.id, dl.doctor_id,
              to_char(dl.leave_date, 'YYYY-MM-DD') AS leave_date,
              to_char(dl.start_time, 'HH24:MI') AS start_time,
              to_char(dl.end_time, 'HH24:MI') AS end_time,
              dl.leave_type, dl.reason, dl.is_approved
       FROM doctor_leaves dl
       ${leavesWhere}
       ORDER BY dl.leave_date DESC`,
      params
    );

    return reply.send({
      success: true,
      data: {
        schedules: schedulesRes.rows,
        breaks: breaksRes.rows,
        leaves: leavesRes.rows,
      },
    });
  });

  fastify.post(
    '/',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN')] },
    async (request, reply) => {
      const body = upsertScheduleSchema.parse(request.body);
      if (body.endTime <= body.startTime) {
        throw new BadRequestError('End time must be after start time');
      }

      const docRes = await query<{ clinic_id: string }>('SELECT clinic_id FROM doctors WHERE id = $1', [
        body.doctorId,
      ]);
      if (!docRes.rows[0]) throw new NotFoundError('Doctor not found');

      const res = await query(
        `INSERT INTO doctor_schedules (
           doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, slot_capacity, is_active
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (doctor_id, day_of_week) DO UPDATE
         SET start_time = EXCLUDED.start_time,
             end_time = EXCLUDED.end_time,
             slot_duration_minutes = EXCLUDED.slot_duration_minutes,
             slot_capacity = EXCLUDED.slot_capacity,
             is_active = EXCLUDED.is_active,
             updated_at = NOW()
         RETURNING id, doctor_id, day_of_week,
                   to_char(start_time, 'HH24:MI') AS start_time,
                   to_char(end_time, 'HH24:MI') AS end_time,
                   slot_duration_minutes, slot_capacity, is_active`,
        [
          body.doctorId,
          body.dayOfWeek,
          body.startTime,
          body.endTime,
          body.slotDurationMinutes,
          body.slotCapacity ?? null,
          body.isActive,
        ]
      );

      await recordAuditLog({
        clinicId: docRes.rows[0].clinic_id,
        actorUserId: request.user!.id,
        actorRole: request.user!.role,
        action: 'SCHEDULE_UPSERTED',
        entityType: 'doctor_schedule',
        entityId: res.rows[0].id as string,
        details: body,
        ipAddress: request.ip,
      });

      return reply.status(201).send({ success: true, data: res.rows[0] });
    }
  );

  fastify.patch(
    '/:id',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateScheduleSchema.parse(request.body);

      const res = await query(
        `UPDATE doctor_schedules
         SET start_time = COALESCE($1, start_time),
             end_time = COALESCE($2, end_time),
             slot_duration_minutes = COALESCE($3, slot_duration_minutes),
             slot_capacity = COALESCE($4, slot_capacity),
             is_active = COALESCE($5, is_active),
             updated_at = NOW()
         WHERE id = $6
         RETURNING id, doctor_id, day_of_week,
                   to_char(start_time, 'HH24:MI') AS start_time,
                   to_char(end_time, 'HH24:MI') AS end_time,
                   slot_duration_minutes, slot_capacity, is_active`,
        [
          body.startTime ?? null,
          body.endTime ?? null,
          body.slotDurationMinutes ?? null,
          body.slotCapacity ?? null,
          body.isActive ?? null,
          id,
        ]
      );
      if (!res.rows[0]) throw new NotFoundError('Schedule not found');

      return reply.send({ success: true, data: res.rows[0] });
    }
  );

  fastify.post(
    '/breaks',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')] },
    async (request, reply) => {
      const body = createBreakSchema.parse(request.body);
      if (body.dayOfWeek == null && !body.breakDate) {
        throw new BadRequestError('Either dayOfWeek or breakDate must be specified');
      }
      if (body.endTime <= body.startTime) {
        throw new BadRequestError('Break end time must be after start time');
      }

      const res = await query(
        `INSERT INTO doctor_breaks (
           doctor_id, title, break_type, day_of_week, break_date, start_time, end_time
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, doctor_id, title, break_type, day_of_week,
                   to_char(break_date, 'YYYY-MM-DD') AS break_date,
                   to_char(start_time, 'HH24:MI') AS start_time,
                   to_char(end_time, 'HH24:MI') AS end_time, is_active`,
        [
          body.doctorId,
          body.title,
          body.breakType,
          body.dayOfWeek ?? null,
          body.breakDate ?? null,
          body.startTime,
          body.endTime,
        ]
      );

      // Recalculate queue if break applies to today or specified date
      const targetDate = body.breakDate || getClinicDateStr();
      await recalculateAndBroadcastDoctorQueue(body.doctorId, targetDate);

      return reply.status(201).send({ success: true, data: res.rows[0] });
    }
  );

  fastify.delete(
    '/breaks/:id',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const res = await query<{ doctor_id: string; break_date: string | null }>(
        `UPDATE doctor_breaks SET is_active = FALSE WHERE id = $1
         RETURNING doctor_id, to_char(break_date, 'YYYY-MM-DD') AS break_date`,
        [id]
      );
      if (!res.rows[0]) throw new NotFoundError('Break not found');

      const targetDate = res.rows[0].break_date || getClinicDateStr();
      await recalculateAndBroadcastDoctorQueue(res.rows[0].doctor_id, targetDate);

      return reply.send({ success: true, data: { deleted: true } });
    }
  );

  fastify.post(
    '/leaves',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'DOCTOR')] },
    async (request, reply) => {
      const body = createLeaveSchema.parse(request.body);
      if ((body.startTime && !body.endTime) || (!body.startTime && body.endTime)) {
        throw new BadRequestError('Both startTime and endTime must be provided for partial-day leave');
      }
      if (body.startTime && body.endTime && body.endTime <= body.startTime) {
        throw new BadRequestError('Leave end time must be after start time');
      }

      const res = await query(
        `INSERT INTO doctor_leaves (
           doctor_id, leave_date, start_time, end_time, leave_type, reason
         ) VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, doctor_id, to_char(leave_date, 'YYYY-MM-DD') AS leave_date,
                   to_char(start_time, 'HH24:MI') AS start_time,
                   to_char(end_time, 'HH24:MI') AS end_time, leave_type, reason, is_approved`,
        [
          body.doctorId,
          body.leaveDate,
          body.startTime ?? null,
          body.endTime ?? null,
          body.leaveType,
          body.reason,
        ]
      );

      return reply.status(201).send({ success: true, data: res.rows[0] });
    }
  );
}
