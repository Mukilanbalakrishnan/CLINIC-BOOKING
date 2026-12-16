-- Dynamic Clinic Appointment & Smart Queue Management System
-- PostgreSQL Schema (Native SQL, No ORM)

CREATE TABLE IF NOT EXISTS clinics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    code VARCHAR(30) NOT NULL UNIQUE,
    address TEXT NOT NULL,
    city VARCHAR(80) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    email VARCHAR(150) NOT NULL,
    timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(40) NOT NULL UNIQUE CHECK (
        name IN ('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PATIENT')
    ),
    description TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID REFERENCES clinics(id) ON DELETE SET NULL,
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    phone VARCHAR(30),
    username VARCHAR(80) UNIQUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    replaced_by_token_id UUID REFERENCES refresh_tokens(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS patients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
    patient_code VARCHAR(30),
    full_name VARCHAR(150) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    email VARCHAR(150),
    address TEXT,
    date_of_birth DATE,
    gender VARCHAR(20) CHECK (gender IN ('FEMALE', 'MALE', 'OTHER', 'PREFER_NOT_TO_SAY')),
    skin_type VARCHAR(80),
    allergies TEXT,
    medical_notes TEXT,
    emergency_contact VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (clinic_id, phone)
);

CREATE TABLE IF NOT EXISTS doctors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
    doctor_code VARCHAR(30),
    full_name VARCHAR(150) NOT NULL,
    specialization VARCHAR(150) NOT NULL,
    qualification VARCHAR(200) NOT NULL,
    medical_registration_number VARCHAR(80),
    contact_phone VARCHAR(30) NOT NULL,
    email VARCHAR(150) NOT NULL,
    profile_image_url TEXT,
    bio TEXT,
    consultation_fee NUMERIC(10, 2) NOT NULL DEFAULT 800 CHECK (consultation_fee >= 0),
    follow_up_fee NUMERIC(10, 2) NOT NULL DEFAULT 500 CHECK (follow_up_fee >= 0),
    default_consultation_duration_minutes INT NOT NULL DEFAULT 15 CHECK (default_consultation_duration_minutes BETWEEN 5 AND 240),
    max_daily_capacity INT NOT NULL DEFAULT 40 CHECK (max_daily_capacity BETWEEN 1 AND 300),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_available_for_consultation BOOLEAN NOT NULL DEFAULT TRUE,
    availability_status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE' CHECK (
        availability_status IN ('AVAILABLE', 'PAUSED', 'ON_BREAK', 'OFFLINE')
    ),
    status_reason TEXT,
    paused_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (clinic_id, email)
);

CREATE TABLE IF NOT EXISTS consultation_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    treatment_code VARCHAR(30),
    name VARCHAR(150) NOT NULL,
    category VARCHAR(80) NOT NULL DEFAULT 'CONSULTATION',
    description TEXT NOT NULL DEFAULT '',
    estimated_duration_minutes INT NOT NULL CHECK (estimated_duration_minutes BETWEEN 5 AND 240),
    default_capacity INT NOT NULL DEFAULT 1 CHECK (default_capacity BETWEEN 1 AND 50),
    fee_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
    is_follow_up_eligible BOOLEAN NOT NULL DEFAULT TRUE,
    color_code VARCHAR(20) NOT NULL DEFAULT '#0F766E',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (clinic_id, name)
);

CREATE TABLE IF NOT EXISTS doctor_consultation_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    consultation_type_id UUID NOT NULL REFERENCES consultation_types(id) ON DELETE CASCADE,
    custom_duration_minutes INT CHECK (custom_duration_minutes BETWEEN 5 AND 240),
    custom_capacity INT CHECK (custom_capacity BETWEEN 1 AND 50),
    custom_fee_amount NUMERIC(10, 2) CHECK (custom_fee_amount IS NULL OR custom_fee_amount >= 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (doctor_id, consultation_type_id)
);

CREATE TABLE IF NOT EXISTS doctor_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    slot_duration_minutes INT NOT NULL DEFAULT 15 CHECK (slot_duration_minutes BETWEEN 5 AND 240),
    slot_capacity INT CHECK (slot_capacity BETWEEN 1 AND 50),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (end_time > start_time),
    UNIQUE (doctor_id, day_of_week)
);

CREATE TABLE IF NOT EXISTS doctor_breaks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    title VARCHAR(120) NOT NULL,
    break_type VARCHAR(40) NOT NULL DEFAULT 'LUNCH' CHECK (
        break_type IN ('LUNCH', 'BREAK', 'TEMPORARY_UNAVAILABILITY')
    ),
    day_of_week SMALLINT CHECK (day_of_week BETWEEN 0 AND 6),
    break_date DATE,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (end_time > start_time),
    CHECK (day_of_week IS NOT NULL OR break_date IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS doctor_leaves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    leave_date DATE NOT NULL,
    start_time TIME,
    end_time TIME,
    leave_type VARCHAR(30) NOT NULL DEFAULT 'LEAVE' CHECK (
        leave_type IN ('HOLIDAY', 'LEAVE', 'CONFERENCE', 'EMERGENCY')
    ),
    reason TEXT NOT NULL DEFAULT '',
    is_approved BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
        (start_time IS NULL AND end_time IS NULL) OR
        (start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)
    )
);

