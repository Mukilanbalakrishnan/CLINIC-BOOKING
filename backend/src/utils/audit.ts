import { DbExecutor, query } from '../config/database';

export interface AuditLogInput {
  clinicId?: string | null;
  actorUserId?: string | null;
  actorRole?: string | null;
  module?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

const MODULE_BY_ENTITY: Record<string, string> = {
  appointment: 'appointments',
  token: 'appointments',
  patient: 'patients',
  doctor: 'doctors',
  doctor_schedule: 'schedules',
  consultation_type: 'treatments',
  user: 'staff',
  payment_transaction: 'payments',
  payment_refund: 'payments',
  receipt: 'payments',
  role_permission: 'roles',
  user_permission: 'roles',
  clinic: 'settings',
  clinic_settings: 'settings',
  report_export: 'exports',
};

export async function recordAuditLog(
  input: AuditLogInput,
  executor?: DbExecutor
): Promise<void> {
  const moduleName = input.module ?? MODULE_BY_ENTITY[input.entityType] ?? 'system';
  await query(
    `INSERT INTO audit_logs (
       clinic_id, actor_user_id, actor_role, module, action, entity_type, entity_id,
       details, old_values, new_values, ip_address
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11)`,
    [
      input.clinicId ?? null,
      input.actorUserId ?? null,
      input.actorRole ?? null,
      moduleName,
      input.action,
      input.entityType,
      input.entityId ?? null,
      JSON.stringify(input.details ?? {}),
      input.oldValues ? JSON.stringify(input.oldValues) : null,
      input.newValues ? JSON.stringify(input.newValues) : null,
      input.ipAddress ?? null,
    ],
    executor
  );
}
