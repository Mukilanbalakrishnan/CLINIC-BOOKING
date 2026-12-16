import { PoolClient } from 'pg';
import { query, withTransaction } from '../../config/database';
import { AuthUser, BookingSource } from '../../types';
import { recordAuditLog } from '../../utils/audit';
import {
  formatKolkataTime12h,
  getClinicDateStr,
  getKolkataTimeHHmm,
} from '../../utils/timezone';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors';
import {
  resolveDoctorConsultationConfig,
  timeToMinutes,
} from '../availability/availability.service';
import { dispatchNotification } from '../notifications/notifications.service';
import { recalculateAndBroadcastDoctorQueue } from '../queue/queue.service';

export interface CreateAppointmentInput {
  patientId: string;
  doctorId: string;
  consultationTypeId: string;
  appointmentDate: string;
  patientName?: string;
  patientPhone?: string;
  patientEmail?: string;
  bookingSource: BookingSource;
  notes?: string;
  markArrived?: boolean;
  isEmergency?: boolean;
  emergencyLevel?: number;
  emergencyReason?: string;
  rescheduledFromId?: string;
  actor: AuthUser;
  ipAddress?: string;
}

function computeFeeSnapshot(
  config: Awaited<ReturnType<typeof resolveDoctorConsultationConfig>>
): number {
  const ctFee = Number(config.consultationType?.fee_amount ?? 0);
  const customCtFee = config.consultationType?.custom_fee_amount;
  const isFollowUp =
    Boolean(config.consultationType?.is_follow_up_eligible) &&
    Boolean(config.consultationType?.name.toLowerCase().includes('follow'));
  const docDefaultFee = Number(config.doctor.consultation_fee ?? 0);
  const docFollowUpFee = Number(config.doctor.follow_up_fee ?? 0);
  if (customCtFee !== null && customCtFee !== undefined) {
    return Number(customCtFee);
  }
  if (isFollowUp && docFollowUpFee > 0) {
    return docFollowUpFee;
  }
  return ctFee > 0 ? ctFee : docDefaultFee;
}

async function generateNextDoctorDailyToken(
  doctorId: string,
  appointmentDate: string,
  client: PoolClient
): Promise<{ sequence: number; tokenNumber: string }> {
  const res = await query<{ last_sequence: number }>(
    `INSERT INTO doctor_daily_token_counters (doctor_id, token_date, last_sequence)
     VALUES ($1, $2, 1)
     ON CONFLICT (doctor_id, token_date)
     DO UPDATE SET last_sequence = doctor_daily_token_counters.last_sequence + 1
     RETURNING last_sequence`,
    [doctorId, appointmentDate],
    client
  );
  const sequence = res.rows[0].last_sequence;
  const tokenNumber = `T-${String(sequence).padStart(3, '0')}`;
  return { sequence, tokenNumber };
}

async function validateDoctorDateEligibility(
  doctorId: string,
  appointmentDate: string,
  isEmergency: boolean,
  config: Awaited<ReturnType<typeof resolveDoctorConsultationConfig>>,
  client: PoolClient
) {
  const todayStr = getClinicDateStr();
  if (appointmentDate < todayStr) {
    throw new BadRequestError('Cannot book appointments on past dates');
  }

  if (isEmergency) {
    return;
  }

  if (!config.doctor.is_active) {
    throw new ConflictError('Doctor is inactive and cannot accept new bookings');
  }
  if (config.doctor.availability_status === 'OFFLINE') {
    throw new ConflictError('Doctor is currently offline / unavailable for bookings');
  }

  if (!config.schedule) {
    throw new ConflictError('Doctor does not have an active working schedule on this date');
  }

  const leavesRes = await query<{
    start_time: string | null;
    end_time: string | null;
    leave_type: string;
    reason: string;
  }>(
    `SELECT to_char(start_time, 'HH24:MI') AS start_time,
            to_char(end_time, 'HH24:MI') AS end_time,
            leave_type, reason
     FROM doctor_leaves
     WHERE doctor_id = $1 AND leave_date = $2 AND is_approved = TRUE`,
    [doctorId, appointmentDate],
    client
  );
  const fullDayLeave = leavesRes.rows.find((l) => !l.start_time || !l.end_time);
  if (fullDayLeave) {
    throw new ConflictError(
      `Doctor is on ${fullDayLeave.leave_type.toLowerCase()}: ${fullDayLeave.reason || 'Unavailable'}`
    );
  }

  if (appointmentDate === todayStr) {
    const nowMinutes = timeToMinutes(getKolkataTimeHHmm());
    const schedEndMinutes = timeToMinutes(config.schedule.end_time);
    if (nowMinutes >= schedEndMinutes) {
      throw new ConflictError('Doctor working hours have ended for today');
    }
  }

  const dailyCountRes = await query<{ cnt: string }>(
    `SELECT COUNT(*) AS cnt FROM appointments
     WHERE doctor_id = $1 AND appointment_date = $2
       AND status NOT IN ('CANCELLED', 'RESCHEDULED')`,
    [doctorId, appointmentDate],
    client
  );
  if (Number(dailyCountRes.rows[0].cnt) >= config.doctor.max_daily_capacity) {
    throw new ConflictError('Doctor has reached maximum daily token capacity for this date');
  }
}