CREATE TABLE IF NOT EXISTS appointment_slots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    slot_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    capacity INT NOT NULL DEFAULT 1 CHECK (capacity >= 1),
    booked_count INT NOT NULL DEFAULT 0 CHECK (booked_count >= 0 AND booked_count <= capacity),
    is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (end_time > start_time),
    UNIQUE (doctor_id, slot_date, start_time, end_time)
);

CREATE TABLE IF NOT EXISTS appointments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
    consultation_type_id UUID NOT NULL REFERENCES consultation_types(id) ON DELETE RESTRICT,
    slot_id UUID REFERENCES appointment_slots(id) ON DELETE RESTRICT,
    appointment_date DATE NOT NULL,
    scheduled_start_time TIME,
    scheduled_end_time TIME,
    scheduled_at TIMESTAMPTZ,
    booked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    queue_sequence INT,
    fee_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
    booking_source VARCHAR(20) NOT NULL CHECK (booking_source IN ('ONLINE', 'RECEPTION')),
    status VARCHAR(30) NOT NULL DEFAULT 'CONFIRMED' CHECK (
        status IN (
            'BOOKED', 'CONFIRMED', 'ARRIVED', 'WAITING', 'CALLED',
            'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'RESCHEDULED'
        )
    ),
    notes TEXT,
    is_emergency BOOLEAN NOT NULL DEFAULT FALSE,
    emergency_level SMALLINT NOT NULL DEFAULT 0 CHECK (emergency_level BETWEEN 0 AND 3),
    emergency_reason TEXT,
    priority_added_by UUID REFERENCES users(id) ON DELETE SET NULL,
    rescheduled_from_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
    cancelled_at TIMESTAMPTZ,
    cancelled_by UUID REFERENCES users(id) ON DELETE SET NULL,
    cancellation_reason TEXT,
    created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS daily_token_counters (
    clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    token_date DATE NOT NULL,
    last_sequence INT NOT NULL DEFAULT 0 CHECK (last_sequence >= 0),
    PRIMARY KEY (clinic_id, token_date)
);

CREATE TABLE IF NOT EXISTS doctor_daily_token_counters (
    doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    token_date DATE NOT NULL,
    last_sequence INT NOT NULL DEFAULT 0 CHECK (last_sequence >= 0),
    PRIMARY KEY (doctor_id, token_date)
);

CREATE TABLE IF NOT EXISTS tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    appointment_id UUID NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
    appointment_date DATE NOT NULL,
    token_sequence INT NOT NULL CHECK (token_sequence >= 1),
    token_number VARCHAR(20) NOT NULL,
    booking_source VARCHAR(20) NOT NULL CHECK (booking_source IN ('ONLINE', 'RECEPTION')),
    queue_position INT NOT NULL DEFAULT 0,
    priority_score INT NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'CONFIRMED' CHECK (
        status IN (
            'BOOKED', 'CONFIRMED', 'ARRIVED', 'WAITING', 'CALLED',
            'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'RESCHEDULED'
        )
    ),
    checked_in_at TIMESTAMPTZ,
    estimated_consultation_at TIMESTAMPTZ,
    called_at TIMESTAMPTZ,
    consultation_started_at TIMESTAMPTZ,
    consultation_completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT tokens_doctor_date_number_unique UNIQUE (doctor_id, appointment_date, token_number),
    CONSTRAINT tokens_doctor_date_sequence_unique UNIQUE (doctor_id, appointment_date, token_sequence)
);

