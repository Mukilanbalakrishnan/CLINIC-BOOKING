import { DbExecutor, query } from '../../config/database';
import {
  formatKolkataTime12h,
  formatKolkataWindow,
  getClinicDateStr,
  toKolkataDate,
} from '../../utils/timezone';
import { getDayOfWeekFromDateStr } from '../availability/availability.service';

export interface DurationEstimateStats {
  averageMinutes: number;
  stdDevMinutes: number;
  sampleCount: number;
  source: 'DOCTOR_AND_TYPE' | 'DOCTOR_OVERALL' | 'TYPE_OVERALL' | 'CONFIGURED_DEFAULT';
}

export interface QueuedTokenRow {
  token_id: string;
  appointment_id: string;
  clinic_id: string;
  patient_id: string;
  patient_name: string;
  patient_phone: string;
  doctor_id: string;
  consultation_type_id: string;
  consultation_type_name: string;
  configured_duration_minutes: number;
  appointment_date: string;
  booked_at: string | Date;
  queue_sequence: number | null;
  scheduled_start_time: string | null;
  scheduled_end_time: string | null;
  scheduled_at: string | Date | null;
  booking_source: string;
  token_sequence: number;
  token_number: string;
  queue_position: number;
  priority_score: number;
  status: string;
  is_emergency: boolean;
  emergency_level: number;
  emergency_reason: string | null;
  checked_in_at: string | Date | null;
  called_at: string | Date | null;
  consultation_started_at: string | Date | null;
  consultation_completed_at: string | Date | null;
}

export interface CalculatedQueueEntry {
  appointmentId: string;
  tokenId: string;
  tokenNumber: string;
  tokenSequence: number;
  queueSequence: number;
  patientId: string;
  patientName: string;
  patientPhone: string;
  doctorId: string;
  consultationTypeId: string;
  consultationTypeName: string;
  appointmentDate: string;
  bookedAt: string;
  bookedTimeLabel: string;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  scheduledAt: string | null;
  scheduledTimeLabel: string | null;
  bookingSource: string;
  status: string;
  queuePosition: number;
  projectedQueuePosition: number;
  isProvisional: boolean;
  priorityScore: number;
  isEmergency: boolean;
  emergencyLevel: number;
  emergencyReason: string | null;
  checkedInAt: string | null;
  checkedInTimeLabel: string | null;
  isOverdueArrival: boolean;
  consultationStartedAt: string | null;
  estimatedDurationMinutes: number;
  durationSampleCount: number;
  durationSource: string;
  estimatedWaitMinMinutes: number;
  estimatedWaitMaxMinutes: number;
  estimatedConsultationAt: string;
  estimatedConsultationStart: string;
  estimatedConsultationEnd: string;
  estimatedWindowLabel: string;
  elapsedMinutes?: number;
  remainingMinMinutes?: number;
  remainingMaxMinutes?: number;
}

function clampOutliersAndAverage(values: number[]): { mean: number; stdDev: number } {
  if (values.length === 0) return { mean: 15, stdDev: 3 };
  if (values.length === 1) {
    const v = values[0];
    return { mean: v, stdDev: Math.max(2, Math.round(v * 0.2)) };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];

  const minAllowed = Math.max(3, median * 0.5);
  const maxAllowed = median * 2.0;
  const clamped = values.map((v) => Math.min(maxAllowed, Math.max(minAllowed, v)));

  let weightedSum = 0;
  let totalWeight = 0;
  clamped.forEach((v, idx) => {
    const w = 1 / (1 + idx * 0.08);
    weightedSum += v * w;
    totalWeight += w;
  });
  const mean = weightedSum / totalWeight;

  const variance =
    clamped.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / clamped.length;
  const rawStd = Math.sqrt(variance);
  const stdDev = Math.min(
    Math.round(mean * 0.45),
    Math.max(2, Math.round(rawStd || mean * 0.15))
  );

  return {
    mean: Math.max(3, Math.round(mean)),
    stdDev,
  };
}