export async function createAppointment(input: CreateAppointmentInput) {
  const created = await withTransaction(async (client) => {
    // 1. Validate patient exists & optionally update contact info supplied on booking
    const patientRes = await query<{
      id: string;
      clinic_id: string;
      full_name: string;
      phone: string;
      email: string | null;
    }>(
      `SELECT id, clinic_id, full_name, phone, email FROM patients WHERE id = $1 LIMIT 1`,
      [input.patientId],
      client
    );
    let patient = patientRes.rows[0];
    if (!patient) throw new NotFoundError('Patient not found');

    if (input.actor.role === 'PATIENT' && input.actor.patientId !== patient.id) {
      throw new ForbiddenError('Patients can only book appointments for themselves');
    }

    if (input.patientName || input.patientPhone || input.patientEmail !== undefined) {
      const nextName = input.patientName?.trim() || patient.full_name;
      const nextPhone = input.patientPhone?.trim() || patient.phone;
      const nextEmail =
        input.patientEmail !== undefined
          ? input.patientEmail.trim() || null
          : patient.email;
      const updRes = await query<typeof patient>(
        `UPDATE patients
         SET full_name = $1, phone = $2, email = $3, updated_at = NOW()
         WHERE id = $4
         RETURNING id, clinic_id, full_name, phone, email`,
        [nextName, nextPhone, nextEmail, patient.id],
        client
      );
      if (updRes.rows[0]) {
        patient = updRes.rows[0];
      }
    }

    // 2. Resolve doctor, consultation type & schedule configuration
    const config = await resolveDoctorConsultationConfig(
      input.doctorId,
      input.consultationTypeId,
      input.appointmentDate,
      client
    );

    if (patient.clinic_id !== config.doctor.clinic_id) {
      throw new BadRequestError('Patient and doctor belong to different clinics');
    }

    // 3. Serialize per doctor+date BEFORE capacity check & token generation
    await query(
      `SELECT pg_advisory_xact_lock(hashtext($1))`,
      [`${input.doctorId}:${input.appointmentDate}`],
      client
    );

    await validateDoctorDateEligibility(
      input.doctorId,
      input.appointmentDate,
      Boolean(input.isEmergency),
      config,
      client
    );

    // 4. Generate centralized sequential token for (doctorId, appointmentDate)
    const { sequence, tokenNumber } = await generateNextDoctorDailyToken(
      input.doctorId,
      input.appointmentDate,
      client
    );

    // 5. Snapshot applicable fee and insert token-based appointment
    const feeSnapshot = computeFeeSnapshot(config);

    const initialStatus =
      input.bookingSource === 'RECEPTION' && input.markArrived ? 'WAITING' : 'CONFIRMED';
    const emergencyLevel = input.isEmergency ? input.emergencyLevel ?? 2 : 0;
    const priorityScore = input.isEmergency ? 100 * emergencyLevel : 0;

    const apptRes = await query<{ id: string; booked_at: Date }>(
      `INSERT INTO appointments (
         clinic_id, patient_id, doctor_id, consultation_type_id, slot_id,
         appointment_date, booked_at, queue_sequence, fee_amount,
         scheduled_start_time, scheduled_end_time, scheduled_at,
         booking_source, status, notes,
         is_emergency, emergency_level, emergency_reason, priority_added_by,
         rescheduled_from_id, created_by_user_id
       ) VALUES ($1, $2, $3, $4, NULL, $5, NOW(), $6, $7, NULL, NULL, NULL, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       RETURNING id, booked_at`,
      [
        config.doctor.clinic_id,
        patient.id,
        input.doctorId,
        input.consultationTypeId,
        input.appointmentDate,
        sequence,
        feeSnapshot,
        input.bookingSource,
        initialStatus,
        input.notes ?? null,
        Boolean(input.isEmergency),
        emergencyLevel,
        input.emergencyReason ?? null,
        input.isEmergency ? input.actor.id : null,
        input.rescheduledFromId ?? null,
        input.actor.id,
      ],
      client
    );
    const appointmentId = apptRes.rows[0].id;
    const bookedAt = apptRes.rows[0].booked_at;

    // 6. Insert sequential queue token
    const tokenRes = await query<{ id: string }>(
      `INSERT INTO tokens (
         clinic_id, appointment_id, patient_id, doctor_id, appointment_date,
         token_sequence, token_number, booking_source, queue_position, priority_score,
         status, checked_in_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9, $10, $11)
       RETURNING id`,
      [
        config.doctor.clinic_id,
        appointmentId,
        patient.id,
        input.doctorId,
        input.appointmentDate,
        sequence,
        tokenNumber,
        input.bookingSource,
        priorityScore,
        initialStatus,
        initialStatus === 'WAITING' ? new Date() : null,
      ],
      client
    );
    const tokenId = tokenRes.rows[0].id;

    // 7. Record status history
    await query(
      `INSERT INTO queue_status_history (
         token_id, appointment_id, previous_status, new_status, changed_by_user_id, reason, metadata
       ) VALUES ($1, $2, NULL, 'CONFIRMED', $3, $4, $5::jsonb)`,
      [
        tokenId,
        appointmentId,
        input.actor.id,
        input.isEmergency
          ? `Emergency booking (${input.emergencyReason})`
          : `Token ${tokenNumber} issued via ${input.bookingSource}`,
        JSON.stringify({ bookingSource: input.bookingSource, isEmergency: Boolean(input.isEmergency) }),
      ],
      client
    );

    if (initialStatus === 'WAITING') {
      await query(
        `INSERT INTO queue_status_history (
           token_id, appointment_id, previous_status, new_status, changed_by_user_id, reason
         ) VALUES ($1, $2, 'CONFIRMED', 'ARRIVED', $3, 'Walk-in / immediate reception arrival'),
                  ($1, $2, 'ARRIVED', 'WAITING', $3, 'Entered live consultation queue')`,
        [tokenId, appointmentId, input.actor.id],
        client
      );
    }

    await recordAuditLog(
      {
        clinicId: config.doctor.clinic_id,
        actorUserId: input.actor.id,
        actorRole: input.actor.role,
        action: input.isEmergency ? 'EMERGENCY_APPOINTMENT_CREATED' : 'APPOINTMENT_CREATED',
        entityType: 'appointment',
        entityId: appointmentId,
        details: {
          tokenNumber,
          tokenSequence: sequence,
          bookingSource: input.bookingSource,
          appointmentDate: input.appointmentDate,
          isEmergency: Boolean(input.isEmergency),
        },
        ipAddress: input.ipAddress,
      },
      client
    );

    return {
      appointmentId,
      tokenId,
      tokenNumber,
      tokenSequence: sequence,
      queueSequence: sequence,
      clinicId: config.doctor.clinic_id,
      doctorId: input.doctorId,
      doctorName: config.doctor.full_name,
      patientId: patient.id,
      patientName: patient.full_name,
      patientPhone: patient.phone,
      consultationTypeName: config.consultationType!.name,
      appointmentDate: input.appointmentDate,
      bookedAt: bookedAt.toISOString(),
      bookedTimeLabel: formatKolkataTime12h(bookedAt),
      feeAmount: feeSnapshot,
      bookingSource: input.bookingSource,
      status: initialStatus,
      isEmergency: Boolean(input.isEmergency),
    };
  });

  // Recalculate dynamic queue & broadcast via Socket.IO
  const queueState = await recalculateAndBroadcastDoctorQueue(
    created.doctorId,
    created.appointmentDate
  );

  const tokenEntry =
    queueState?.queue.find((e) => e.appointmentId === created.appointmentId) ??
    queueState?.preArrival.find((e) => e.appointmentId === created.appointmentId) ??
    null;

  // Dispatch booking confirmation notification
  await dispatchNotification({
    clinicId: created.clinicId,
    patientId: created.patientId,
    appointmentId: created.appointmentId,
    type: 'APPOINTMENT_CONFIRMATION',
    channel: 'IN_APP',
    recipient: created.patientPhone,
    subject: `Booking Confirmed: Token ${created.tokenNumber}`,
    message: `Your token ${created.tokenNumber} with ${created.doctorName} (${created.consultationTypeName}) on ${created.appointmentDate} is confirmed.${
      tokenEntry ? ` Estimated consultation window: ${tokenEntry.estimatedWindowLabel}.` : ''
    }`,
  });

  return {
    ...created,
    queuePosition: tokenEntry?.queuePosition ?? 0,
    projectedQueuePosition: tokenEntry?.projectedQueuePosition ?? created.queueSequence,
    isProvisional: tokenEntry?.isProvisional ?? false,
    estimatedWaitMinMinutes: tokenEntry?.estimatedWaitMinMinutes ?? 0,
    estimatedWaitMaxMinutes: tokenEntry?.estimatedWaitMaxMinutes ?? 5,
    estimatedConsultationStart: tokenEntry?.estimatedConsultationStart ?? null,
    estimatedConsultationEnd: tokenEntry?.estimatedConsultationEnd ?? null,
    estimatedWindowLabel: tokenEntry?.estimatedWindowLabel ?? null,
    advisoryMessage:
      'Your token is confirmed. Your estimated consultation time may change depending on consultation duration and queue progress.',
    queueState,
  };
}

