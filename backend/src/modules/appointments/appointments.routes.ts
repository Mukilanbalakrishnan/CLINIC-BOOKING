import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '../../config/database';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { ForbiddenError, NotFoundError } from '../../utils/errors';
import {
  cancelAppointment,
  createAppointment,
  rescheduleAppointment,
} from './appointments.service';

const onlineBookingSchema = z.object({
  doctorId: z.string().uuid(),
  consultationTypeId: z.string().uuid(),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  patientName: z.string().min(2).max(120).optional(),
  patientPhone: z.string().min(7).max(25).optional(),
  patientEmail: z.string().email().optional().or(z.literal('')),
  notes: z.string().max(1000).optional(),
  patientId: z.string().uuid().optional(),
});

const receptionBookingSchema = z.object({
  patientId: z.string().uuid(),
  doctorId: z.string().uuid(),
  consultationTypeId: z.string().uuid(),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().max(1000).optional(),
  markArrived: z.boolean().default(true),
  isEmergency: z.boolean().default(false),
  emergencyLevel: z.number().int().min(1).max(3).optional(),
  emergencyReason: z.string().max(500).optional(),
});

const cancelSchema = z.object({
  reason: z.string().max(500).optional(),
});

const rescheduleSchema = z.object({
  newDoctorId: z.string().uuid().optional(),
  newDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().max(500).optional(),
});

