import { DbExecutor, query } from '../../config/database';
import { BadRequestError, NotFoundError } from '../../utils/errors';
import {
  formatKolkataTime12h,
  formatKolkataWindow,
  getClinicDateStr,
  getKolkataTimeHHmm,
  toKolkataDate,
} from '../../utils/timezone';
import {
  calculateDoctorQueueState,
  getEstimatedDurationStats,
} from '../queue/waitingTime.service';

export interface DoctorQueueAvailability {
  doctorId: string;
  doctorName: string;
  consultationTypeId: string | null;
  consultationTypeName: string | null;
  date: string;
  timezone: 'Asia/Kolkata';
  isWorkingDay: boolean;
  isBookable: boolean;
  isProvisionalEstimate: boolean;
  reason: string | null;
  workingHours: {
    startTime: string;
    endTime: string;
    startTimeLabel: string;
    endTimeLabel: string;
  } | null;
  doctorAvailabilityStatus: string;
  breaks: Array<{
    title: string;
    breakType: string;
    startTime: string;
    endTime: string;
  }>;
  dailyBooked: number;
  maxDailyCapacity: number;
  remainingCapacity: number;
  activeQueueCount: number;
  preArrivalCount: number;
  nextTokenNumberPreview: string;
  projectedQueuePosition: number;
  estimatedDurationMinutes: number;
  estimatedWaitMinMinutes: number;
  estimatedWaitMaxMinutes: number;
  estimatedConsultationStart: string | null;
  estimatedConsultationEnd: string | null;
  estimatedWindowLabel: string | null;
}

export function getDayOfWeekFromDateStr(dateStr: string): number {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    throw new BadRequestError('Invalid date format. Expected YYYY-MM-DD');
  }
  const [year, month, day] = parts;
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function timeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.slice(0, 5).split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function intervalsOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number
): boolean {
  return startA < endB && endA > startB;
}

interface ConsultationTypeConfigRow {
  id: string;
  clinic_id: string;
  name: string;
  estimated_duration_minutes: number;
  default_capacity: number;
  fee_amount: string | number;
  is_follow_up_eligible: boolean;
  is_active: boolean;
  custom_duration_minutes: number | null;
  custom_capacity: number | null;
  custom_fee_amount: string | number | null;
  assigned: boolean;
}

export async function resolveDoctorConsultationConfig(
  doctorId: string,
  consultationTypeId: string | undefined,
  dateStr: string,
  executor?: DbExecutor
) {
  const docRes = await query<{
    id: string;
    clinic_id: string;
    full_name: string;
    availability_status: string;
    is_available_for_consultation: boolean;
    default_consultation_duration_minutes: number;
    max_daily_capacity: number;
    consultation_fee: string | number;
    follow_up_fee: string | number;
    is_active: boolean;
  }>(`SELECT * FROM doctors WHERE id = $1 LIMIT 1`, [doctorId], executor);
  const doctor = docRes.rows[0];
  if (!doctor || !doctor.is_active) {
    throw new NotFoundError('Doctor not found or inactive');
  }

  let ct: ConsultationTypeConfigRow | null = null;

  if (consultationTypeId) {
    const ctRes = await query<ConsultationTypeConfigRow>(
      `SELECT ct.id, ct.clinic_id, ct.name, ct.estimated_duration_minutes, ct.default_capacity,
              ct.fee_amount, ct.is_follow_up_eligible, ct.is_active,
              dct.custom_duration_minutes, dct.custom_capacity, dct.custom_fee_amount,
              (dct.id IS NOT NULL AND dct.is_active = TRUE) AS assigned
       FROM consultation_types ct
       LEFT JOIN doctor_consultation_types dct
         ON dct.consultation_type_id = ct.id AND dct.doctor_id = $2
       WHERE ct.id = $1 AND ct.clinic_id = $3
       LIMIT 1`,
      [consultationTypeId, doctorId, doctor.clinic_id],
      executor
    );
    ct = ctRes.rows[0] ?? null;
    if (!ct || !ct.is_active) {
      throw new NotFoundError('Consultation type not found or inactive');
    }
  }

  const dayOfWeek = getDayOfWeekFromDateStr(dateStr);
  const schedRes = await query<{
    id: string;
    start_time: string;
    end_time: string;
    slot_duration_minutes: number;
    slot_capacity: number | null;
    is_active: boolean;
  }>(
    `SELECT id, to_char(start_time, 'HH24:MI') AS start_time,
            to_char(end_time, 'HH24:MI') AS end_time,
            slot_duration_minutes, slot_capacity, is_active
     FROM doctor_schedules
     WHERE doctor_id = $1 AND day_of_week = $2 AND is_active = TRUE
     LIMIT 1`,
    [doctorId, dayOfWeek],
    executor
  );
  const schedule = schedRes.rows[0] ?? null;

  const settingsRes = await query<{
    historical_lookback_days: number;
    default_consultation_duration_minutes: number;
  }>(
    `SELECT historical_lookback_days, default_consultation_duration_minutes
     FROM clinic_settings WHERE clinic_id = $1 LIMIT 1`,
    [doctor.clinic_id],
    executor
  );
  const lookbackDays = settingsRes.rows[0]?.historical_lookback_days ?? 30;
  const clinicDefaultDur = settingsRes.rows[0]?.default_consultation_duration_minutes ?? 15;

  const consultationDurationMinutes =
    ct?.custom_duration_minutes ??
    ct?.estimated_duration_minutes ??
    doctor.default_consultation_duration_minutes ??
    clinicDefaultDur;

  return {
    doctor,
    consultationType: ct,
    schedule,
    dayOfWeek,
    lookbackDays,
    consultationDurationMinutes,
  };
}

