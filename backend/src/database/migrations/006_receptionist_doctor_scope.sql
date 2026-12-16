-- Restrict RECEPTIONIST default role permissions to Patient CRM, Appointments/Tokens,
-- Payments, and Read-Only Schedules (removing Admin Dashboard, Doctor Profile/CRM, Treatments, Notifications)
UPDATE role_permissions rp
SET allowed = CASE
    WHEN (rp.module IN ('patients', 'appointments') AND rp.action IN ('view', 'create', 'edit')) THEN TRUE
    WHEN (rp.module = 'payments' AND rp.action IN ('view', 'create', 'edit', 'manage_payments')) THEN TRUE
    WHEN (rp.module = 'schedules' AND rp.action = 'view') THEN TRUE
    ELSE FALSE
END,
updated_at = NOW()
FROM roles r
WHERE r.id = rp.role_id
  AND r.name = 'RECEPTIONIST';
