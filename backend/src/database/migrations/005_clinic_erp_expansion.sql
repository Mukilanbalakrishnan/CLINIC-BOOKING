-- Migration 005: Complete Clinic Administration, Staff/RBAC, Payments, Refunds, Receipts & Reporting

-- 1. Extend Doctors
ALTER TABLE doctors
    ADD COLUMN IF NOT EXISTS doctor_code VARCHAR(30),
    ADD COLUMN IF NOT EXISTS medical_registration_number VARCHAR(80),
    ADD COLUMN IF NOT EXISTS consultation_fee NUMERIC(10, 2) NOT NULL DEFAULT 800 CHECK (consultation_fee >= 0),
    ADD COLUMN IF NOT EXISTS follow_up_fee NUMERIC(10, 2) NOT NULL DEFAULT 500 CHECK (follow_up_fee >= 0);

WITH numbered_docs AS (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY clinic_id ORDER BY created_at, id) AS rn
    FROM doctors
    WHERE doctor_code IS NULL
)
UPDATE doctors d
SET doctor_code = 'DOC-' || LPAD(nd.rn::TEXT, 3, '0')
FROM numbered_docs nd
WHERE d.id = nd.id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_doctors_clinic_code
    ON doctors (clinic_id, doctor_code)
    WHERE doctor_code IS NOT NULL;

-- 2. Extend Consultation Types & Per-Doctor Fee Overrides
ALTER TABLE consultation_types
    ADD COLUMN IF NOT EXISTS treatment_code VARCHAR(30),
    ADD COLUMN IF NOT EXISTS category VARCHAR(80) NOT NULL DEFAULT 'CONSULTATION',
    ADD COLUMN IF NOT EXISTS is_follow_up_eligible BOOLEAN NOT NULL DEFAULT TRUE;

WITH numbered_cts AS (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY clinic_id ORDER BY created_at, id) AS rn
    FROM consultation_types
    WHERE treatment_code IS NULL
)
UPDATE consultation_types ct
SET treatment_code = 'TRT-' || LPAD(nct.rn::TEXT, 3, '0')
FROM numbered_cts nct
WHERE ct.id = nct.id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_ct_clinic_code
    ON consultation_types (clinic_id, treatment_code)
    WHERE treatment_code IS NOT NULL;

ALTER TABLE doctor_consultation_types
    ADD COLUMN IF NOT EXISTS custom_fee_amount NUMERIC(10, 2)
    CHECK (custom_fee_amount IS NULL OR custom_fee_amount >= 0);

-- 3. Extend Users & Add Staff Profiles
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS username VARCHAR(80);

UPDATE users
SET username = LOWER(SPLIT_PART(email, '@', 1)) || '_' || SUBSTR(id::TEXT, 1, 4)
WHERE username IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_unique
    ON users (LOWER(username))
    WHERE username IS NOT NULL;

CREATE TABLE IF NOT EXISTS staff_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    clinic_id UUID REFERENCES clinics(id) ON DELETE SET NULL,
    employee_code VARCHAR(30) NOT NULL UNIQUE,
    department VARCHAR(80) NOT NULL DEFAULT 'Clinic Operations',
    designation VARCHAR(100) NOT NULL DEFAULT 'Staff Member',
    joined_date DATE NOT NULL DEFAULT CURRENT_DATE,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

WITH staff_users AS (
    SELECT u.id, u.clinic_id, r.name AS role_name,
           ROW_NUMBER() OVER (ORDER BY u.created_at, u.id) AS rn
    FROM users u
    JOIN roles r ON r.id = u.role_id
    LEFT JOIN staff_profiles sp ON sp.user_id = u.id
    WHERE r.name IN ('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')
      AND sp.id IS NULL
)
INSERT INTO staff_profiles (user_id, clinic_id, employee_code, department, designation)
SELECT su.id,
       su.clinic_id,
       'EMP-' || LPAD(su.rn::TEXT, 4, '0'),
       CASE su.role_name
           WHEN 'DOCTOR' THEN 'Dermatology & Clinical'
           WHEN 'RECEPTIONIST' THEN 'Front Desk & Queue'
           ELSE 'Administration'
       END,
       CASE su.role_name
           WHEN 'SUPER_ADMIN' THEN 'Super Administrator'
           WHEN 'CLINIC_ADMIN' THEN 'Clinic Administrator'
           WHEN 'RECEPTIONIST' THEN 'Front-Desk Receptionist'
           ELSE 'Consultant Dermatologist'
       END
