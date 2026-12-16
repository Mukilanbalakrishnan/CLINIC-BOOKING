-- Seed Data for Dynamic Clinic Appointment & Smart Queue Management System
-- Password for all seeded accounts: Clinic@2026!

INSERT INTO roles (id, name, description) VALUES
  ('10000000-0000-4000-8000-000000000001', 'SUPER_ADMIN', 'Global platform administrator managing clinics, admins, and global settings'),
  ('10000000-0000-4000-8000-000000000002', 'CLINIC_ADMIN', 'Clinic administrator managing doctors, schedules, capacities, and analytics'),
  ('10000000-0000-4000-8000-000000000003', 'RECEPTIONIST', 'Front-desk coordinator managing walk-ins, check-ins, and live queue'),
  ('10000000-0000-4000-8000-000000000004', 'DOCTOR', 'Dermatologist managing daily schedule and active consultations'),
  ('10000000-0000-4000-8000-000000000005', 'PATIENT', 'Registered patient booking appointments and tracking queue status')
ON CONFLICT (name) DO NOTHING;

INSERT INTO clinics (id, name, code, address, city, phone, email, timezone) VALUES
  (
    '20000000-0000-4000-8000-000000000001',
    'DermCare Clinical Institute',
    'DERMCARE-BLR',
    '42 Residency Road, Indiranagar',
    'Bengaluru',
    '+91-80-4120-8800',
    'care@dermcare.clinic',
    'Asia/Kolkata'
  )
ON CONFLICT (code) DO NOTHING;

INSERT INTO clinic_settings (
  clinic_id,
  historical_lookback_days,
  check_in_early_window_minutes,
  late_arrival_grace_minutes,
  allow_online_cancel_hours_before,
  emergency_priority_mode,
  default_slot_capacity,
  default_consultation_duration_minutes,
  notifications_enabled,
  whatsapp_enabled,
  sms_enabled
) VALUES (
  '20000000-0000-4000-8000-000000000001',
  30,
  60,
  15,
  2,
  'IMMEDIATE_NEXT',
  1,
  15,
  TRUE,
  FALSE,
  FALSE
)
ON CONFLICT (clinic_id) DO NOTHING;

-- Users (all seeded with password: Clinic@2026!)
INSERT INTO users (id, clinic_id, role_id, email, password_hash, full_name, phone) VALUES
  (
    '30000000-0000-4000-8000-000000000001',
    NULL,
    '10000000-0000-4000-8000-000000000001',
    'superadmin@dermcare.clinic',
    '$2b$10$BV5I0SYN5tDjcub0f76qzuGxVBmlNOYBj6s681Xe/py65djSSc97q',
    'Vikram Sethi',
    '+91-98000-00001'
  ),
  (
    '30000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002',
    'admin@dermcare.clinic',
    '$2b$10$BV5I0SYN5tDjcub0f76qzuGxVBmlNOYBj6s681Xe/py65djSSc97q',
    'Priya Deshmukh',
    '+91-98000-00002'
  ),
  (
    '30000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000003',
    'reception@dermcare.clinic',
    '$2b$10$BV5I0SYN5tDjcub0f76qzuGxVBmlNOYBj6s681Xe/py65djSSc97q',
    'Neha Kulkarni',
    '+91-98000-00003'
  ),
  (
    '30000000-0000-4000-8000-000000000004',
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000004',
    'dr.meera@dermcare.clinic',
    '$2b$10$BV5I0SYN5tDjcub0f76qzuGxVBmlNOYBj6s681Xe/py65djSSc97q',
    'Dr. Meera Nair',
    '+91-98000-00004'
  ),
  (
    '30000000-0000-4000-8000-000000000005',
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000004',
    'dr.arjun@dermcare.clinic',
    '$2b$10$BV5I0SYN5tDjcub0f76qzuGxVBmlNOYBj6s681Xe/py65djSSc97q',
    'Dr. Arjun Rao',
    '+91-98000-00005'
  ),
  (
    '30000000-0000-4000-8000-000000000006',
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000004',
    'dr.kavya@dermcare.clinic',
    '$2b$10$BV5I0SYN5tDjcub0f76qzuGxVBmlNOYBj6s681Xe/py65djSSc97q',
    'Dr. Kavya Menon',
    '+91-98000-00006'
  ),
  (
    '30000000-0000-4000-8000-000000000007',
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000005',
    'patient@dermcare.clinic',
    '$2b$10$BV5I0SYN5tDjcub0f76qzuGxVBmlNOYBj6s681Xe/py65djSSc97q',
    'Ananya Sharma',
    '+91-98111-10001'
  ),
  (
    '30000000-0000-4000-8000-000000000008',
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000005',
    'rohan@dermcare.clinic',
    '$2b$10$BV5I0SYN5tDjcub0f76qzuGxVBmlNOYBj6s681Xe/py65djSSc97q',
    'Rohan Verma',
    '+91-98111-10002'
  )