export async function appointmentsRoutes(fastify: FastifyInstance) {
  fastify.post(
    '/online',
    { preHandler: [authenticate, authorizeRoles('PATIENT', 'SUPER_ADMIN', 'CLINIC_ADMIN')] },
    async (request, reply) => {
      const body = onlineBookingSchema.parse(request.body);
      const patientId =
        request.user!.role === 'PATIENT' ? request.user!.patientId! : body.patientId!;
      if (!patientId) {
        throw new NotFoundError('Patient profile not linked to user account');
      }

      const result = await createAppointment({
        patientId,
        doctorId: body.doctorId,
        consultationTypeId: body.consultationTypeId,
        appointmentDate: body.appointmentDate,
        patientName: body.patientName,
        patientPhone: body.patientPhone,
        patientEmail: body.patientEmail === '' ? undefined : body.patientEmail,
        bookingSource: 'ONLINE',
        notes: body.notes,
        markArrived: false,
        actor: request.user!,
        ipAddress: request.ip,
      });

      return reply.status(201).send({ success: true, data: result });
    }
  );

  fastify.post(
    '/reception',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST')] },
    async (request, reply) => {
      const body = receptionBookingSchema.parse(request.body);
      const result = await createAppointment({
        patientId: body.patientId,
        doctorId: body.doctorId,
        consultationTypeId: body.consultationTypeId,
        appointmentDate: body.appointmentDate,
        bookingSource: 'RECEPTION',
        notes: body.notes,
        markArrived: body.markArrived,
        isEmergency: body.isEmergency,
        emergencyLevel: body.emergencyLevel,
        emergencyReason: body.emergencyReason,
        actor: request.user!,
        ipAddress: request.ip,
      });

      return reply.status(201).send({ success: true, data: result });
    }
  );

  fastify.get('/', { preHandler: [authenticate] }, async (request, reply) => {
    const q = request.query as {
      date?: string;
      doctorId?: string;
      patientId?: string;
      status?: string;
      bookingSource?: string;
      page?: string;
      limit?: string;
    };

    const page = Math.max(1, Number(q.page || 1));
    const limit = Math.min(100, Math.max(1, Number(q.limit || 30)));
    const offset = (page - 1) * limit;

    const params: unknown[] = [];
    const conditions: string[] = [];

    if (request.user!.role === 'PATIENT') {
      params.push(request.user!.patientId);
      conditions.push(`a.patient_id = $${params.length}`);
    } else if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId) {
      params.push(request.user!.clinicId);
      conditions.push(`a.clinic_id = $${params.length}`);
    }

    if (request.user!.role === 'DOCTOR' && request.user!.doctorId && !q.doctorId) {
      params.push(request.user!.doctorId);
      conditions.push(`a.doctor_id = $${params.length}`);
    } else if (q.doctorId) {
      params.push(q.doctorId);
      conditions.push(`a.doctor_id = $${params.length}`);
    }

    if (q.patientId && request.user!.role !== 'PATIENT') {
      params.push(q.patientId);
      conditions.push(`a.patient_id = $${params.length}`);
    }
    if (q.date) {
      params.push(q.date);
      conditions.push(`a.appointment_date = $${params.length}`);
    }
    if (q.status) {
      params.push(q.status);
      conditions.push(`a.status = $${params.length}`);
    }
    if (q.bookingSource) {
      params.push(q.bookingSource);
      conditions.push(`a.booking_source = $${params.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRes = await query<{ total: string }>(
      `SELECT COUNT(*) AS total FROM appointments a ${where}`,
      params
    );

    const hideClinicalNotes = request.user!.role === 'RECEPTIONIST';

    params.push(limit, offset);
    const listRes = await query(
      `SELECT a.id, a.clinic_id, a.patient_id, a.doctor_id, a.consultation_type_id,
              to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
              COALESCE(a.booked_at, a.created_at) AS booked_at,
              a.queue_sequence,
              a.fee_amount,
              to_char(a.scheduled_start_time, 'HH24:MI') AS scheduled_start_time,
              to_char(a.scheduled_end_time, 'HH24:MI') AS scheduled_end_time,
              a.scheduled_at,
              a.booking_source, a.status, a.notes,
              a.is_emergency, a.emergency_level, a.emergency_reason,
              a.created_at,
              p.full_name AS patient_name, p.phone AS patient_phone, p.patient_code,
              d.full_name AS doctor_name, d.specialization AS doctor_specialization,
              d.qualification AS doctor_qualification,
              d.profile_image_url AS doctor_profile_image_url,
              d.medical_registration_number AS doctor_reg_no,
              ct.name AS consultation_type_name, ct.estimated_duration_minutes,
              t.id AS token_id, t.token_number, t.token_sequence, t.queue_position,
              t.status AS token_status, t.checked_in_at, t.estimated_consultation_at,
              t.consultation_started_at, t.consultation_completed_at,
              cs.actual_duration_minutes,
              ${hideClinicalNotes ? 'NULL::text AS clinical_notes, NULL::jsonb AS prescription,' : 'cs.clinical_notes, cs.prescription,'}
              cs.started_at AS session_started_at,
              cs.completed_at AS session_completed_at,
              COALESCE((SELECT SUM(pt.amount_paid) FROM payment_transactions pt WHERE pt.appointment_id = a.id), 0) AS amount_paid_total,
              COALESCE((SELECT SUM(pr.refund_amount) FROM payment_refunds pr WHERE pr.appointment_id = a.id AND pr.status = 'COMPLETED'), 0) AS refunded_total
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN consultation_types ct ON ct.id = a.consultation_type_id
       LEFT JOIN tokens t ON t.appointment_id = a.id
       LEFT JOIN consultation_sessions cs ON cs.appointment_id = a.id
       ${where}
       ORDER BY a.appointment_date DESC, COALESCE(t.token_sequence, a.queue_sequence) ASC, a.created_at DESC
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
  });

  fastify.get('/:id', { preHandler: [authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = await query(
      `SELECT a.id, a.clinic_id, a.patient_id, a.doctor_id, a.consultation_type_id,
              to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
              COALESCE(a.booked_at, a.created_at) AS booked_at,
              a.queue_sequence,
              a.fee_amount,
              to_char(a.scheduled_start_time, 'HH24:MI') AS scheduled_start_time,
              to_char(a.scheduled_end_time, 'HH24:MI') AS scheduled_end_time,
              a.scheduled_at,
              a.booking_source, a.status, a.notes,
              a.is_emergency, a.emergency_level, a.emergency_reason,
              a.created_at,
              p.full_name AS patient_name, p.phone AS patient_phone, p.email AS patient_email, p.patient_code,
              d.full_name AS doctor_name, d.specialization AS doctor_specialization,
              ct.name AS consultation_type_name, ct.estimated_duration_minutes,
              t.id AS token_id, t.token_number, t.token_sequence, t.queue_position,
              t.status AS token_status, t.checked_in_at, t.estimated_consultation_at, t.called_at,
              t.consultation_started_at, t.consultation_completed_at,
              cs.actual_duration_minutes, cs.clinical_notes
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN consultation_types ct ON ct.id = a.consultation_type_id
       LEFT JOIN tokens t ON t.appointment_id = a.id
       LEFT JOIN consultation_sessions cs ON cs.appointment_id = a.id
       WHERE a.id = $1
       LIMIT 1`,
      [id]
    );
    const appt = res.rows[0];
    if (!appt) throw new NotFoundError('Appointment not found');

    if (request.user!.role === 'PATIENT') {
      if (request.user!.patientId !== appt.patient_id) {
        throw new ForbiddenError('Access denied: you cannot view another patient’s appointment');
      }
    } else if (
      request.user!.role !== 'SUPER_ADMIN' &&
      request.user!.clinicId !== appt.clinic_id
    ) {
      throw new ForbiddenError('Access denied: appointment belongs to another clinic');
    }

    const historyRes = appt.token_id
      ? await query(
          `SELECT id, previous_status, new_status, reason, metadata, created_at
           FROM queue_status_history WHERE token_id = $1 ORDER BY created_at ASC`,
          [appt.token_id]
        )
      : { rows: [] };

    return reply.send({
      success: true,
      data: {
        ...appt,
        statusHistory: historyRes.rows,
      },
    });
  });

  fastify.patch('/:id/cancel', { preHandler: [authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = cancelSchema.parse(request.body || {});
    const result = await cancelAppointment({
      appointmentId: id,
      reason: body.reason,
      actor: request.user!,
      ipAddress: request.ip,
    });
    return reply.send({ success: true, data: result });
  });

  fastify.patch('/:id/reschedule', { preHandler: [authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = rescheduleSchema.parse(request.body);
    const result = await rescheduleAppointment({
      appointmentId: id,
      newDoctorId: body.newDoctorId,
      newDate: body.newDate,
      reason: body.reason,
      actor: request.user!,
      ipAddress: request.ip,
    });
    return reply.send({ success: true, data: result });
  });
}
