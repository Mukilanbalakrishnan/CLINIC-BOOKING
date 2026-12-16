-- Migration 004: Token-Based Dynamic Appointment Queue (No Fixed Time Slots)
-- Preserves all historical appointment records while removing fixed-slot requirements for new bookings.

ALTER TABLE appointments
  ALTER COLUMN slot_id DROP NOT NULL,
  ALTER COLUMN scheduled_start_time DROP NOT NULL,
  ALTER COLUMN scheduled_end_time DROP NOT NULL,
  ALTER COLUMN scheduled_at DROP NOT NULL;

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS booked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS queue_sequence INT;

UPDATE appointments
SET booked_at = created_at
WHERE booked_at IS NULL;

UPDATE appointments a
SET queue_sequence = t.token_sequence
FROM tokens t
WHERE t.appointment_id = a.id AND a.queue_sequence IS NULL;

CREATE TABLE IF NOT EXISTS doctor_daily_token_counters (
  doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  token_date DATE NOT NULL,
  last_sequence INT NOT NULL DEFAULT 0 CHECK (last_sequence >= 0),
  PRIMARY KEY (doctor_id, token_date)
);

-- Backfill per-doctor daily token counters from existing tokens
INSERT INTO doctor_daily_token_counters (doctor_id, token_date, last_sequence)
SELECT doctor_id, appointment_date, COALESCE(MAX(token_sequence), 0)
FROM tokens
GROUP BY doctor_id, appointment_date
ON CONFLICT (doctor_id, token_date)
DO UPDATE SET last_sequence = GREATEST(doctor_daily_token_counters.last_sequence, EXCLUDED.last_sequence);

-- Allow independent sequential token sequences per doctor and date
ALTER TABLE tokens DROP CONSTRAINT IF EXISTS tokens_clinic_id_appointment_date_token_number_key;
ALTER TABLE tokens DROP CONSTRAINT IF EXISTS tokens_clinic_id_appointment_date_token_sequence_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tokens_doctor_date_number_unique'
  ) THEN
    ALTER TABLE tokens ADD CONSTRAINT tokens_doctor_date_number_unique UNIQUE (doctor_id, appointment_date, token_number);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tokens_doctor_date_sequence_unique'
  ) THEN
    ALTER TABLE tokens ADD CONSTRAINT tokens_doctor_date_sequence_unique UNIQUE (doctor_id, appointment_date, token_sequence);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_appointments_doc_date_seq
  ON appointments (doctor_id, appointment_date, queue_sequence);
