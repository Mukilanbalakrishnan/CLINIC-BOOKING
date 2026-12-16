import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '../../config/database';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { ForbiddenError, NotFoundError } from '../../utils/errors';
import { getClinicDateStr, getKolkataTimeHHmm } from '../../utils/timezone';
import { createAppointment } from '../appointments/appointments.service';
import {
  callNextPatient,
  checkInAppointment,
  markNoShow,
  recalculateAndBroadcastDoctorQueue,
} from './queue.service';
import { calculateDoctorQueueState } from './waitingTime.service';

const checkInSchema = z.object({
  appointmentId: z.string().uuid(),
});

const noShowSchema = z.object({
  appointmentId: z.string().uuid(),
  reason: z.string().max(300).optional(),
});

const emergencySchema = z.object({
  patientId: z.string().uuid(),
  consultationTypeId: z.string().uuid(),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  emergencyLevel: z.number().int().min(1).max(3).default(2),
  emergencyReason: z.string().trim().min(3).max(500),
  notes: z.string().max(1000).optional(),
});

const callNextSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function queueRoutes(fastify: FastifyInstance) {
  fastify.get('/:doctorId', { preHandler: [authenticate] }, async (request, reply) => {
    const { doctorId } = request.params as { doctorId: string };
    const q = request.query as { date?: string };
    const dateStr = q.date || getClinicDateStr();

    const state = await calculateDoctorQueueState(doctorId, dateStr);
    if (!state) throw new NotFoundError('Doctor not found');

    if (request.user!.role === 'PATIENT') {
      // Sanitize PHI for patients: hide other patients' names & phones
      const myPatientId = request.user!.patientId;
      const sanitize = (e: (typeof state.queue)[number]) => ({
        tokenNumber: e.tokenNumber,
        status: e.status,
        queuePosition: e.queuePosition,
        isEmergency: e.isEmergency,
        estimatedWaitMinMinutes: e.estimatedWaitMinMinutes,
        estimatedWaitMaxMinutes: e.estimatedWaitMaxMinutes,
        estimatedWindowLabel: e.estimatedWindowLabel,
        isCurrentUser: e.patientId === myPatientId,
        appointmentId: e.patientId === myPatientId ? e.appointmentId : undefined,
        scheduledStartTime: e.patientId === myPatientId ? e.scheduledStartTime : undefined,
      });

      return reply.send({
        success: true,
        data: {
          doctorId: state.doctorId,
          doctorName: state.doctorName,
          doctorSpecialization: state.doctorSpecialization,
          date: state.date,
          doctorAvailabilityStatus: state.doctorAvailabilityStatus,
          currentConsultation: state.currentConsultation
            ? sanitize(state.currentConsultation)
            : null,
          queue: state.queue.map(sanitize),
          stats: state.stats,
          updatedAt: state.updatedAt,
        },
      });
    }

    if (
      request.user!.role !== 'SUPER_ADMIN' &&
      request.user!.clinicId !== state.clinicId
    ) {
      throw new ForbiddenError('Cannot access queue for another clinic');
    }

    return reply.send({ success: true, data: state });
  });

  fastify.get('/:doctorId/estimate', { preHandler: [authenticate] }, async (request, reply) => {
    const { doctorId } = request.params as { doctorId: string };
    const q = request.query as { date?: string; appointmentId?: string };
    const dateStr = q.date || getClinicDateStr();

    const state = await calculateDoctorQueueState(doctorId, dateStr);
    if (!state) throw new NotFoundError('Doctor not found');

    if (q.appointmentId) {
      const all = [
        ...(state.currentConsultation ? [state.currentConsultation] : []),
        ...state.queue,
        ...state.preArrival,
      ];
      const entry = all.find((e) => e.appointmentId === q.appointmentId);
      if (!entry) throw new NotFoundError('Appointment not found in queue for this date');

      if (request.user!.role === 'PATIENT' && request.user!.patientId !== entry.patientId) {
        throw new ForbiddenError('Cannot view another patient’s appointment estimate');
      }

      return reply.send({
        success: true,
        data: {
          ...entry,
          doctorAvailabilityStatus: state.doctorAvailabilityStatus,
          disclaimer:
            'Estimated consultation times adjust dynamically based on active consultations, breaks, and clinic priority.',
        },
      });
    }

    // General wait estimate for a newly arriving patient
    const lastEntry = state.queue[state.queue.length - 1];
    const estimatedNextWaitMin = lastEntry
      ? lastEntry.estimatedWaitMinMinutes + lastEntry.estimatedDurationMinutes
      : state.currentConsultation?.remainingMinMinutes ?? 0;
    const estimatedNextWaitMax = lastEntry
      ? lastEntry.estimatedWaitMaxMinutes + lastEntry.estimatedDurationMinutes
      : state.currentConsultation?.remainingMaxMinutes ?? 5;

    return reply.send({
      success: true,
      data: {
        doctorId,
        date: dateStr,
        doctorAvailabilityStatus: state.doctorAvailabilityStatus,
        activeQueueLength: state.queue.length,
        estimatedWaitMinMinutes: estimatedNextWaitMin,
        estimatedWaitMaxMinutes: estimatedNextWaitMax,
        disclaimer:
          'Estimated consultation times adjust dynamically based on active consultations, breaks, and clinic priority.',
      },
    });
  });

  fastify.post(
    '/:doctorId/check-in',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST')] },
    async (request, reply) => {
      const { doctorId } = request.params as { doctorId: string };
      const body = checkInSchema.parse(request.body);

      const res = await checkInAppointment({
        doctorId,
        appointmentId: body.appointmentId,
        actor: request.user!,
        ipAddress: request.ip,
      });
      return reply.send({ success: true, data: res });
    }
  );

  fastify.post(
    '/:doctorId/no-show',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')] },
    async (request, reply) => {
      const { doctorId } = request.params as { doctorId: string };
      const body = noShowSchema.parse(request.body);

      const res = await markNoShow({
        doctorId,
        appointmentId: body.appointmentId,
        reason: body.reason,
        actor: request.user!,
        ipAddress: request.ip,
      });
      return reply.send({ success: true, data: res });
    }
  );

  fastify.post(
    '/:doctorId/call-next',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')] },
    async (request, reply) => {
      const { doctorId } = request.params as { doctorId: string };
      const body = callNextSchema.parse(request.body || {});
      const dateStr = body.date || getClinicDateStr();

      const res = await callNextPatient({
        doctorId,
        dateStr,
        actor: request.user!,
        ipAddress: request.ip,
      });
      return reply.send({ success: true, data: res });
    }
  );

  fastify.post(
    '/:doctorId/emergency',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')] },
    async (request, reply) => {
      const { doctorId } = request.params as { doctorId: string };
      const body = emergencySchema.parse(request.body);
      const dateStr = body.appointmentDate || getClinicDateStr();

      const booking = await createAppointment({
        patientId: body.patientId,
        doctorId,
        consultationTypeId: body.consultationTypeId,
        appointmentDate: dateStr,
        bookingSource: 'RECEPTION',
        markArrived: true,
        isEmergency: true,
        emergencyLevel: body.emergencyLevel,
        emergencyReason: body.emergencyReason,
        notes: body.notes,
        actor: request.user!,
        ipAddress: request.ip,
      });

      return reply.status(201).send({ success: true, data: booking });
    }
  );

  fastify.post(
    '/:doctorId/recalculate',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')] },
    async (request, reply) => {
      const { doctorId } = request.params as { doctorId: string };
      const q = request.query as { date?: string };
      const dateStr = q.date || getClinicDateStr();
      const state = await recalculateAndBroadcastDoctorQueue(doctorId, dateStr);
      if (!state) throw new NotFoundError('Doctor not found');
      return reply.send({ success: true, data: state });
    }
  );

  // Token history lookup
  fastify.get('/tokens/:tokenId/history', { preHandler: [authenticate] }, async (request, reply) => {
    const { tokenId } = request.params as { tokenId: string };
    const tokenRes = await query<{ patient_id: string; clinic_id: string }>(
      'SELECT patient_id, clinic_id FROM tokens WHERE id = $1',
      [tokenId]
    );
    const tok = tokenRes.rows[0];
    if (!tok) throw new NotFoundError('Token not found');

    if (request.user!.role === 'PATIENT' && request.user!.patientId !== tok.patient_id) {
      throw new ForbiddenError('Cannot view another patient’s token history');
    }

    const hist = await query(
      `SELECT qsh.*, u.full_name AS changed_by_name
       FROM queue_status_history qsh
       LEFT JOIN users u ON u.id = qsh.changed_by_user_id
       WHERE qsh.token_id = $1
       ORDER BY qsh.created_at ASC`,
      [tokenId]
    );
    return reply.send({ success: true, data: hist.rows });
  });
}
