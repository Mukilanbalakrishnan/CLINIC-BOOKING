# DermCare Clinical — Dynamic Clinic Appointment, Smart Token Queue & Clinic ERP System

A production-ready, full-stack dermatology clinic operations platform supporting **unified online & front-desk token booking**, **dynamic consultation waiting-time estimation (`Asia/Kolkata`)**, **Socket.IO live synchronization**, **doctor check-in/pause/check-out & printable Rx prescriptions**, **payments/refunds/receipts**, **granular RBAC**, **immutable audit logs**, **business/revenue/patient analytics**, and **14 ExcelJS `.xlsx` exports**.

---

## 1. Technology Stack & Core Rules

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, React Router, TanStack Query, Axios, Socket.IO Client, React Hook Form, Zod, Lucide Icons (`frontend/.agents/skills/design-taste-frontend`) |
| **Backend** | Node.js, Fastify, TypeScript, Socket.IO, `pg` (`node-postgres`), JWT + Refresh Token Rotation, `bcrypt`, Zod, `exceljs` |
| **Database** | PostgreSQL with **native parameterized SQL** (`pg` pool) — **no Prisma or ORM** |
| **Timezone** | Consistent **`Asia/Kolkata` (IST)** across PostgreSQL, Fastify queue services, analytics, and frontend formatters |

---

## 2. Core Business Architecture & Workflows

### A. Centralized Token-Based Dynamic Queue (Zero Fixed Time-Slots)
- Patients select **Doctor + Consultation Type + Date** (online portal or reception walk-in) — **never rigid fixed time slots**.
- Both `POST /api/v1/appointments/online` and `POST /api/v1/appointments/reception` share one PostgreSQL-serialized allocation service (`createAppointment`) protected by transactions and `doctor_daily_token_counters` row locks (`T-001`, `T-002`, `T-003`, ... per doctor & date).
- Cancelled tokens are never reused; booking closes cleanly when `OFFLINE` / leave / working-hour / `max_daily_capacity` limits apply (`409` / `400`).
- Booking saves an immutable `fee_amount` snapshot (`COALESCE(doctor_custom_fee, treatment_fee, doctor_consultation_fee)`) so later fee edits never mutate historical records.

### B. Dynamic Estimated Waiting Time Engine
- Strictly isolates **pre-arrival (`CONFIRMED` / `BOOKED`)** patients from **checked-in active queue (`ARRIVED` / `WAITING` / `CALLED` / `IN_CONSULTATION`)** patients.
- Computes min–max consultation windows using:
  1. Remaining time of any active consultation (`consultation_sessions.started_at`).
  2. Rolling historical consultation durations (`doctor+type` -> `doctor` -> `type` -> configured default, outlier-clamped).
  3. Scheduled doctor breaks (`doctor_breaks`) & doctor pause status (`PAUSED` / `ON_BREAK`).
  4. Emergency queue priority levels (`IMMEDIATE_NEXT` / `TOP_OF_QUEUE`).
- Recalculates and broadcasts in real time over Socket.IO (`subscribe:clinic`, `subscribe:doctor`, `subscribe:patient`) whenever a booking, check-in, start, completion, break, emergency, no-show, or cancellation happens.

### C. Arrival Check-In Separation
- **Patients** book tokens, view live estimated wait windows, reschedule, or cancel — they **cannot** self-check-in (`POST /api/v1/queue/:doctorId/check-in` returns `403` for `PATIENT`).
- **Receptionists & Admins** verify arrival at the clinic desk (`Mark Arrived` or `markArrived: true` on walk-ins) to move tokens into the doctor's active queue.

### D. Doctor Consultation Room & Printable Rx Prescriptions
- **Duty Status Controls**: Doctors explicitly **Check In (`AVAILABLE`)**, **Pause (`PAUSED`)**, or **Check Out (`OFFLINE`)** from the Doctor Console (Check Out is guarded while a consultation is active).
- **Single Active Session Lock**: Database transaction lock prevents two patients from simultaneously entering consultation for the same doctor (`409`).
- **Standard Prescription Pad (Rx)**: Quick dermatology presets or custom complaints, findings, diagnosis, multi-row Rx medication table, skincare advice, follow-up, and **A4 Printable Letterhead** (`PATCH /api/v1/consultations/:appointmentId/prescription`, `POST /complete`, and reprint from Consultation History).

### E. Financial Payments, Receipts, Refunds & Verified Analytics
- Supports multiple partial/full payment transactions per appointment (`CASH`, `UPI`, `CARD`, `ONLINE_GATEWAY`, `OTHER`) with `idempotency_key`, unique `transaction_reference`, overpayment protection, sequential receipts (`RCP-YYYYMMDD-XXXX`), and audited refunds (`payment_refunds`).
- Revenue KPIs and reports count **only actual verified payment transactions minus completed refunds** (never counting unpaid bookings or double-counting partial installments).

---

## 3. User Roles & Access Matrix (Server-Enforced RBAC)

| Role | Workspace & Capabilities |
|---|---|
| **Super Admin** | Full platform governance across clinics, admins, global settings, roles, audit logs, and all 16 ERP modules. |
| **Clinic Admin** | Full clinic ERP across all 16 sidebar modules: Dashboard, Doctors, Staff, Receptionists, Patients, Treatments, Schedules, Tokens/Appointments, Payments, Revenue, Analytics, Excel Exports, Notifications, Clinic Settings, Roles & Permissions, and Audit Logs. |
| **Doctor** | Doctor Console (Check In / Pause / Check Out, live visit timer, start/complete/absent, printable Rx pad & history) plus view access to permitted schedule/appointment/patient modules; cannot export financial summaries. |
| **Receptionist** | **Scoped strictly** to Live Reception Queue (check-ins, walk-ins, tokens, emergencies), **Doctor Availability & Read-Only Schedules**, **Patient Profile CRM**, **Tokens & Appointments**, and **Payment Management**; blocked (`403`) from Doctor Profile/Revenue CRM, Admin Settings, Role Matrix, and Audit Logs. |
| **Patient** | Portal booking (`BookAppointmentPage`), live token tracker & history (`MyAppointmentsPage`), profile management (`ProfilePage`), and clinic/doctor directory. |