export async function cancelAppointment(params: {
  appointmentId: string;
  reason?: string;
  actor: AuthUser;
  ipAddress?: string;
}) {
  const cancelled = await withTransaction(async (client) => {
    const res = await query<{
      id: string;
      clinic_id: string;
      patient_id: string;
      doctor_id: string;
      slot_id: string | null;
      appointment_date: string;
      scheduled_start_time: string | null;
      status: string;
      token_id: string;
      token_number: string;
      patient_phone: string;
    }>(
      `SELECT a.id, a.clinic_id, a.patient_id, a.doctor_id, a.slot_id,
              to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
              to_char(a.scheduled_start_time, 'HH24:MI') AS scheduled_start_time,
              a.status, t.id AS token_id, t.token_number, p.phone AS patient_phone
       FROM appointments a
       JOIN tokens t ON t.appointment_id = a.id
       JOIN patients p ON p.id = a.patient_id
       WHERE a.id = $1
       FOR UPDATE OF a, t`,
      [params.appointmentId],
      client
    );
    const appt = res.rows[0];
    if (!appt) throw new NotFoundError('Appointment not found');

    if (params.actor.role === 'PATIENT' && params.actor.patientId !== appt.patient_id) {
      throw new ForbiddenError('Cannot cancel another patient’s appointment');
    }

    if (['COMPLETED', 'CANCELLED', 'RESCHEDULED', 'IN_CONSULTATION', 'NO_SHOW'].includes(appt.status)) {
      throw new ConflictError(`Cannot cancel an appointment with status ${appt.status}`);
    }

    if (params.actor.role === 'PATIENT' && appt.status === 'CALLED') {
      throw new ConflictError('Token has already been called. Please speak with reception.');
    }

    // Legacy slot-based rows still free their slot capacity cleanly; token numbers are NEVER reused
    if (appt.slot_id) {
      await query(
        `SELECT id FROM appointment_slots WHERE id = $1 FOR UPDATE`,
        [appt.slot_id],
        client
      );
      await query(
        `UPDATE appointment_slots
         SET booked_count = GREATEST(0, booked_count - 1), updated_at = NOW()
         WHERE id = $1`,
        [appt.slot_id],
        client
      );
    }

    await query(
      `UPDATE appointments
       SET status = 'CANCELLED', cancelled_at = NOW(), cancelled_by = $1,
           cancellation_reason = $2, updated_at = NOW()
       WHERE id = $3`,
      [params.actor.id, params.reason ?? 'Cancelled by user', appt.id],
      client
    );

    await query(
      `UPDATE tokens SET status = 'CANCELLED', queue_position = 0, updated_at = NOW() WHERE id = $1`,
      [appt.token_id],
      client
    );

    await query(
      `INSERT INTO queue_status_history (
         token_id, appointment_id, previous_status, new_status, changed_by_user_id, reason
       ) VALUES ($1, $2, $3, 'CANCELLED', $4, $5)`,
      [
        appt.token_id,
        appt.id,
        appt.status,
        params.actor.id,
        params.reason ?? 'Appointment cancelled',
      ],
      client
    );

    await recordAuditLog(
      {
        clinicId: appt.clinic_id,
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: 'APPOINTMENT_CANCELLED',
        entityType: 'appointment',
        entityId: appt.id,
        details: { tokenNumber: appt.token_number, reason: params.reason },
        ipAddress: params.ipAddress,
      },
      client
    );

    return appt;
  });

  await recalculateAndBroadcastDoctorQueue(cancelled.doctor_id, cancelled.appointment_date);

  await dispatchNotification({
    clinicId: cancelled.clinic_id,
    patientId: cancelled.patient_id,
    appointmentId: cancelled.id,
    type: 'APPOINTMENT_CANCELLATION',
    channel: 'IN_APP',
    recipient: cancelled.patient_phone,
    subject: `Appointment Cancelled: ${cancelled.token_number}`,
    message: `Your token (${cancelled.token_number}) for ${cancelled.appointment_date} has been cancelled.`,
  });

  return { cancelled: true, appointmentId: cancelled.id, tokenNumber: cancelled.token_number };
}