FROM staff_users su
ON CONFLICT (user_id) DO NOTHING;

-- 4. Extend Patients (CRM code & address)
ALTER TABLE patients
    ADD COLUMN IF NOT EXISTS patient_code VARCHAR(30),
    ADD COLUMN IF NOT EXISTS address TEXT;

WITH numbered_pats AS (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY clinic_id ORDER BY created_at, id) AS rn
    FROM patients
    WHERE patient_code IS NULL
)
UPDATE patients p
SET patient_code = 'PAT-' || LPAD(np.rn::TEXT, 4, '0')
FROM numbered_pats np
WHERE p.id = np.id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_clinic_code
    ON patients (clinic_id, patient_code)
    WHERE patient_code IS NOT NULL;

-- 5. Fee Snapshot on Appointments
ALTER TABLE appointments
    ADD COLUMN IF NOT EXISTS fee_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0);

UPDATE appointments a
SET fee_amount = COALESCE(
  (SELECT COALESCE(dct.custom_fee_amount, ct.fee_amount, d.consultation_fee, 0)
   FROM consultation_types ct
   JOIN doctors d ON d.id = a.doctor_id
   LEFT JOIN doctor_consultation_types dct
     ON dct.doctor_id = a.doctor_id AND dct.consultation_type_id = a.consultation_type_id
   WHERE ct.id = a.consultation_type_id
   LIMIT 1),
  0
)
WHERE a.fee_amount = 0;

-- 6. Granular Role Permissions & Per-User Overrides
CREATE TABLE IF NOT EXISTS role_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    module VARCHAR(60) NOT NULL,
    action VARCHAR(40) NOT NULL CHECK (
        action IN ('view', 'create', 'edit', 'delete', 'export', 'approve', 'manage_payments')
    ),
    allowed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (role_id, module, action)
);

CREATE TABLE IF NOT EXISTS user_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    module VARCHAR(60) NOT NULL,
    action VARCHAR(40) NOT NULL CHECK (
        action IN ('view', 'create', 'edit', 'delete', 'export', 'approve', 'manage_payments')
    ),
    allowed BOOLEAN NOT NULL,
    updated_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, module, action)
);

WITH modules AS (
    SELECT unnest(ARRAY[
        'dashboard', 'doctors', 'staff', 'receptionists', 'patients',
        'treatments', 'schedules', 'appointments', 'payments', 'revenue',
        'analytics', 'exports', 'notifications', 'settings', 'roles', 'audit_logs'
    ]) AS module
),
actions AS (
    SELECT unnest(ARRAY[
        'view', 'create', 'edit', 'delete', 'export', 'approve', 'manage_payments'
    ]) AS action
)
INSERT INTO role_permissions (role_id, module, action, allowed)
SELECT r.id,
       m.module,
       a.action,
       CASE
           WHEN r.name IN ('SUPER_ADMIN', 'CLINIC_ADMIN') THEN TRUE
           WHEN r.name = 'RECEPTIONIST' THEN (
               (m.module = 'dashboard' AND a.action = 'view') OR
               (m.module IN ('patients', 'appointments') AND a.action IN ('view', 'create', 'edit')) OR
               (m.module = 'payments' AND a.action IN ('view', 'create', 'edit', 'manage_payments')) OR
               (m.module IN ('doctors', 'treatments', 'schedules', 'notifications') AND a.action = 'view')
           )
           WHEN r.name = 'DOCTOR' THEN (
               (m.module IN ('dashboard', 'appointments', 'patients', 'schedules', 'treatments', 'notifications') AND a.action = 'view') OR
               (m.module = 'appointments' AND a.action = 'edit')
           )
           WHEN r.name = 'PATIENT' THEN (
               (m.module = 'appointments' AND a.action IN ('view', 'create'))
           )
           ELSE FALSE
       END AS allowed