---

## 4. Database Schema & Migrations (`backend/src/database/`)

Migrations in chronological order (`npm run db:migrate`):
1. `001_initial_schema.sql` — Core tables (`clinics`, `roles`, `users`, `refresh_tokens`, `patients`, `doctors`, `consultation_types`, `doctor_consultation_types`, `doctor_schedules`, `doctor_breaks`, `doctor_leaves`, `appointment_slots`, `appointments`, `tokens`, `consultation_sessions`, `queue_status_history`, `notifications`, `clinic_settings`, `audit_logs`).
2. `002_explicit_queue_timestamps.sql` — Explicit `booked_at` and `scheduled_at` queue isolation fields.
3. `003_unified_sequential_slots.sql` — `queue_sequence` and atomic sequence handling.
4. `004_token_based_queue.sql` — `doctor_daily_token_counters` for strict token-based queue generation.
5. `005_clinic_erp_expansion.sql` — `doctor_code`, `medical_registration_number`, fees, `treatment_code`, `category`, `patient_code`, `appointments.fee_amount` snapshot, `staff_profiles`, `role_permissions`, `user_permissions`, `payment_transactions`, `payment_refunds`, `receipts`, `report_export_logs`, and `audit_logs` diff columns.
6. `006_receptionist_doctor_scope.sql` — Restricts default `RECEPTIONIST` role permissions away from admin/doctor profile modules.
7. `007_prescription_template.sql` — Adds `consultation_sessions.prescription JSONB`.

---

## 5. REST API Modules (`/api/v1/*`)

Mounted in `backend/src/app.ts`:
- **Auth** (`/auth`): `/register`, `/login`, `/refresh`, `/logout`, `/me`
- **Users & Staff** (`/users`): CRUD, `/status`, `/reset-password`, `/activity`
- **Patients CRM** (`/patients`): list/create/update, `/:id/summary`, `/:id/credentials`
- **Doctors** (`/doctors`): CRUD, `/:id/availability-status` (Check In / Pause / Check Out), `/:id/profile` (Admin & self-Doctor)
- **Treatments** (`/consultation-types`): CRUD + per-doctor overrides
- **Schedules & Availability** (`/schedules`, `/availability`): weekly hours, breaks, leaves, and real-time queue forecast
- **Appointments & Tokens** (`/appointments`): `/online`, `/reception`, list/detail, `/:id/cancel`, `/:id/reschedule`
- **Live Queue** (`/queue`): `/:doctorId`, `/:doctorId/estimate`, `/:doctorId/check-in` (Staff/Reception only), `/:doctorId/no-show`, `/:doctorId/call-next`, `/:doctorId/emergency`
- **Consultations & Rx** (`/consultations`): `/:appointmentId/start`, `/:appointmentId/prescription`, `/:appointmentId/complete`, `/history`
- **Payments, Refunds & Receipts** (`/payments`): list, `/refunds`, `/appointment/:appointmentId`, record payment (`POST /`), update, `/:id/refund`, `/receipts/:id`
- **Analytics** (`/analytics`): `/dashboard`, `/revenue`, `/patients`, `/consultations`, `/waiting-times`
- **Excel Exports** (`/exports`): `/logs` and `/:reportType` for all 14 `.xlsx` workbooks (`patient-report`, `doctor-report`, `staff-report`, `receptionist-activity-report`, `appointment-report`, `token-report`, `daily-revenue-report`, `weekly-revenue-report`, `monthly-revenue-report`, `payment-report`, `refund-report`, `treatment-report`, `doctor-performance-report`, `clinic-summary-report`)
- **Governance & Notifications** (`/roles`, `/audit-logs`, `/notifications`, `/settings`)

---

## 6. Local Setup, Running & Verification

### Environment
1. Copy `backend/.env.example` to `backend/.env` and set your PostgreSQL URL (`DATABASE_URL`, e.g. port `5432` or `6000`) and JWT secrets (`JWT_SECRET`, `JWT_REFRESH_SECRET` >= 16 chars).
2. Database setup:
   ```bash
   createdb -U postgres clinic_db
   cd backend
   npm install
   npm run db:migrate
   npm run db:seed
   ```
3. Run Backend (`http://localhost:5000`, health `/health`):
   ```bash
   cd backend
   npm run dev
   ```
4. Run Frontend (`http://localhost:5173`):
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

### Default Seeded Logins (Password: `Clinic@2026!`)
- **Super Admin**: `superadmin@dermcare.clinic`
- **Clinic Admin**: `admin@dermcare.clinic`
- **Receptionist**: `reception@dermcare.clinic`
- **Doctors**: `dr.meera@dermcare.clinic`, `dr.arjun@dermcare.clinic`, `dr.kavya@dermcare.clinic`
- **Patients**: `patient@dermcare.clinic`, `rohan@dermcare.clinic`

### Verification Commands
```bash
# Backend TypeScript build & Vitest PostgreSQL integration suite
cd backend && npm run build && npm test

# Frontend TypeScript + Vite production build & oxlint
cd frontend && npm run build && npm run lint
```
