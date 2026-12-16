export type RoleName =
  | 'SUPER_ADMIN'
  | 'CLINIC_ADMIN'
  | 'RECEPTIONIST'
  | 'DOCTOR'
  | 'PATIENT';

export type BookingSource = 'ONLINE' | 'RECEPTION';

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

export type EmergencyPriorityMode = 'IMMEDIATE_NEXT' | 'TOP_OF_QUEUE' | 'PRIORITY_WEIGHTED';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: RoleName;
  clinicId: string | null;
  patientId?: string | null;
  doctorId?: string | null;
  permissions?: Record<string, Record<string, boolean>>;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
