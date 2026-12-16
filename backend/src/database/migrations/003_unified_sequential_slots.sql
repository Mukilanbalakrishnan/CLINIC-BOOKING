-- Migration 003: Unified Sequential Appointment Allocation Defaults
-- Preserves all existing appointment and historical records.

UPDATE clinic_settings
SET default_slot_capacity = 1,
    updated_at = NOW();

UPDATE doctor_schedules
SET slot_capacity = 1,
    slot_duration_minutes = COALESCE(NULLIF(slot_duration_minutes, 0), 15),
    updated_at = NOW()
WHERE slot_capacity IS NULL OR slot_capacity > 1;

UPDATE consultation_types
SET default_capacity = 1,
    updated_at = NOW();

UPDATE doctor_consultation_types
SET custom_capacity = 1
WHERE custom_capacity IS NOT NULL;
