# Clinic Management Backend

Fastify + TypeScript + PostgreSQL (`pg`) + Socket.IO backend for the Dynamic Clinic Appointment & Smart Queue Management System.

## Scripts

- `npm run dev` — Start Fastify + Socket.IO dev server with `tsx watch`
- `npm run build` — Compile TypeScript into `dist/`
- `npm start` — Run compiled production server
- `npm run db:migrate` — Apply SQL migrations in `src/database/migrations/`
- `npm run db:seed` — Seed roles, clinic, settings, doctors, consultation types, schedules, patients, and historical sessions
- `npm test` — Run Vitest integration and concurrency test suite

## Concurrency & Data Integrity Guarantees

1. **Slot Capacity Locking**: `appointment_slots` rows are locked with `SELECT ... FOR UPDATE` and serialized per `(doctor_id, slot_date)` inside PostgreSQL transactions, paired with `CHECK (booked_count >= 0 AND booked_count <= capacity)`.
2. **Sequential Non-Reusable Tokens**: `daily_token_counters` increments atomically per `(clinic_id, token_date)` via `INSERT ... ON CONFLICT DO UPDATE`. Cancelled or rescheduled tokens are never reused.
3. **Single Active Consultation**: Partial unique indexes `idx_one_active_consultation_per_doctor` and `idx_one_in_consultation_token_per_doctor` guarantee a doctor can never simultaneously hold two active consultations.
4. **Dynamic Waiting-Time Engine**: Computes rolling historical durations per `(doctor_id, consultation_type_id)` with outlier clamping, remaining active session time, doctor breaks/pauses, and emergency priority rules without mutating original scheduled appointment times.