FROM roles r
CROSS JOIN modules m
CROSS JOIN actions a
ON CONFLICT (role_id, module, action) DO NOTHING;

-- 7. Financial Payments, Refunds & Receipts
CREATE TABLE IF NOT EXISTS payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    appointment_id UUID NOT NULL REFERENCES appointments(id) ON DELETE RESTRICT,
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
    consultation_type_id UUID NOT NULL REFERENCES consultation_types(id) ON DELETE RESTRICT,
    consultation_fee NUMERIC(10, 2) NOT NULL CHECK (consultation_fee >= 0),
    discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    tax_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
    final_amount NUMERIC(10, 2) NOT NULL CHECK (final_amount >= 0),
    amount_paid NUMERIC(10, 2) NOT NULL CHECK (amount_paid > 0),
    balance_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (balance_amount >= 0),
    payment_method VARCHAR(30) NOT NULL CHECK (
        payment_method IN ('CASH', 'UPI', 'CARD', 'ONLINE_GATEWAY', 'OTHER')
    ),
    payment_status VARCHAR(30) NOT NULL CHECK (
        payment_status IN ('PENDING', 'PARTIALLY_PAID', 'PAID', 'REFUNDED', 'PARTIALLY_REFUNDED')
    ),
    transaction_reference VARCHAR(120),
    idempotency_key VARCHAR(120) UNIQUE,
    payment_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    recorded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_tx_ref_unique
    ON payment_transactions (clinic_id, transaction_reference)
    WHERE transaction_reference IS NOT NULL AND transaction_reference <> '';

CREATE INDEX IF NOT EXISTS idx_payment_tx_clinic_date
    ON payment_transactions (clinic_id, payment_date DESC);

CREATE INDEX IF NOT EXISTS idx_payment_tx_appointment
    ON payment_transactions (appointment_id, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_refunds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    payment_transaction_id UUID NOT NULL REFERENCES payment_transactions(id) ON DELETE RESTRICT,
    appointment_id UUID NOT NULL REFERENCES appointments(id) ON DELETE RESTRICT,
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    refund_amount NUMERIC(10, 2) NOT NULL CHECK (refund_amount > 0),
    refund_method VARCHAR(30) NOT NULL CHECK (
        refund_method IN ('CASH', 'UPI', 'CARD', 'ONLINE_GATEWAY', 'OTHER')
    ),
    refund_reference VARCHAR(120),
    reason TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'CANCELLED')),
    refunded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    refunded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_refunds_clinic_date
    ON payment_refunds (clinic_id, refunded_at DESC);

CREATE TABLE IF NOT EXISTS receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    receipt_number VARCHAR(50) NOT NULL UNIQUE,
    payment_transaction_id UUID NOT NULL UNIQUE REFERENCES payment_transactions(id) ON DELETE CASCADE,
    appointment_id UUID NOT NULL REFERENCES appointments(id) ON DELETE RESTRICT,
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    issued_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- 8. Audit Log Extensions & Report Export Logs
ALTER TABLE audit_logs
    ADD COLUMN IF NOT EXISTS module VARCHAR(60),
    ADD COLUMN IF NOT EXISTS old_values JSONB,
    ADD COLUMN IF NOT EXISTS new_values JSONB;

UPDATE audit_logs
SET module = CASE entity_type
    WHEN 'appointment' THEN 'appointments'
    WHEN 'token' THEN 'appointments'
    WHEN 'patient' THEN 'patients'
    WHEN 'doctor' THEN 'doctors'
    WHEN 'user' THEN 'staff'
    WHEN 'clinic' THEN 'settings'
    WHEN 'clinic_settings' THEN 'settings'
    ELSE 'system'
END
WHERE module IS NULL;

CREATE INDEX IF NOT EXISTS idx_audit_logs_module_created
    ON audit_logs (module, created_at DESC);

CREATE TABLE IF NOT EXISTS report_export_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID REFERENCES clinics(id) ON DELETE SET NULL,
    exported_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    exported_by_role VARCHAR(40),
    report_type VARCHAR(60) NOT NULL,
    filters JSONB NOT NULL DEFAULT '{}'::jsonb,
    row_count INT NOT NULL DEFAULT 0,
    file_name VARCHAR(200) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