CREATE TABLE IF NOT EXISTS consultation_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    appointment_id UUID NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
    token_id UUID NOT NULL UNIQUE REFERENCES tokens(id) ON DELETE CASCADE,
    doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    consultation_type_id UUID NOT NULL REFERENCES consultation_types(id) ON DELETE RESTRICT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    actual_duration_minutes NUMERIC(6, 2) CHECK (actual_duration_minutes IS NULL OR actual_duration_minutes >= 0),
    clinical_notes TEXT,
    prescription JSONB,
    recorded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS queue_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_id UUID NOT NULL REFERENCES tokens(id) ON DELETE CASCADE,
    appointment_id UUID NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
    previous_status VARCHAR(30),
    new_status VARCHAR(30) NOT NULL,
    changed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    patient_id UUID REFERENCES patients(id) ON DELETE SET NULL,
    appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
    notification_type VARCHAR(50) NOT NULL CHECK (
        notification_type IN (
            'APPOINTMENT_CONFIRMATION',
            'APPOINTMENT_CANCELLATION',
            'APPOINTMENT_RESCHEDULED',
            'QUEUE_APPROACHING',
            'CONSULTATION_DELAY',
            'APPOINTMENT_REMINDER',
            'DOCTOR_UNAVAILABLE'
        )
    ),
    channel VARCHAR(20) NOT NULL CHECK (channel IN ('WHATSAPP', 'SMS', 'IN_APP')),
    recipient VARCHAR(150) NOT NULL,
    subject VARCHAR(200),
    message TEXT NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING' CHECK (
        status IN ('PENDING', 'SENT', 'FAILED', 'SKIPPED_UNCONFIGURED')
    ),
    attempts INT NOT NULL DEFAULT 0,
    provider_name VARCHAR(50),
    provider_message_id VARCHAR(150),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS clinic_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL UNIQUE REFERENCES clinics(id) ON DELETE CASCADE,
    historical_lookback_days INT NOT NULL DEFAULT 30 CHECK (historical_lookback_days BETWEEN 1 AND 365),
    check_in_early_window_minutes INT NOT NULL DEFAULT 60 CHECK (check_in_early_window_minutes BETWEEN 0 AND 720),
    late_arrival_grace_minutes INT NOT NULL DEFAULT 15 CHECK (late_arrival_grace_minutes BETWEEN 0 AND 180),
    allow_online_cancel_hours_before INT NOT NULL DEFAULT 2 CHECK (allow_online_cancel_hours_before BETWEEN 0 AND 168),
    emergency_priority_mode VARCHAR(30) NOT NULL DEFAULT 'IMMEDIATE_NEXT' CHECK (
        emergency_priority_mode IN ('IMMEDIATE_NEXT', 'TOP_OF_QUEUE', 'PRIORITY_WEIGHTED')
    ),
    default_slot_capacity INT NOT NULL DEFAULT 1 CHECK (default_slot_capacity BETWEEN 1 AND 50),
    default_consultation_duration_minutes INT NOT NULL DEFAULT 15 CHECK (default_consultation_duration_minutes BETWEEN 5 AND 240),
    notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    whatsapp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    sms_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID REFERENCES clinics(id) ON DELETE SET NULL,
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_role VARCHAR(40),
    module VARCHAR(60),
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(60) NOT NULL,
    entity_id UUID,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    old_values JSONB,
    new_values JSONB,
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Critical concurrency constraints
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_consultation_per_doctor
    ON consultation_sessions (doctor_id)
    WHERE completed_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_in_consultation_token_per_doctor
    ON tokens (doctor_id, appointment_date)
    WHERE status = 'IN_CONSULTATION';

-- Performance & lookup indexes
CREATE INDEX IF NOT EXISTS idx_users_clinic_role ON users (clinic_id, role_id);
CREATE INDEX IF NOT EXISTS idx_patients_clinic_name ON patients (clinic_id, full_name);
CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients (phone);
CREATE INDEX IF NOT EXISTS idx_doctors_clinic_active ON doctors (clinic_id, is_active);
CREATE INDEX IF NOT EXISTS idx_doctor_schedules_doc_day ON doctor_schedules (doctor_id, day_of_week, is_active);
CREATE INDEX IF NOT EXISTS idx_doctor_breaks_doc ON doctor_breaks (doctor_id, break_date, day_of_week, is_active);
CREATE INDEX IF NOT EXISTS idx_doctor_leaves_doc_date ON doctor_leaves (doctor_id, leave_date);
CREATE INDEX IF NOT EXISTS idx_slots_doc_date ON appointment_slots (doctor_id, slot_date, start_time);
CREATE INDEX IF NOT EXISTS idx_appointments_doc_date_status ON appointments (doctor_id, appointment_date, status);
CREATE INDEX IF NOT EXISTS idx_appointments_patient_date ON appointments (patient_id, appointment_date DESC);
CREATE INDEX IF NOT EXISTS idx_appointments_clinic_date ON appointments (clinic_id, appointment_date, booking_source);
CREATE INDEX IF NOT EXISTS idx_tokens_doc_date_status ON tokens (doctor_id, appointment_date, status, priority_score DESC, queue_position ASC);
CREATE INDEX IF NOT EXISTS idx_tokens_clinic_date_num ON tokens (clinic_id, appointment_date, token_number);
CREATE INDEX IF NOT EXISTS idx_sessions_doc_type_completed ON consultation_sessions (doctor_id, consultation_type_id, completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_queue_history_token ON queue_status_history (token_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_notifications_appt ON notifications (appointment_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_clinic_created ON audit_logs (clinic_id, created_at DESC);