ON CONFLICT (email) DO NOTHING;

-- Doctors
INSERT INTO doctors (
  id, clinic_id, user_id, full_name, specialization, qualification,
  contact_phone, email, bio, default_consultation_duration_minutes, max_daily_capacity
) VALUES
  (
    '40000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000004',
    'Dr. Meera Nair',
    'Clinical Dermatology',
    'MBBS, MD (Dermatology, Venereology & Leprology)',
    '+91-98000-00004',
    'dr.meera@dermcare.clinic',
    'Senior consultant specializing in acne, eczema, psoriasis, and clinical skin diagnostics.',
    15,
    45
  ),
  (
    '40000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000005',
    'Dr. Arjun Rao',
    'Laser & Aesthetic Dermatology',
    'MBBS, MD, Fellowship in Laser Surgery',
    '+91-98000-00005',
    'dr.arjun@dermcare.clinic',
    'Specialist in medical laser resurfacing, scar revision, and chemical peel protocols.',
    20,
    30
  ),
  (
    '40000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000006',
    'Dr. Kavya Menon',
    'Trichology & Pediatric Dermatology',
    'MBBS, DDVL, Diploma in Trichology',
    '+91-98000-00006',
    'dr.kavya@dermcare.clinic',
    'Dedicated to scalp diagnostics, hair restoration therapies, and gentle skin care.',
    15,
    36
  )
ON CONFLICT (clinic_id, email) DO NOTHING;

-- Consultation Types
INSERT INTO consultation_types (
  id, clinic_id, name, description, estimated_duration_minutes, default_capacity, fee_amount, color_code
) VALUES
  (
    '50000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'General Skin Consultation',
    'Comprehensive dermatology evaluation for rashes, acne, pigmentation, and skin concerns.',
    15,
    1,
    800.00,
    '#0F766E'
  ),
  (
    '50000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000001',
    'Skin Examination',
    'Detailed dermoscopic full-body or lesion screening with digital documentation.',
    20,
    1,
    1200.00,
    '#0369A1'
  ),
  (
    '50000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000001',
    'Follow-up Consultation',
    'Progress review, prescription adjustment, and post-treatment check.',
    10,
    1,
    500.00,
    '#0D9488'
  ),
  (
    '50000000-0000-4000-8000-000000000004',
    '20000000-0000-4000-8000-000000000001',
    'Laser Treatment',
    'Targeted laser therapy session for scars, hair reduction, or vascular lesions.',
    30,
    1,
    3500.00,
    '#4338CA'
  ),
  (
    '50000000-0000-4000-8000-000000000005',
    '20000000-0000-4000-8000-000000000001',
    'Chemical Peel',
    'Medical-grade exfoliation protocol tailored to skin tone and sensitivity.',
    25,
    1,
    2200.00,
    '#B45309'
  ),
  (
    '50000000-0000-4000-8000-000000000006',
    '20000000-0000-4000-8000-000000000001',
    'Hair Treatment',
    'Trichoscopy assessment and targeted scalp / alopecia management.',
    20,
    1,
    1500.00,
    '#15803D'
  )
