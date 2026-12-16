import { query, withTransaction } from '../../config/database';
import { broadcastQueueUpdate } from '../../sockets';
import { AuthUser } from '../../types';
import { recordAuditLog } from '../../utils/audit';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { dispatchNotification } from '../notifications/notifications.service';
import { calculateDoctorQueueState } from './waitingTime.service';

export async function recalculateAndBroadcastDoctorQueue(
  doctorId: string,
  dateStr: string,
  options?: { referenceNow?: Date }
) {
  const state = await calculateDoctorQueueState(doctorId, dateStr, {
    referenceNow: options?.referenceNow,
    persistQueuePositions: true,
  });
  if (!state) return null;

  broadcastQueueUpdate({
    clinicId: state.clinicId,
    doctorId: state.doctorId,
    date: state.date,
    doctorAvailabilityStatus: state.doctorAvailabilityStatus,
    currentConsultation: state.currentConsultation,
    queue: state.queue,
    preArrival: state.preArrival,
    stats: {
      waitingCount: state.stats.waitingCount,
      arrivedCount: state.stats.arrivedCount,
      inConsultationCount: state.stats.inConsultationCount,
      completedCount: state.stats.completedCount,
    },
    updatedAt: state.updatedAt,
  });

  // Notify next waiting patient when queue is approaching (position === 1)
  if (state.queue[0] && state.queue[0].status === 'WAITING') {
    const nextPatient = state.queue[0];
    const alreadyNotified = await query<{ id: string }>(
      `SELECT id FROM notifications
       WHERE appointment_id = $1 AND notification_type = 'QUEUE_APPROACHING' LIMIT 1`,
      [nextPatient.appointmentId]
    );
    if (!alreadyNotified.rows[0]) {
      await dispatchNotification({
        clinicId: state.clinicId,
        patientId: nextPatient.patientId,
        appointmentId: nextPatient.appointmentId,
        type: 'QUEUE_APPROACHING',
        channel: 'IN_APP',
        recipient: nextPatient.patientPhone,
        subject: `Token ${nextPatient.tokenNumber} is next in queue`,
        message: `You are next in line for ${state.doctorName}. Estimated window: ${nextPatient.estimatedWindowLabel}.`,
      });
    }
  }

  return state;
}

export async function checkInAppointment(params: {
  doctorId: string;
  appointmentId: string;
  actor: AuthUser;
  ipAddress?: string;
}) {
  const result = await withTransaction(async (client) => {
    const res = await query<{
      appointment_id: string;
      clinic_id: string;
      patient_id: string;
      doctor_id: string;
      appointment_date: string;
      scheduled_start_time: string | null;
      appt_status: string;
      token_id: string;
      token_status: string;
      token_number: string;
    }>(
      `SELECT a.id AS appointment_id, a.clinic_id, a.patient_id, a.doctor_id,
              to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
              to_char(a.scheduled_start_time, 'HH24:MI') AS scheduled_start_time,
              a.status AS appt_status,
              t.id AS token_id, t.status AS token_status, t.token_number
       FROM appointments a
       JOIN tokens t ON t.appointment_id = a.id
       WHERE a.id = $1 AND a.doctor_id = $2
       FOR UPDATE OF a, t`,
      [params.appointmentId, params.doctorId],
      client
    );

    const row = res.rows[0];
    if (!row) throw new NotFoundError('Appointment not found for this doctor');

    if (params.actor.role === 'PATIENT') {
      throw new ForbiddenError('Patient check-in is handled by the reception desk upon arrival');
    }

    if (['CANCELLED', 'COMPLETED', 'NO_SHOW', 'RESCHEDULED'].includes(row.token_status)) {
      throw new ConflictError(`Cannot check in an appointment with status ${row.token_status}`);
    }

    if (['ARRIVED', 'WAITING', 'CALLED', 'IN_CONSULTATION'].includes(row.token_status)) {
      return row;
    }

    // Log ARRIVED then transition to WAITING inside the active queue
    await query(
      `INSERT INTO queue_status_history (token_id, appointment_id, previous_status, new_status, changed_by_user_id, reason)
       VALUES ($1, $2, $3, 'ARRIVED', $4, 'Patient arrived at clinic')`,
      [row.token_id, row.appointment_id, row.token_status, params.actor.id],
      client
    );

    await query(
      `INSERT INTO queue_status_history (token_id, appointment_id, previous_status, new_status, changed_by_user_id, reason)
       VALUES ($1, $2, 'ARRIVED', 'WAITING', $3, 'Entered live consultation queue')`,
      [row.token_id, row.appointment_id, params.actor.id],
      client
    );

    await query(
      `UPDATE appointments SET status = 'WAITING', updated_at = NOW() WHERE id = $1`,
      [row.appointment_id],
      client
    );

    await query(
      `UPDATE tokens SET status = 'WAITING', checked_in_at = COALESCE(checked_in_at, NOW()), updated_at = NOW() WHERE id = $1`,
      [row.token_id],
      client
    );

    await recordAuditLog(
      {
        clinicId: row.clinic_id,
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: 'PATIENT_CHECKED_IN',
        entityType: 'appointment',
        entityId: row.appointment_id,
        details: { tokenNumber: row.token_number },
        ipAddress: params.ipAddress,
      },
      client
    );

    return row;
  });

  const queueState = await recalculateAndBroadcastDoctorQueue(
    params.doctorId,
    result.appointment_date
  );
  return { checkedIn: true, tokenNumber: result.token_number, queueState };
}

