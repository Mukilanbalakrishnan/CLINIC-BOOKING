-- Migration 002: Explicit timezone-aware scheduled_at & estimated_consultation_at columns

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;

UPDATE appointments
SET scheduled_at = ((appointment_date::text || ' ' || scheduled_start_time::text)::timestamp AT TIME ZONE 'Asia/Kolkata')
WHERE scheduled_at IS NULL;

ALTER TABLE appointments
  ALTER COLUMN scheduled_at SET NOT NULL;

ALTER TABLE tokens
  ADD COLUMN IF NOT EXISTS estimated_consultation_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_appointments_scheduled_at ON appointments (doctor_id, scheduled_at);