ON CONFLICT (clinic_id, name) DO NOTHING;

-- Map Doctors to Consultation Types
INSERT INTO doctor_consultation_types (doctor_id, consultation_type_id, custom_duration_minutes, custom_capacity) VALUES
  ('40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 15, 1),
  ('40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', 20, 1),
  ('40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000003', 10, 1),
  ('40000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', 15, 1),
  ('40000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000004', 30, 1),
  ('40000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000005', 25, 1),
  ('40000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000001', 15, 1),
  ('40000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000003', 10, 1),
  ('40000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000006', 20, 1)
ON CONFLICT (doctor_id, consultation_type_id) DO NOTHING;

-- Doctor Schedules (All days 0..6 for Dr. Meera so live demos always have slots, Mon-Sat for Dr. Arjun & Dr. Kavya)
INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, slot_capacity)
SELECT '40000000-0000-4000-8000-000000000001', d, '09:00', '18:00', 15, 1
FROM generate_series(0, 6) AS d
ON CONFLICT (doctor_id, day_of_week) DO NOTHING;

INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, slot_capacity)
SELECT '40000000-0000-4000-8000-000000000002', d, '10:00', '19:00', 15, 1
FROM generate_series(1, 6) AS d
ON CONFLICT (doctor_id, day_of_week) DO NOTHING;

INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, slot_capacity)
SELECT '40000000-0000-4000-8000-000000000003', d, '09:30', '17:30', 15, 1
FROM generate_series(1, 6) AS d
ON CONFLICT (doctor_id, day_of_week) DO NOTHING;

-- Recurring Lunch Breaks (13:00 - 13:45)
INSERT INTO doctor_breaks (id, doctor_id, title, break_type, day_of_week, start_time, end_time)
SELECT
  gen_random_uuid(),
  doc_id,
  'Lunch Break',
  'LUNCH',
  d,
  '13:00',
  '13:45'
FROM (
  VALUES
    ('40000000-0000-4000-8000-000000000001'::uuid),
    ('40000000-0000-4000-8000-000000000002'::uuid),
    ('40000000-0000-4000-8000-000000000003'::uuid)
) AS docs(doc_id)
CROSS JOIN generate_series(0, 6) AS d
WHERE NOT EXISTS (
  SELECT 1 FROM doctor_breaks b
  WHERE b.doctor_id = docs.doc_id AND b.day_of_week = d AND b.title = 'Lunch Break'
);

-- Seeded Patients
INSERT INTO patients (
  id, clinic_id, user_id, full_name, phone, email, date_of_birth, gender, skin_type, allergies
) VALUES
  (
    '60000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000007',
    'Ananya Sharma',
    '+91-98111-10001',
    'patient@dermcare.clinic',
    '1995-04-12',
    'FEMALE',
    'Combination / Sensitive',
    'None reported'
  ),
  (
    '60000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000008',
    'Rohan Verma',
    '+91-98111-10002',
    'rohan@dermcare.clinic',
    '1991-09-23',
    'MALE',
    'Oily / Acne-prone',
    'Sulfa drugs'
  ),
  (
    '60000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000001',
    NULL,
    'Siddharth Iyer',
    '+91-98111-10003',
    'siddharth.iyer@example.com',
    '1988-02-19',
    'MALE',
    'Dry',
    'None'
  ),
  (
    '60000000-0000-4000-8000-000000000004',
    '20000000-0000-4000-8000-000000000001',
    NULL,
    'Meghna Kapoor',
    '+91-98111-10004',
    'meghna.kapoor@example.com',
    '1998-11-05',
    'FEMALE',
    'Normal',
    'Fragrance sensitivity'
  )
ON CONFLICT (clinic_id, phone) DO NOTHING;