export async function markNoShow(params: {
  doctorId: string;
  appointmentId: string;
  reason?: string;
  actor: AuthUser;
  ipAddress?: string;
}) {
  const row = await withTransaction(async (client) => {
    const res = await query<{
      appointment_id: string;
      clinic_id: string;
      slot_id: string;
      appointment_date: string;
      token_id: string;
      token_status: string;
      token_number: string;
    }>(
      `SELECT a.id AS appointment_id, a.clinic_id, a.slot_id,
              to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
              t.id AS token_id, t.status AS token_status, t.token_number
       FROM appointments a
       JOIN tokens t ON t.appointment_id = a.id
       WHERE a.id = $1 AND a.doctor_id = $2
       FOR UPDATE OF a, t`,
      [params.appointmentId, params.doctorId],
      client
    );

    const existing = res.rows[0];
    if (!existing) throw new NotFoundError('Appointment not found');

    if (['COMPLETED', 'CANCELLED', 'NO_SHOW', 'IN_CONSULTATION'].includes(existing.token_status)) {
      throw new ConflictError(`Cannot mark NO_SHOW when status is ${existing.token_status}`);
    }

    await query(
      `UPDATE appointments SET status = 'NO_SHOW', updated_at = NOW() WHERE id = $1`,
      [existing.appointment_id],
      client
    );
    await query(
      `UPDATE tokens SET status = 'NO_SHOW', queue_position = 0, updated_at = NOW() WHERE id = $1`,
      [existing.token_id],
      client
    );
    await query(
      `INSERT INTO queue_status_history (token_id, appointment_id, previous_status, new_status, changed_by_user_id, reason)
       VALUES ($1, $2, $3, 'NO_SHOW', $4, $5)`,
      [
        existing.token_id,
        existing.appointment_id,
        existing.token_status,
        params.actor.id,
        params.reason ?? 'Patient did not arrive within grace period',
      ],
      client
    );

    await recordAuditLog(
      {
        clinicId: existing.clinic_id,
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: 'APPOINTMENT_MARKED_NO_SHOW',
        entityType: 'appointment',
        entityId: existing.appointment_id,
        details: { tokenNumber: existing.token_number, reason: params.reason },
        ipAddress: params.ipAddress,
      },
      client
    );

    return existing;
  });

  const queueState = await recalculateAndBroadcastDoctorQueue(params.doctorId, row.appointment_date);
  return { markedNoShow: true, tokenNumber: row.token_number, queueState };
}

export async function callNextPatient(params: {
  doctorId: string;
  dateStr: string;
  actor: AuthUser;
  ipAddress?: string;
}) {
  const queueState = await calculateDoctorQueueState(params.doctorId, params.dateStr, {
    persistQueuePositions: true,
  });
  if (!queueState) throw new NotFoundError('Doctor not found');

  const nextEntry = queueState.queue.find((e) => ['WAITING', 'ARRIVED'].includes(e.status));
  if (!nextEntry) {
    throw new BadRequestError('No waiting patients in the queue to call');
  }

  await withTransaction(async (client) => {
    await query(
      `UPDATE appointments SET status = 'CALLED', updated_at = NOW() WHERE id = $1`,
      [nextEntry.appointmentId],
      client
    );
    await query(
      `UPDATE tokens SET status = 'CALLED', called_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [nextEntry.tokenId],
      client
    );
    await query(
      `INSERT INTO queue_status_history (token_id, appointment_id, previous_status, new_status, changed_by_user_id, reason)
       VALUES ($1, $2, $3, 'CALLED', $4, 'Called to consultation room')`,
      [nextEntry.tokenId, nextEntry.appointmentId, nextEntry.status, params.actor.id],
      client
    );
  });

  const updated = await recalculateAndBroadcastDoctorQueue(params.doctorId, params.dateStr);
  return { calledToken: nextEntry.tokenNumber, queueState: updated };
}