export async function getEstimatedDurationStats(
  doctorId: string,
  consultationTypeId: string,
  clinicId: string,
  configuredDefault: number,
  lookbackDays: number,
  executor?: DbExecutor
): Promise<DurationEstimateStats> {
  const docTypeRes = await query<{ actual_duration_minutes: string }>(
    `SELECT actual_duration_minutes
     FROM consultation_sessions
     WHERE doctor_id = $1
       AND consultation_type_id = $2
       AND completed_at IS NOT NULL
       AND actual_duration_minutes > 0
       AND completed_at >= NOW() - ($3::int * INTERVAL '1 day')
     ORDER BY completed_at DESC
     LIMIT 30`,
    [doctorId, consultationTypeId, lookbackDays],
    executor
  );

  if (docTypeRes.rows.length >= 3) {
    const vals = docTypeRes.rows.map((r) => Number(r.actual_duration_minutes));
    const stats = clampOutliersAndAverage(vals);
    return {
      averageMinutes: stats.mean,
      stdDevMinutes: stats.stdDev,
      sampleCount: vals.length,
      source: 'DOCTOR_AND_TYPE',
    };
  }

  const docRes = await query<{ actual_duration_minutes: string }>(
    `SELECT actual_duration_minutes
     FROM consultation_sessions
     WHERE doctor_id = $1
       AND completed_at IS NOT NULL
       AND actual_duration_minutes > 0
       AND completed_at >= NOW() - ($2::int * INTERVAL '1 day')
     ORDER BY completed_at DESC
     LIMIT 30`,
    [doctorId, lookbackDays],
    executor
  );

  if (docRes.rows.length >= 3) {
    const vals = docRes.rows.map((r) => Number(r.actual_duration_minutes));
    const stats = clampOutliersAndAverage(vals);
    const blendedMean = Math.round(stats.mean * 0.5 + configuredDefault * 0.5);
    return {
      averageMinutes: blendedMean,
      stdDevMinutes: stats.stdDev,
      sampleCount: vals.length,
      source: 'DOCTOR_OVERALL',
    };
  }

  const typeRes = await query<{ actual_duration_minutes: string }>(
    `SELECT actual_duration_minutes
     FROM consultation_sessions
     WHERE clinic_id = $1
       AND consultation_type_id = $2
       AND completed_at IS NOT NULL
       AND actual_duration_minutes > 0
       AND completed_at >= NOW() - ($3::int * INTERVAL '1 day')
     ORDER BY completed_at DESC
     LIMIT 30`,
    [clinicId, consultationTypeId, lookbackDays],
    executor
  );

  if (typeRes.rows.length >= 3) {
    const vals = typeRes.rows.map((r) => Number(r.actual_duration_minutes));
    const stats = clampOutliersAndAverage(vals);
    return {
      averageMinutes: stats.mean,
      stdDevMinutes: stats.stdDev,
      sampleCount: vals.length,
      source: 'TYPE_OVERALL',
    };
  }

  return {
    averageMinutes: configuredDefault,
    stdDevMinutes: Math.max(2, Math.round(configuredDefault * 0.2)),
    sampleCount: docTypeRes.rows.length,
    source: 'CONFIGURED_DEFAULT',
  };
}

function advanceOverBreaks(
  cursorMs: number,
  durationMs: number,
  breaks: Array<{ startMs: number; endMs: number }>
): number {
  let current = cursorMs;
  let changed = true;
  while (changed) {
    changed = false;
    for (const br of breaks) {
      if (current < br.endMs && current + durationMs > br.startMs) {
        current = br.endMs;
        changed = true;
      }
    }
  }
  return current;
}

function alignBaseMinuteMs(nowMs: number): number {
  const remainder = nowMs % 60000;
  // In the final 25 seconds of a minute, advance to the upcoming whole minute
  // so an instant display never shows a past minute by the time it renders.
  if (remainder >= 35000) {
    return nowMs - remainder + 60000;
  }
  return nowMs - remainder;
}

function toIsoStringOrNull(value: string | Date | null): string | null {
  if (!value) return null;
  return new Date(value).toISOString();
}