-- Historical completed slots, appointments, tokens & consultation sessions (last 7 days)
-- Gives realistic historical duration averages & analytics immediately
DO $$
DECLARE
  v_clinic UUID := '20000000-0000-4000-8000-000000000001';
  v_doc1 UUID := '40000000-0000-4000-8000-000000000001';
  v_doc2 UUID := '40000000-0000-4000-8000-000000000002';
  v_doc3 UUID := '40000000-0000-4000-8000-000000000003';
  v_type1 UUID := '50000000-0000-4000-8000-000000000001';
  v_type4 UUID := '50000000-0000-4000-8000-000000000004';
  v_type6 UUID := '50000000-0000-4000-8000-000000000006';
  v_p1 UUID := '60000000-0000-4000-8000-000000000001';
  v_p2 UUID := '60000000-0000-4000-8000-000000000002';
  v_p3 UUID := '60000000-0000-4000-8000-000000000003';
  v_day DATE;
  v_slot_id UUID;
  v_appt_id UUID;
  v_token_id UUID;
  v_seq INT;
  i INT;
  v_dur NUMERIC;
BEGIN
  IF EXISTS (SELECT 1 FROM consultation_sessions LIMIT 1) THEN
    RETURN;
  END IF;

  FOR i IN 1..5 LOOP
    v_day := CURRENT_DATE - i;

    -- Doctor 1 completed session
    INSERT INTO appointment_slots (clinic_id, doctor_id, slot_date, start_time, end_time, capacity, booked_count)
    VALUES (v_clinic, v_doc1, v_day, '10:00', '10:15', 2, 1)
    ON CONFLICT (doctor_id, slot_date, start_time, end_time) DO UPDATE SET booked_count = appointment_slots.booked_count
    RETURNING id INTO v_slot_id;

    INSERT INTO doctor_daily_token_counters (doctor_id, token_date, last_sequence)
    VALUES (v_doc1, v_day, 1)
    ON CONFLICT (doctor_id, token_date) DO UPDATE SET last_sequence = doctor_daily_token_counters.last_sequence + 1
    RETURNING last_sequence INTO v_seq;

    INSERT INTO appointments (
      clinic_id, patient_id, doctor_id, consultation_type_id, slot_id,
      appointment_date, booked_at, queue_sequence, scheduled_start_time, scheduled_end_time, scheduled_at, booking_source, status
    ) VALUES (
      v_clinic, v_p1, v_doc1, v_type1, v_slot_id,
      v_day, ((v_day::TEXT || ' 09:30:00')::timestamp AT TIME ZONE 'Asia/Kolkata'), v_seq,
      '10:00', '10:15', ((v_day::TEXT || ' 10:00:00')::timestamp AT TIME ZONE 'Asia/Kolkata'),
      CASE WHEN i % 2 = 0 THEN 'ONLINE' ELSE 'RECEPTION' END, 'COMPLETED'
    ) RETURNING id INTO v_appt_id;

    v_dur := 12 + (i % 4) * 2;
    INSERT INTO tokens (
      clinic_id, appointment_id, patient_id, doctor_id, appointment_date,
      token_sequence, token_number, booking_source, queue_position, status,
      checked_in_at, called_at, consultation_started_at, consultation_completed_at
    ) VALUES (
      v_clinic, v_appt_id, v_p1, v_doc1, v_day,
      v_seq, 'T-' || LPAD(v_seq::TEXT, 3, '0'),
      CASE WHEN i % 2 = 0 THEN 'ONLINE' ELSE 'RECEPTION' END,
      1, 'COMPLETED',
      (v_day::TEXT || ' 09:50:00')::timestamptz,
      (v_day::TEXT || ' 10:00:00')::timestamptz,
      (v_day::TEXT || ' 10:02:00')::timestamptz,
      (v_day::TEXT || ' 10:02:00')::timestamptz + (v_dur || ' minutes')::interval
    ) RETURNING id INTO v_token_id;

    INSERT INTO consultation_sessions (
      clinic_id, appointment_id, token_id, doctor_id, patient_id, consultation_type_id,
      started_at, completed_at, actual_duration_minutes, clinical_notes
    ) VALUES (
      v_clinic, v_appt_id, v_token_id, v_doc1, v_p1, v_type1,
      (v_day::TEXT || ' 10:02:00')::timestamptz,
      (v_day::TEXT || ' 10:02:00')::timestamptz + (v_dur || ' minutes')::interval,
      v_dur,
      'Routine dermatology follow-up completed.'
    );

    -- Doctor 2 completed session
    INSERT INTO appointment_slots (clinic_id, doctor_id, slot_date, start_time, end_time, capacity, booked_count)
    VALUES (v_clinic, v_doc2, v_day, '11:00', '11:30', 1, 1)
    ON CONFLICT (doctor_id, slot_date, start_time, end_time) DO UPDATE SET booked_count = appointment_slots.booked_count
    RETURNING id INTO v_slot_id;

    INSERT INTO doctor_daily_token_counters (doctor_id, token_date, last_sequence)
    VALUES (v_doc2, v_day, 1)
    ON CONFLICT (doctor_id, token_date) DO UPDATE SET last_sequence = doctor_daily_token_counters.last_sequence + 1
    RETURNING last_sequence INTO v_seq;

    INSERT INTO appointments (
      clinic_id, patient_id, doctor_id, consultation_type_id, slot_id,
      appointment_date, booked_at, queue_sequence, scheduled_start_time, scheduled_end_time, scheduled_at, booking_source, status
    ) VALUES (
      v_clinic, v_p2, v_doc2, v_type4, v_slot_id,
      v_day, ((v_day::TEXT || ' 10:30:00')::timestamp AT TIME ZONE 'Asia/Kolkata'), v_seq,
      '11:00', '11:30', ((v_day::TEXT || ' 11:00:00')::timestamp AT TIME ZONE 'Asia/Kolkata'),
      'ONLINE', 'COMPLETED'
    ) RETURNING id INTO v_appt_id;

    v_dur := 26 + (i % 3) * 3;
    INSERT INTO tokens (
      clinic_id, appointment_id, patient_id, doctor_id, appointment_date,
      token_sequence, token_number, booking_source, queue_position, status,
      checked_in_at, called_at, consultation_started_at, consultation_completed_at
    ) VALUES (
      v_clinic, v_appt_id, v_p2, v_doc2, v_day,
      v_seq, 'T-' || LPAD(v_seq::TEXT, 3, '0'), 'ONLINE',
      1, 'COMPLETED',
      (v_day::TEXT || ' 10:52:00')::timestamptz,
      (v_day::TEXT || ' 11:00:00')::timestamptz,
      (v_day::TEXT || ' 11:03:00')::timestamptz,
      (v_day::TEXT || ' 11:03:00')::timestamptz + (v_dur || ' minutes')::interval
    ) RETURNING id INTO v_token_id;

    INSERT INTO consultation_sessions (
      clinic_id, appointment_id, token_id, doctor_id, patient_id, consultation_type_id,
      started_at, completed_at, actual_duration_minutes, clinical_notes
    ) VALUES (
      v_clinic, v_appt_id, v_token_id, v_doc2, v_p2, v_type4,
      (v_day::TEXT || ' 11:03:00')::timestamptz,
      (v_day::TEXT || ' 11:03:00')::timestamptz + (v_dur || ' minutes')::interval,
      v_dur,
      'Laser session completed smoothly.'
    );

    -- Doctor 3 completed session
    INSERT INTO appointment_slots (clinic_id, doctor_id, slot_date, start_time, end_time, capacity, booked_count)
    VALUES (v_clinic, v_doc3, v_day, '14:00', '14:20', 2, 1)
    ON CONFLICT (doctor_id, slot_date, start_time, end_time) DO UPDATE SET booked_count = appointment_slots.booked_count
    RETURNING id INTO v_slot_id;

    INSERT INTO doctor_daily_token_counters (doctor_id, token_date, last_sequence)
    VALUES (v_doc3, v_day, 1)
    ON CONFLICT (doctor_id, token_date) DO UPDATE SET last_sequence = doctor_daily_token_counters.last_sequence + 1
    RETURNING last_sequence INTO v_seq;

    INSERT INTO appointments (
      clinic_id, patient_id, doctor_id, consultation_type_id, slot_id,
      appointment_date, booked_at, queue_sequence, scheduled_start_time, scheduled_end_time, scheduled_at, booking_source, status
    ) VALUES (
      v_clinic, v_p3, v_doc3, v_type6, v_slot_id,
      v_day, ((v_day::TEXT || ' 13:30:00')::timestamp AT TIME ZONE 'Asia/Kolkata'), v_seq,
      '14:00', '14:20', ((v_day::TEXT || ' 14:00:00')::timestamp AT TIME ZONE 'Asia/Kolkata'),
      'RECEPTION', 'COMPLETED'
    ) RETURNING id INTO v_appt_id;

    v_dur := 18 + (i % 3) * 2;
    INSERT INTO tokens (
      clinic_id, appointment_id, patient_id, doctor_id, appointment_date,
      token_sequence, token_number, booking_source, queue_position, status,
      checked_in_at, called_at, consultation_started_at, consultation_completed_at
    ) VALUES (
      v_clinic, v_appt_id, v_p3, v_doc3, v_day,
      v_seq, 'T-' || LPAD(v_seq::TEXT, 3, '0'), 'RECEPTION',
      1, 'COMPLETED',
      (v_day::TEXT || ' 13:50:00')::timestamptz,
      (v_day::TEXT || ' 14:00:00')::timestamptz,
      (v_day::TEXT || ' 14:01:00')::timestamptz,
      (v_day::TEXT || ' 14:01:00')::timestamptz + (v_dur || ' minutes')::interval
    ) RETURNING id INTO v_token_id;

    INSERT INTO consultation_sessions (
      clinic_id, appointment_id, token_id, doctor_id, patient_id, consultation_type_id,
      started_at, completed_at, actual_duration_minutes, clinical_notes
    ) VALUES (
      v_clinic, v_appt_id, v_token_id, v_doc3, v_p3, v_type6,
      (v_day::TEXT || ' 14:01:00')::timestamptz,
      (v_day::TEXT || ' 14:01:00')::timestamptz + (v_dur || ' minutes')::interval,
      v_dur,
      'Trichology review completed.'
    );
  END LOOP;
END $$;

-- Seed default RBAC role_permissions (idempotent after roles table is populated)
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
               (m.module IN ('patients', 'appointments') AND a.action IN ('view', 'create', 'edit')) OR
               (m.module = 'payments' AND a.action IN ('view', 'create', 'edit', 'manage_payments')) OR
               (m.module = 'schedules' AND a.action = 'view')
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

-- Backfill staff_profiles for seeded non-patient users
INSERT INTO staff_profiles (user_id, clinic_id, employee_code, department, designation)
SELECT u.id,
       u.clinic_id,
       'EMP-' || LPAD((ROW_NUMBER() OVER (ORDER BY u.created_at, u.id))::TEXT, 4, '0'),
       CASE r.name
           WHEN 'DOCTOR' THEN 'Dermatology'
           WHEN 'RECEPTIONIST' THEN 'Front Desk'
           ELSE 'Administration'
       END,
       INITCAP(REPLACE(r.name, '_', ' '))
FROM users u
JOIN roles r ON r.id = u.role_id
WHERE r.name IN ('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')
  AND NOT EXISTS (SELECT 1 FROM staff_profiles sp WHERE sp.user_id = u.id)
ON CONFLICT DO NOTHING;