export async function getDoctorQueueAvailability(
  params: {
    doctorId: string;
    consultationTypeId?: string;
    date: string;
    referenceNow?: Date;
  },
  executor?: DbExecutor
): Promise<DoctorQueueAvailability> {
  const { doctorId, consultationTypeId, date } = params;
  const now = params.referenceNow ?? new Date();
  const config = await resolveDoctorConsultationConfig(
    doctorId,
    consultationTypeId,
    date,
    executor
  );

  const todayKolkata = getClinicDateStr(now);
  const isPastDate = date < todayKolkata;
  const isToday = date === todayKolkata;
  const isFutureDate = date > todayKolkata;

  if (!config.schedule) {
    return {
      doctorId,
      doctorName: config.doctor.full_name,
      consultationTypeId: config.consultationType?.id ?? null,
      consultationTypeName: config.consultationType?.name ?? null,
      date,
      timezone: 'Asia/Kolkata',
      isWorkingDay: false,
      isBookable: false,
      isProvisionalEstimate: isFutureDate,
      reason: 'Doctor has no active schedule on this day',
      workingHours: null,
      doctorAvailabilityStatus: config.doctor.availability_status,
      breaks: [],
      dailyBooked: 0,
      maxDailyCapacity: config.doctor.max_daily_capacity,
      remainingCapacity: 0,
      activeQueueCount: 0,
      preArrivalCount: 0,
      nextTokenNumberPreview: 'T-001',
      projectedQueuePosition: 1,
      estimatedDurationMinutes: config.consultationDurationMinutes,
      estimatedWaitMinMinutes: 0,
      estimatedWaitMaxMinutes: 0,
      estimatedConsultationStart: null,
      estimatedConsultationEnd: null,
      estimatedWindowLabel: null,
    };
  }

  const startDateMs = toKolkataDate(date, config.schedule.start_time).getTime();
  const endDateMs = toKolkataDate(date, config.schedule.end_time).getTime();
  const workingHours = {
    startTime: config.schedule.start_time,
    endTime: config.schedule.end_time,
    startTimeLabel: formatKolkataTime12h(new Date(startDateMs)),
    endTimeLabel: formatKolkataTime12h(new Date(endDateMs)),
  };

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
    [doctorId, date],
    executor
  );

  const fullDayLeave = leavesRes.rows.find((l) => !l.start_time || !l.end_time);
  if (fullDayLeave) {
    return {
      doctorId,
      doctorName: config.doctor.full_name,
      consultationTypeId: config.consultationType?.id ?? null,
      consultationTypeName: config.consultationType?.name ?? null,
      date,
      timezone: 'Asia/Kolkata',
      isWorkingDay: false,
      isBookable: false,
      isProvisionalEstimate: isFutureDate,
      reason: `Doctor is on ${fullDayLeave.leave_type.toLowerCase()}: ${fullDayLeave.reason || 'Unavailable'}`,
      workingHours,
      doctorAvailabilityStatus: config.doctor.availability_status,
      breaks: [],
      dailyBooked: 0,
      maxDailyCapacity: config.doctor.max_daily_capacity,
      remainingCapacity: 0,
      activeQueueCount: 0,
      preArrivalCount: 0,
      nextTokenNumberPreview: 'T-001',
      projectedQueuePosition: 1,
      estimatedDurationMinutes: config.consultationDurationMinutes,
      estimatedWaitMinMinutes: 0,
      estimatedWaitMaxMinutes: 0,
      estimatedConsultationStart: null,
      estimatedConsultationEnd: null,
      estimatedWindowLabel: null,
    };
  }

  const activeCountRes = await query<{ count: string }>(
    `SELECT COUNT(*)::TEXT AS count
     FROM appointments
     WHERE doctor_id = $1
       AND appointment_date = $2
       AND status NOT IN ('CANCELLED', 'RESCHEDULED')`,
    [doctorId, date],
    executor
  );
  const dailyBooked = Number(activeCountRes.rows[0]?.count ?? 0);
  const remainingCapacity = Math.max(0, config.doctor.max_daily_capacity - dailyBooked);

  const counterRes = await query<{ last_sequence: number }>(
    `SELECT last_sequence FROM doctor_daily_token_counters
     WHERE doctor_id = $1 AND token_date = $2 LIMIT 1`,
    [doctorId, date],
    executor
  );
  const nextSeq = (counterRes.rows[0]?.last_sequence ?? 0) + 1;
  const nextTokenNumberPreview = `T-${String(nextSeq).padStart(3, '0')}`;

  const queueState = await calculateDoctorQueueState(
    doctorId,
    date,
    { referenceNow: now },
    executor
  );

  const stats = config.consultationType
    ? await getEstimatedDurationStats(
        doctorId,
        config.consultationType.id,
        config.doctor.clinic_id,
        config.consultationDurationMinutes,
        config.lookbackDays,
        executor
      )
    : {
        averageMinutes: config.consultationDurationMinutes,
        stdDevMinutes: 3,
        sampleCount: 0,
        source: 'CONFIGURED_DEFAULT' as const,
      };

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
    [doctorId, date, config.dayOfWeek],
    executor
  );

  let nextStartMs = queueState
    ? new Date(queueState.estimatedNextCursorAt).getTime()
    : startDateMs;
  const durMs = stats.averageMinutes * 60000;
  for (const b of breaksRes.rows) {
    const bStart = toKolkataDate(date, b.start_time).getTime();
    const bEnd = toKolkataDate(date, b.end_time).getTime();
    if (nextStartMs < bEnd && nextStartMs + durMs > bStart) {
      nextStartMs = bEnd;
    }
  }

  const nowMinutesKolkata = timeToMinutes(getKolkataTimeHHmm(now));
  const schedEndMinutes = timeToMinutes(config.schedule.end_time);

  let reason: string | null = null;
  let isBookable = true;

  if (!config.doctor.is_active || config.doctor.availability_status === 'OFFLINE') {
    isBookable = false;
    reason = 'Doctor is currently offline / unavailable for booking';
  } else if (isPastDate) {
    isBookable = false;
    reason = 'Cannot book appointments on past dates';
  } else if (isToday && nowMinutesKolkata >= schedEndMinutes) {
    isBookable = false;
    reason = 'Doctor working hours have ended for today';
  } else if (remainingCapacity <= 0) {
    isBookable = false;
    reason = 'Maximum daily token limit reached for this doctor';
  }

  const originMs = isFutureDate ? startDateMs : Math.max(now.getTime(), startDateMs);
  const waitMin = Math.max(0, Math.round((nextStartMs - originMs) / 60000));
  const waitMax = Math.max(waitMin + 4, waitMin + Math.max(5, Math.round(stats.stdDevMinutes)));
  const estStart = new Date(nextStartMs);
  const estEnd = isFutureDate
    ? new Date(nextStartMs + durMs)
    : new Date(nextStartMs + Math.max(5, Math.round(stats.stdDevMinutes)) * 60000);

  return {
    doctorId,
    doctorName: config.doctor.full_name,
    consultationTypeId: config.consultationType?.id ?? null,
    consultationTypeName: config.consultationType?.name ?? null,
    date,
    timezone: 'Asia/Kolkata',
    isWorkingDay: true,
    isBookable,
    isProvisionalEstimate: isFutureDate,
    reason,
    workingHours,
    doctorAvailabilityStatus: config.doctor.availability_status,
    breaks: breaksRes.rows.map((b) => ({
      title: b.title,
      breakType: b.break_type,
      startTime: b.start_time,
      endTime: b.end_time,
    })),
    dailyBooked,
    maxDailyCapacity: config.doctor.max_daily_capacity,
    remainingCapacity,
    activeQueueCount:
      (queueState?.queue.length ?? 0) + (queueState?.currentConsultation ? 1 : 0),
    preArrivalCount: queueState?.preArrival.length ?? 0,
    nextTokenNumberPreview,
    projectedQueuePosition:
      (queueState?.queue.length ?? 0) + (queueState?.preArrival.length ?? 0) + 1,
    estimatedDurationMinutes: stats.averageMinutes,
    estimatedWaitMinMinutes: waitMin,
    estimatedWaitMaxMinutes: waitMax,
    estimatedConsultationStart: estStart.toISOString(),
    estimatedConsultationEnd: estEnd.toISOString(),
    estimatedWindowLabel: formatKolkataWindow(estStart, estEnd),
  };
}
