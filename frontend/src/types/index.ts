export type RoleName =
  | 'SUPER_ADMIN'
  | 'CLINIC_ADMIN'
  | 'RECEPTIONIST'
  | 'DOCTOR'
  | 'PATIENT';

export type AppointmentStatus =
  | 'BOOKED'
  | 'CONFIRMED'
  | 'ARRIVED'
  | 'WAITING'
  | 'CALLED'
  | 'IN_CONSULTATION'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW'
  | 'RESCHEDULED';

export type DoctorAvailabilityStatus = 'AVAILABLE' | 'PAUSED' | 'ON_BREAK' | 'OFFLINE';

export type PermissionsMap = Record<string, Record<string, boolean>>;

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: RoleName;
  clinicId: string | null;
  patientId?: string | null;
  doctorId?: string | null;
  permissions?: PermissionsMap;
}

export interface Clinic {
  id: string;
  name: string;
  code: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  timezone: string;
  is_active: boolean;
}

export interface ConsultationTypeSummary {
  id: string;
  name: string;
  description: string;
  estimatedDurationMinutes: number;
  defaultCapacity: number;
  feeAmount: string | number;
  colorCode: string;
}

export interface DoctorScheduleSummary {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotDurationMinutes: number;
  slotCapacity: number | null;
  isActive: boolean;
}

export interface Doctor {
  id: string;
  clinic_id: string;
  user_id: string | null;
  doctor_code?: string;
  full_name: string;
  specialization: string;
  qualification: string;
  medical_registration_number?: string | null;
  contact_phone: string;
  email: string;
  profile_image_url: string | null;
  bio: string | null;
  consultation_fee?: number | string;
  follow_up_fee?: number | string;
  default_consultation_duration_minutes: number;
  max_daily_capacity: number;
  is_active: boolean;
  is_available_for_consultation: boolean;
  availability_status: DoctorAvailabilityStatus;
  status_reason: string | null;
  consultation_types: ConsultationTypeSummary[];
  schedules: DoctorScheduleSummary[];
}

export interface ConsultationType {
  id: string;
  clinic_id: string;
  name: string;
  description: string;
  estimated_duration_minutes: number;
  default_capacity: number;
  fee_amount: string | number;
  color_code: string;
  is_active: boolean;
  applicable_doctors: Array<{
    doctorId: string;
    doctorName: string;
    specialization: string;
    customDurationMinutes: number | null;
    customCapacity: number | null;
  }>;
}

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
  doctorAvailabilityStatus: DoctorAvailabilityStatus;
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

export interface Patient {
  id: string;
  clinic_id: string;
  user_id: string | null;
  full_name: string;
  phone: string;
  email: string | null;
  date_of_birth: string | null;
  gender: string | null;
  skin_type: string | null;
  allergies: string | null;
  medical_notes: string | null;
  emergency_contact: string | null;
  created_at: string;
}

export interface Appointment {
  id: string;
  clinic_id: string;
  patient_id: string;
  doctor_id: string;
  consultation_type_id: string;
  appointment_date: string;
  booked_at?: string;
  queue_sequence?: number | null;
  scheduled_start_time: string | null;
  scheduled_end_time: string | null;
  scheduled_at?: string | null;
  booking_source: 'ONLINE' | 'RECEPTION';
  status: AppointmentStatus;
  notes: string | null;
  fee_amount?: string | number;
  amount_paid_total?: string | number;
  refunded_total?: string | number;
  is_emergency: boolean;
  emergency_level: number;
  emergency_reason: string | null;
  patient_name: string;
  patient_phone: string;
  patient_code?: string | null;
  doctor_name: string;
  doctor_specialization: string;
  doctor_qualification?: string | null;
  doctor_profile_image_url?: string | null;
  doctor_reg_no?: string | null;
  consultation_type_name: string;
  estimated_duration_minutes: number;
  token_id: string;
  token_number: string;
  token_sequence: number;
  queue_position: number;
  token_status: AppointmentStatus;
  checked_in_at: string | null;
  estimated_consultation_at?: string | null;
  consultation_started_at?: string | null;
  consultation_completed_at?: string | null;
  actual_duration_minutes: string | number | null;
  clinical_notes: string | null;
  prescription?: {
    diagnosis?: string;
    complaints?: string;
    vitalsOrSkinExam?: string;
    medications?: Array<{
      medicineName: string;
      dosage: string;
      frequency: string;
      duration: string;
      instructions: string;
    }>;
    careInstructions?: string;
    followUpAfter?: string;
  } | null;
  session_started_at?: string | null;
  session_completed_at?: string | null;
}

export interface QueueEntry {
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
  bookingSource: 'ONLINE' | 'RECEPTION';
  status: AppointmentStatus;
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

export interface DoctorQueueState {
  clinicId: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialization: string;
  date: string;
  timezone?: string;
  clinicTimeLabel?: string;
  workingHours?: {
    startTime: string;
    endTime: string;
    startTimeLabel: string;
    endTimeLabel: string;
  };
  isProvisionalEstimate?: boolean;
  doctorAvailabilityStatus: DoctorAvailabilityStatus;
  isAvailableForConsultation: boolean;
  statusReason: string | null;
  breaks: Array<{
    title: string;
    breakType: string;
    startTime: string;
    endTime: string;
  }>;
  currentConsultation: QueueEntry | null;
  queue: QueueEntry[];
  preArrival: QueueEntry[];
  stats: {
    waitingCount: number;
    arrivedCount: number;
    calledCount: number;
    inConsultationCount: number;
    preArrivalCount: number;
    completedCount: number;
    cancelledCount: number;
    noShowCount: number;
  };
  updatedAt: string;
}