export async function calculateDoctorQueueState(
  doctorId: string,
  dateStr: string,
  options?: { referenceNow?: Date; persistQueuePositions?: boolean },
  executor?: DbExecutor
) {
  const now = options?.referenceNow ?? new Date();
  const rawNowMs = now.getTime();
  const baseNowMs = alignBaseMinuteMs(rawNowMs);

  const docRes = await query<{
    id: string;
    clinic_id: string;
    full_name: string;
    specialization: string;
    availability_status: string;
    is_available_for_consultation: boolean;
    status_reason: string | null;
    paused_at: string | null;
    default_consultation_duration_minutes: number;
  }>(
    `SELECT id, clinic_id, full_name, specialization, availability_status,
            is_available_for_consultation, status_reason, paused_at,
            default_consultation_duration_minutes
     FROM doctors WHERE id = $1 LIMIT 1`,
    [doctorId],
    executor
  );
  const doctor = docRes.rows[0];
  if (!doctor) {
    return null;
  }

  const settingsRes = await query<{
    historical_lookback_days: number;
    late_arrival_grace_minutes: number;
    emergency_priority_mode: string;
  }>(
    `SELECT historical_lookback_days, late_arrival_grace_minutes, emergency_priority_mode
     FROM clinic_settings WHERE clinic_id = $1 LIMIT 1`,
    [doctor.clinic_id],
    executor
  );
  const lookbackDays = settingsRes.rows[0]?.historical_lookback_days ?? 30;
  const lateGraceMs = (settingsRes.rows[0]?.late_arrival_grace_minutes ?? 15) * 60000;
  const emergencyMode = settingsRes.rows[0]?.emergency_priority_mode ?? 'IMMEDIATE_NEXT';

  const dayOfWeek = getDayOfWeekFromDateStr(dateStr);
  const todayStr = getClinicDateStr(now);
  const isFutureDate = dateStr > todayStr;

  const scheduleRes = await query<{
    start_time: string;
    end_time: string;
  }>(
    `SELECT to_char(MIN(start_time), 'HH24:MI') AS start_time,
            to_char(MAX(end_time), 'HH24:MI') AS end_time
     FROM doctor_schedules
     WHERE doctor_id = $1 AND day_of_week = $2 AND is_active = TRUE`,
    [doctorId, dayOfWeek],
    executor
  );

  const scheduleStartTime = scheduleRes.rows[0]?.start_time || '09:00';
  const scheduleEndTime = scheduleRes.rows[0]?.end_time || '17:00';
  const scheduleStartMs = toKolkataDate(dateStr, scheduleStartTime).getTime();
  const scheduleEndMs = toKolkataDate(dateStr, scheduleEndTime).getTime();

  const doctorBaselineMs = isFutureDate
    ? scheduleStartMs
    : Math.max(baseNowMs, scheduleStartMs);
  const waitOriginMs = isFutureDate ? scheduleStartMs : baseNowMs;

  const breaksRes = await query<{
    title: string;
    break_type: string;
    start_time: string;
    end_time: string;
  }>(
    `SELECT title, break_type,
            to_char(start_time, 'HH24:MI') AS start_time,
            to_char(end_time, 'HH24:MI') AS end_time
     FROM doctor_breaks
     WHERE doctor_id = $1
       AND is_active = TRUE
       AND (break_date = $2 OR (break_date IS NULL AND day_of_week = $3))
     ORDER BY start_time ASC`,
    [doctorId, dateStr, dayOfWeek],
    executor
  );

  const breakWindows = breaksRes.rows.map((b) => ({
    title: b.title,
    breakType: b.break_type,
    startTime: b.start_time,
    endTime: b.end_time,
    startMs: toKolkataDate(dateStr, b.start_time).getTime(),
    endMs: toKolkataDate(dateStr, b.end_time).getTime(),
  }));

  const tokensRes = await query<QueuedTokenRow>(
    `SELECT t.id AS token_id,
            t.appointment_id,
            t.clinic_id,
            t.patient_id,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            t.doctor_id,
            a.consultation_type_id,
            ct.name AS consultation_type_name,
            COALESCE(dct.custom_duration_minutes, ct.estimated_duration_minutes, $3) AS configured_duration_minutes,
            to_char(t.appointment_date, 'YYYY-MM-DD') AS appointment_date,
            COALESCE(a.booked_at, a.created_at) AS booked_at,
            a.queue_sequence,
            to_char(a.scheduled_start_time, 'HH24:MI') AS scheduled_start_time,
            to_char(a.scheduled_end_time, 'HH24:MI') AS scheduled_end_time,
            a.scheduled_at,
            t.booking_source,
            t.token_sequence,
            t.token_number,
            t.queue_position,
            t.priority_score,
            t.status,
            a.is_emergency,
            a.emergency_level,
            a.emergency_reason,
            t.checked_in_at,
            t.called_at,
            t.consultation_started_at,
            t.consultation_completed_at
     FROM tokens t
     JOIN appointments a ON a.id = t.appointment_id
     JOIN patients p ON p.id = t.patient_id
     JOIN consultation_types ct ON ct.id = a.consultation_type_id
     LEFT JOIN doctor_consultation_types dct
       ON dct.doctor_id = t.doctor_id AND dct.consultation_type_id = a.consultation_type_id
     WHERE t.doctor_id = $1 AND t.appointment_date = $2`,
    [doctorId, dateStr, doctor.default_consultation_duration_minutes],
    executor
  );

  const allRows = tokensRes.rows;

  const durationStatsCache = new Map<string, DurationEstimateStats>();
  const getStats = async (ctId: string, defaultDur: number) => {
    const key = `${ctId}:${defaultDur}`;
    if (!durationStatsCache.has(key)) {
      const stats = await getEstimatedDurationStats(
        doctorId,
        ctId,
        doctor.clinic_id,
        defaultDur,
        lookbackDays,
        executor
      );
      durationStatsCache.set(key, stats);
    }
    return durationStatsCache.get(key)!;
  };

  const getLegacyScheduledDate = (row: QueuedTokenRow): Date | null => {
    if (row.scheduled_at) return new Date(row.scheduled_at);
    if (row.scheduled_start_time) return toKolkataDate(row.appointment_date, row.scheduled_start_time);
    return null;
  };

  const currentRow = allRows.find((r) => r.status === 'IN_CONSULTATION') ?? null;
  // ONLY checked-in / arrived / called patients enter the active waiting queue
  const activeRows = allRows.filter((r) => ['CALLED', 'WAITING', 'ARRIVED'].includes(r.status));
  const preArrivalRows = allRows.filter((r) => ['BOOKED', 'CONFIRMED'].includes(r.status));
  const completedCount = allRows.filter((r) => r.status === 'COMPLETED').length;
  const cancelledCount = allRows.filter((r) => r.status === 'CANCELLED').length;
  const noShowCount = allRows.filter((r) => r.status === 'NO_SHOW').length;

  activeRows.sort((a, b) => {
    if (a.status === 'CALLED' && b.status !== 'CALLED') return -1;
    if (b.status === 'CALLED' && a.status !== 'CALLED') return 1;

    if (emergencyMode === 'IMMEDIATE_NEXT' || emergencyMode === 'TOP_OF_QUEUE') {
      if (a.is_emergency !== b.is_emergency) return a.is_emergency ? -1 : 1;
      if (a.emergency_level !== b.emergency_level) return b.emergency_level - a.emergency_level;
    }

    if (a.priority_score !== b.priority_score) return b.priority_score - a.priority_score;

    const aCheck = a.checked_in_at ? new Date(a.checked_in_at).getTime() : Number.MAX_SAFE_INTEGER;
    const bCheck = b.checked_in_at ? new Date(b.checked_in_at).getTime() : Number.MAX_SAFE_INTEGER;
    if (aCheck !== bCheck) return aCheck - bCheck;
    return a.token_sequence - b.token_sequence;
  });

  preArrivalRows.sort((a, b) => a.token_sequence - b.token_sequence);

  let cursorMeanMs = doctorBaselineMs;
  let cumVariance = 0;

  let currentConsultation: CalculatedQueueEntry | null = null;
  if (currentRow) {
    const stats = await getStats(
      currentRow.consultation_type_id,
      Number(currentRow.configured_duration_minutes)
    );
    const startedMs = currentRow.consultation_started_at
      ? new Date(currentRow.consultation_started_at).getTime()
      : rawNowMs;
    const elapsedMin = Math.max(0, Math.round((rawNowMs - startedMs) / 60000));
    const rawRemaining = stats.averageMinutes - elapsedMin;

    const remainingMin =
      rawRemaining > 2
        ? Math.max(2, rawRemaining - Math.round(stats.stdDevMinutes * 0.5))
        : 2;
    const remainingMax =
      rawRemaining > 2
        ? Math.max(remainingMin + 2, rawRemaining + Math.round(stats.stdDevMinutes * 0.5))
        : Math.max(5, Math.round(stats.stdDevMinutes * 1.2));

    const remainingMean = Math.round((remainingMin + remainingMax) / 2);
    cursorMeanMs = Math.max(doctorBaselineMs, baseNowMs + remainingMean * 60000);
    cumVariance += Math.pow(stats.stdDevMinutes, 2);

    const estStart = new Date(startedMs);
    const estEnd = new Date(Math.max(baseNowMs + remainingMax * 60000, estStart.getTime() + 5 * 60000));
    const legacyScheduled = getLegacyScheduledDate(currentRow);
    const checkedInIso = toIsoStringOrNull(currentRow.checked_in_at);
    const bookedAtDate = new Date(currentRow.booked_at);

    currentConsultation = {
      appointmentId: currentRow.appointment_id,
      tokenId: currentRow.token_id,
      tokenNumber: currentRow.token_number,
      tokenSequence: currentRow.token_sequence,
      queueSequence: currentRow.queue_sequence ?? currentRow.token_sequence,
      patientId: currentRow.patient_id,
      patientName: currentRow.patient_name,
      patientPhone: currentRow.patient_phone,
      doctorId: currentRow.doctor_id,
      consultationTypeId: currentRow.consultation_type_id,
      consultationTypeName: currentRow.consultation_type_name,
      appointmentDate: currentRow.appointment_date,
      bookedAt: bookedAtDate.toISOString(),
      bookedTimeLabel: formatKolkataTime12h(bookedAtDate),
      scheduledStartTime: currentRow.scheduled_start_time,
      scheduledEndTime: currentRow.scheduled_end_time,
      scheduledAt: legacyScheduled ? legacyScheduled.toISOString() : null,
      scheduledTimeLabel: legacyScheduled ? formatKolkataTime12h(legacyScheduled) : null,
      bookingSource: currentRow.booking_source,
      status: currentRow.status,
      queuePosition: 0,
      projectedQueuePosition: 0,
      isProvisional: isFutureDate,
      priorityScore: currentRow.priority_score,
      isEmergency: currentRow.is_emergency,
      emergencyLevel: currentRow.emergency_level,
      emergencyReason: currentRow.emergency_reason,
      checkedInAt: checkedInIso,
      checkedInTimeLabel: checkedInIso ? formatKolkataTime12h(checkedInIso) : null,
      isOverdueArrival: Boolean(
        legacyScheduled &&
          checkedInIso &&
          new Date(checkedInIso).getTime() > legacyScheduled.getTime() + lateGraceMs
      ),
      consultationStartedAt: toIsoStringOrNull(currentRow.consultation_started_at),
      estimatedDurationMinutes: stats.averageMinutes,
      durationSampleCount: stats.sampleCount,
      durationSource: stats.source,
      estimatedWaitMinMinutes: 0,
      estimatedWaitMaxMinutes: 0,
      estimatedConsultationAt: estStart.toISOString(),
      estimatedConsultationStart: estStart.toISOString(),
      estimatedConsultationEnd: estEnd.toISOString(),
      estimatedWindowLabel: `In session (${elapsedMin}m elapsed)`,
      elapsedMinutes: elapsedMin,
      remainingMinMinutes: remainingMin,
      remainingMaxMinutes: remainingMax,
    };
  }

  // Account for doctor breaks or paused availability
  const activeBreakNow = breakWindows.find(
    (b) => cursorMeanMs >= b.startMs && cursorMeanMs < b.endMs
  );
  if (activeBreakNow) {
    cursorMeanMs = Math.max(cursorMeanMs, activeBreakNow.endMs);
  }
  if (
    !doctor.is_available_for_consultation ||
    doctor.availability_status === 'ON_BREAK' ||
    doctor.availability_status === 'PAUSED'
  ) {
    if (!activeBreakNow && doctor.availability_status === 'PAUSED' && !isFutureDate) {
      cursorMeanMs = Math.max(cursorMeanMs, baseNowMs + 10 * 60000);
      cumVariance += 25;
    }
  }

  const queue: CalculatedQueueEntry[] = [];

  for (let i = 0; i < activeRows.length; i++) {
    const row = activeRows[i];
    const position = i + 1;
    const stats = await getStats(
      row.consultation_type_id,
      Number(row.configured_duration_minutes)
    );
    const durationMs = stats.averageMinutes * 60000;

    cursorMeanMs = Math.max(cursorMeanMs, doctorBaselineMs);
    cursorMeanMs = advanceOverBreaks(cursorMeanMs, durationMs, breakWindows);

    const spreadMin = Math.max(2, Math.round(Math.sqrt(cumVariance)));
    const waitMeanMin = Math.max(0, Math.round((cursorMeanMs - waitOriginMs) / 60000));
    const minWaitFloorMin = Math.max(0, Math.ceil((doctorBaselineMs - waitOriginMs) / 60000));

    const isImmediate =
      waitMeanMin === 0 &&
      i === 0 &&
      !currentRow &&
      doctor.is_available_for_consultation &&
      !isFutureDate;

    const waitMin = isImmediate
      ? 0
      : Math.max(minWaitFloorMin, waitMeanMin - Math.floor(spreadMin * 0.35));
    const waitMax = isImmediate
      ? Math.max(3, Math.min(5, stats.stdDevMinutes + 1))
      : Math.max(
          waitMin + 3,
          waitMeanMin + Math.ceil(spreadMin * 0.65) + Math.min(5, stats.stdDevMinutes)
        );

    const estStartMs = Math.max(doctorBaselineMs, waitOriginMs + waitMin * 60000);
    const estEndMs = Math.max(estStartMs + 3 * 60000, waitOriginMs + waitMax * 60000);
    const estStart = new Date(estStartMs);
    const estEnd = new Date(estEndMs);

    const checkedInIso = toIsoStringOrNull(row.checked_in_at);
    const legacyScheduled = getLegacyScheduledDate(row);
    const bookedAtDate = new Date(row.booked_at);

    queue.push({
      appointmentId: row.appointment_id,
      tokenId: row.token_id,
      tokenNumber: row.token_number,
      tokenSequence: row.token_sequence,
      queueSequence: row.queue_sequence ?? row.token_sequence,
      patientId: row.patient_id,
      patientName: row.patient_name,
      patientPhone: row.patient_phone,
      doctorId: row.doctor_id,
      consultationTypeId: row.consultation_type_id,
      consultationTypeName: row.consultation_type_name,
      appointmentDate: row.appointment_date,
      bookedAt: bookedAtDate.toISOString(),
      bookedTimeLabel: formatKolkataTime12h(bookedAtDate),
      scheduledStartTime: row.scheduled_start_time,
      scheduledEndTime: row.scheduled_end_time,
      scheduledAt: legacyScheduled ? legacyScheduled.toISOString() : null,
      scheduledTimeLabel: legacyScheduled ? formatKolkataTime12h(legacyScheduled) : null,
      bookingSource: row.booking_source,
      status: row.status,
      queuePosition: position,
      projectedQueuePosition: position,
      isProvisional: isFutureDate,
      priorityScore: row.priority_score,
      isEmergency: row.is_emergency,
      emergencyLevel: row.emergency_level,
      emergencyReason: row.emergency_reason,
      checkedInAt: checkedInIso,
      checkedInTimeLabel: checkedInIso ? formatKolkataTime12h(checkedInIso) : null,
      isOverdueArrival: Boolean(
        legacyScheduled &&
          checkedInIso &&
          new Date(checkedInIso).getTime() > legacyScheduled.getTime() + lateGraceMs
      ),
      consultationStartedAt: toIsoStringOrNull(row.consultation_started_at),
      estimatedDurationMinutes: stats.averageMinutes,
      durationSampleCount: stats.sampleCount,
      durationSource: stats.source,
      estimatedWaitMinMinutes: waitMin,
      estimatedWaitMaxMinutes: waitMax,
      estimatedConsultationAt: estStart.toISOString(),
      estimatedConsultationStart: estStart.toISOString(),
      estimatedConsultationEnd: estEnd.toISOString(),
      estimatedWindowLabel: formatKolkataWindow(estStart, estEnd),
    });

    if (options?.persistQueuePositions) {
      await query(
        `UPDATE tokens
         SET queue_position = $1, estimated_consultation_at = $2, updated_at = NOW()
         WHERE id = $3`,
        [position, estStart, row.token_id],
        executor
      );
    }

    cursorMeanMs += durationMs;
    cumVariance += Math.pow(stats.stdDevMinutes, 2);
  }

  // Pre-arrival confirmed appointments stay strictly outside active queue (queuePosition = 0)
  // while exposing projectedQueuePosition and provisional dynamic estimates.
  const preArrival: CalculatedQueueEntry[] = [];
  let preCursorMs = Math.max(cursorMeanMs, doctorBaselineMs);
  let preVariance = cumVariance;

  for (let i = 0; i < preArrivalRows.length; i++) {
    const row = preArrivalRows[i];
    const stats = await getStats(
      row.consultation_type_id,
      Number(row.configured_duration_minutes)
    );
    const durationMs = stats.averageMinutes * 60000;
    preCursorMs = Math.max(preCursorMs, doctorBaselineMs);
    preCursorMs = advanceOverBreaks(preCursorMs, durationMs, breakWindows);

    const waitMeanMin = Math.max(0, Math.round((preCursorMs - waitOriginMs) / 60000));
    const spreadMin = isFutureDate
      ? 0
      : Math.max(2, Math.round(Math.sqrt(preVariance + Math.pow(stats.stdDevMinutes, 2))));

    let waitMin: number;
    let waitMax: number;
    let estStartMs: number;
    let estEndMs: number;

    if (isFutureDate) {
      waitMin = waitMeanMin;
      waitMax = waitMeanMin + stats.averageMinutes;
      estStartMs = preCursorMs;
      estEndMs = preCursorMs + durationMs;
    } else if (queue.length === 0 && !currentRow && i === 0 && preCursorMs === doctorBaselineMs) {
      waitMin = Math.max(0, waitMeanMin);
      waitMax = Math.max(waitMin + 4, waitMeanMin + Math.min(5, stats.stdDevMinutes + 1));
      estStartMs = Math.max(doctorBaselineMs, waitOriginMs + waitMin * 60000);
      estEndMs = Math.max(estStartMs + 4 * 60000, waitOriginMs + waitMax * 60000);
    } else {
      waitMin = Math.max(0, waitMeanMin - Math.floor(spreadMin * 0.35));
      waitMax = Math.max(waitMin + 5, waitMeanMin + Math.ceil(spreadMin * 0.65));
      estStartMs = Math.max(doctorBaselineMs, waitOriginMs + waitMin * 60000);
      estEndMs = Math.max(estStartMs + 5 * 60000, waitOriginMs + waitMax * 60000);
    }

    const estStart = new Date(estStartMs);
    const estEnd = new Date(estEndMs);
    const legacyScheduled = getLegacyScheduledDate(row);
    const bookedAtDate = new Date(row.booked_at);
    const projectedPosition = queue.length + i + 1;

    preArrival.push({
      appointmentId: row.appointment_id,
      tokenId: row.token_id,
      tokenNumber: row.token_number,
      tokenSequence: row.token_sequence,
      queueSequence: row.queue_sequence ?? row.token_sequence,
      patientId: row.patient_id,
      patientName: row.patient_name,
      patientPhone: row.patient_phone,
      doctorId: row.doctor_id,
      consultationTypeId: row.consultation_type_id,
      consultationTypeName: row.consultation_type_name,
      appointmentDate: row.appointment_date,
      bookedAt: bookedAtDate.toISOString(),
      bookedTimeLabel: formatKolkataTime12h(bookedAtDate),
      scheduledStartTime: row.scheduled_start_time,
      scheduledEndTime: row.scheduled_end_time,
      scheduledAt: legacyScheduled ? legacyScheduled.toISOString() : null,
      scheduledTimeLabel: legacyScheduled ? formatKolkataTime12h(legacyScheduled) : null,
      bookingSource: row.booking_source,
      status: row.status,
      queuePosition: 0,
      projectedQueuePosition: projectedPosition,
      isProvisional: isFutureDate,
      priorityScore: row.priority_score,
      isEmergency: row.is_emergency,
      emergencyLevel: row.emergency_level,
      emergencyReason: row.emergency_reason,
      checkedInAt: null,
      checkedInTimeLabel: null,
      isOverdueArrival: Boolean(
        legacyScheduled && rawNowMs > legacyScheduled.getTime() + lateGraceMs
      ),
      consultationStartedAt: toIsoStringOrNull(row.consultation_started_at),
      estimatedDurationMinutes: stats.averageMinutes,
      durationSampleCount: stats.sampleCount,
      durationSource: stats.source,
      estimatedWaitMinMinutes: waitMin,
      estimatedWaitMaxMinutes: waitMax,
      estimatedConsultationAt: estStart.toISOString(),
      estimatedConsultationStart: estStart.toISOString(),
      estimatedConsultationEnd: estEnd.toISOString(),
      estimatedWindowLabel: formatKolkataWindow(estStart, estEnd),
    });

    if (options?.persistQueuePositions) {
      await query(
        `UPDATE tokens
         SET queue_position = 0, estimated_consultation_at = $1, updated_at = NOW()
         WHERE id = $2`,
        [estStart, row.token_id],
        executor
      );
    }

    preCursorMs += durationMs;
    preVariance += Math.pow(stats.stdDevMinutes, 2);
  }

  return {
    clinicId: doctor.clinic_id,
    doctorId: doctor.id,
    doctorName: doctor.full_name,
    doctorSpecialization: doctor.specialization,
    date: dateStr,
    timezone: 'Asia/Kolkata',
    clinicTimeLabel: formatKolkataTime12h(now),
    workingHours: {
      startTime: scheduleStartTime,
      endTime: scheduleEndTime,
      startTimeLabel: formatKolkataTime12h(new Date(scheduleStartMs)),
      endTimeLabel: formatKolkataTime12h(new Date(scheduleEndMs)),
    },
    isProvisionalEstimate: isFutureDate,
    estimatedNextCursorAt: new Date(Math.max(preCursorMs, doctorBaselineMs)).toISOString(),
    estimatedNextVariance: preVariance,
    doctorAvailabilityStatus: doctor.availability_status,
    isAvailableForConsultation: doctor.is_available_for_consultation,
    statusReason: doctor.status_reason,
    breaks: breakWindows.map((b) => ({
      title: b.title,
      breakType: b.breakType,
      startTime: b.startTime,
      endTime: b.endTime,
    })),
    currentConsultation,
    queue,
    preArrival,
    stats: {
      waitingCount: activeRows.filter((r) => r.status === 'WAITING').length,
      arrivedCount: activeRows.filter((r) => r.status === 'ARRIVED').length,
      calledCount: activeRows.filter((r) => r.status === 'CALLED').length,
      inConsultationCount: currentConsultation ? 1 : 0,
      preArrivalCount: preArrival.length,
      completedCount,
      cancelledCount,
      noShowCount,
    },
    updatedAt: now.toISOString(),
  };
}