export async function rescheduleAppointment(params: {
  appointmentId: string;
  newDoctorId?: string;
  newDate: string;
  reason?: string;
  actor: AuthUser;
  ipAddress?: string;
}) {
  const outcome = await withTransaction(async (client) => {
    const oldRes = await query<{
      id: string;
      clinic_id: string;
      patient_id: string;
      doctor_id: string;
      consultation_type_id: string;
      slot_id: string | null;
      appointment_date: string;
      booking_source: BookingSource;
      status: string;
      notes: string | null;
      token_id: string;
      token_number: string;
      patient_phone: string;
    }>(
      `SELECT a.id, a.clinic_id, a.patient_id, a.doctor_id, a.consultation_type_id, a.slot_id,
              to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
              a.booking_source, a.status, a.notes,
              t.id AS token_id, t.token_number, p.phone AS patient_phone
       FROM appointments a
       JOIN tokens t ON t.appointment_id = a.id
       JOIN patients p ON p.id = a.patient_id
       WHERE a.id = $1
       FOR UPDATE OF a, t`,
      [params.appointmentId],
      client
    );
    const oldAppt = oldRes.rows[0];
    if (!oldAppt) throw new NotFoundError('Appointment not found');

    if (params.actor.role === 'PATIENT' && params.actor.patientId !== oldAppt.patient_id) {
      throw new ForbiddenError('Cannot reschedule another patient’s appointment');
    }

    if (['COMPLETED', 'CANCELLED', 'RESCHEDULED', 'IN_CONSULTATION', 'NO_SHOW'].includes(oldAppt.status)) {
      throw new ConflictError(`Cannot reschedule an appointment with status ${oldAppt.status}`);
    }

    const targetDoctorId = params.newDoctorId || oldAppt.doctor_id;

    // Free legacy slot capacity if old appointment had one
    if (oldAppt.slot_id) {
      await query('SELECT id FROM appointment_slots WHERE id = $1 FOR UPDATE', [oldAppt.slot_id], client);
      await query(
        `UPDATE appointment_slots SET booked_count = GREATEST(0, booked_count - 1), updated_at = NOW() WHERE id = $1`,
        [oldAppt.slot_id],
        client
      );
    }

    await query(
      `UPDATE appointments SET status = 'RESCHEDULED', updated_at = NOW() WHERE id = $1`,
      [oldAppt.id],
      client
    );
    await query(
      `UPDATE tokens SET status = 'RESCHEDULED', queue_position = 0, updated_at = NOW() WHERE id = $1`,
      [oldAppt.token_id],
      client
    );
    await query(
      `INSERT INTO queue_status_history (
         token_id, appointment_id, previous_status, new_status, changed_by_user_id, reason
       ) VALUES ($1, $2, $3, 'RESCHEDULED', $4, $5)`,
      [
        oldAppt.token_id,
        oldAppt.id,
        oldAppt.status,
        params.actor.id,
        params.reason ?? `Rescheduled to ${params.newDate}`,
      ],
      client
    );

    // Serialize on target doctor + date & validate eligibility
    await query(
      `SELECT pg_advisory_xact_lock(hashtext($1))`,
      [`${targetDoctorId}:${params.newDate}`],
      client
    );

    const config = await resolveDoctorConsultationConfig(
      targetDoctorId,
      oldAppt.consultation_type_id,
      params.newDate,
      client
    );

    await validateDoctorDateEligibility(
      targetDoctorId,
      params.newDate,
      false,
      config,
      client
    );

    const { sequence, tokenNumber } = await generateNextDoctorDailyToken(
      targetDoctorId,
      params.newDate,
      client
    );

    const bookingSource: BookingSource =
      params.actor.role === 'PATIENT' ? 'ONLINE' : oldAppt.booking_source;
    const reschedFeeSnapshot = computeFeeSnapshot(config);

    const newApptRes = await query<{ id: string }>(
      `INSERT INTO appointments (
         clinic_id, patient_id, doctor_id, consultation_type_id, slot_id,
         appointment_date, booked_at, queue_sequence, fee_amount,
         scheduled_start_time, scheduled_end_time, scheduled_at,
         booking_source, status, notes, rescheduled_from_id, created_by_user_id
       ) VALUES ($1, $2, $3, $4, NULL, $5, NOW(), $6, $7, NULL, NULL, NULL, $8, 'CONFIRMED', $9, $10, $11)
       RETURNING id`,
      [
        config.doctor.clinic_id,
        oldAppt.patient_id,
        targetDoctorId,
        oldAppt.consultation_type_id,
        params.newDate,
        sequence,
        reschedFeeSnapshot,
        bookingSource,
        oldAppt.notes,
        oldAppt.id,
        params.actor.id,
      ],
      client
    );
    const newApptId = newApptRes.rows[0].id;

    const newTokenRes = await query<{ id: string }>(
      `INSERT INTO tokens (
         clinic_id, appointment_id, patient_id, doctor_id, appointment_date,
         token_sequence, token_number, booking_source, queue_position, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, 'CONFIRMED')
       RETURNING id`,
      [
        config.doctor.clinic_id,
        newApptId,
        oldAppt.patient_id,
        targetDoctorId,
        params.newDate,
        sequence,
        tokenNumber,
        bookingSource,
      ],
      client
    );

    await query(
      `INSERT INTO queue_status_history (
         token_id, appointment_id, previous_status, new_status, changed_by_user_id, reason
       ) VALUES ($1, $2, NULL, 'CONFIRMED', $3, $4)`,
      [
        newTokenRes.rows[0].id,
        newApptId,
        params.actor.id,
        `Rescheduled from token ${oldAppt.token_number}`,
      ],
      client
    );

    await recordAuditLog(
      {
        clinicId: config.doctor.clinic_id,
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: 'APPOINTMENT_RESCHEDULED',
        entityType: 'appointment',
        entityId: newApptId,
        details: {
          previousAppointmentId: oldAppt.id,
          previousToken: oldAppt.token_number,
          newToken: tokenNumber,
          newDate: params.newDate,
        },
        ipAddress: params.ipAddress,
      },
      client
    );

    return {
      oldDoctorId: oldAppt.doctor_id,
      oldDate: oldAppt.appointment_date,
      newDoctorId: targetDoctorId,
      newDate: params.newDate,
      newAppointmentId: newApptId,
      newTokenNumber: tokenNumber,
      clinicId: config.doctor.clinic_id,
      patientId: oldAppt.patient_id,
      patientPhone: oldAppt.patient_phone,
      doctorName: config.doctor.full_name,
    };
  });

  await recalculateAndBroadcastDoctorQueue(outcome.oldDoctorId, outcome.oldDate);
  const newQueueState = await recalculateAndBroadcastDoctorQueue(
    outcome.newDoctorId,
    outcome.newDate
  );

  const newTokenEntry =
    newQueueState?.preArrival.find((e) => e.appointmentId === outcome.newAppointmentId) ??
    newQueueState?.queue.find((e) => e.appointmentId === outcome.newAppointmentId) ??
    null;

  await dispatchNotification({
    clinicId: outcome.clinicId,
    patientId: outcome.patientId,
    appointmentId: outcome.newAppointmentId,
    type: 'APPOINTMENT_RESCHEDULED',
    channel: 'IN_APP',
    recipient: outcome.patientPhone,
    subject: `Appointment Rescheduled: ${outcome.newTokenNumber}`,
    message: `Your appointment with ${outcome.doctorName} has been rescheduled to ${outcome.newDate}. New token: ${outcome.newTokenNumber}.${
      newTokenEntry ? ` Estimated consultation window: ${newTokenEntry.estimatedWindowLabel}.` : ''
    }`,
  });

  return {
    ...outcome,
    estimatedWindowLabel: newTokenEntry?.estimatedWindowLabel ?? null,
    estimatedWaitMinMinutes: newTokenEntry?.estimatedWaitMinMinutes ?? null,
    estimatedWaitMaxMinutes: newTokenEntry?.estimatedWaitMaxMinutes ?? null,
  };
}
