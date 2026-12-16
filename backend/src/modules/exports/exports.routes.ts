import ExcelJS from 'exceljs';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '../../config/database';
import { authenticate } from '../../middleware/auth';
import {
  authorizePermission,
  hasUserPermission,
  PermissionModule,
} from '../../middleware/permissions';
import { recordAuditLog } from '../../utils/audit';
import { ForbiddenError } from '../../utils/errors';
import { formatKolkataTime12h, getClinicDateStr } from '../../utils/timezone';

const REPORT_TYPES = [
  'patient-report',
  'doctor-report',
  'staff-report',
  'receptionist-activity-report',
  'appointment-report',
  'token-report',
  'daily-revenue-report',
  'weekly-revenue-report',
  'monthly-revenue-report',
  'payment-report',
  'refund-report',
  'treatment-report',
  'doctor-performance-report',
  'clinic-summary-report',
] as const;

type ReportType = (typeof REPORT_TYPES)[number];

const REPORT_META: Record<
  ReportType,
  { title: string; sheetName: string; requiredViewModule: PermissionModule }
> = {
  'patient-report': {
    title: 'Patient Directory & CRM Report',
    sheetName: 'Patients',
    requiredViewModule: 'patients',
  },
  'doctor-report': {
    title: 'Doctor Directory & Fee Configuration Report',
    sheetName: 'Doctors',
    requiredViewModule: 'doctors',
  },
  'staff-report': {
    title: 'Staff Directory & Account Status Report',
    sheetName: 'Staff',
    requiredViewModule: 'staff',
  },
  'receptionist-activity-report': {
    title: 'Receptionist Bookings & Collections Activity Report',
    sheetName: 'Receptionist Activity',
    requiredViewModule: 'receptionists',
  },
  'appointment-report': {
    title: 'Appointments & Token Fee Snapshot Report',
    sheetName: 'Appointments',
    requiredViewModule: 'appointments',
  },
  'token-report': {
    title: 'Live Queue & Token Progression Report',
    sheetName: 'Tokens',
    requiredViewModule: 'appointments',
  },
  'daily-revenue-report': {
    title: 'Daily Revenue & Collections Report',
    sheetName: 'Daily Revenue',
    requiredViewModule: 'revenue',
  },
  'weekly-revenue-report': {
    title: 'Weekly Revenue Summary Report',
    sheetName: 'Weekly Revenue',
    requiredViewModule: 'revenue',
  },
  'monthly-revenue-report': {
    title: 'Monthly Revenue Summary Report',
    sheetName: 'Monthly Revenue',
    requiredViewModule: 'revenue',
  },
  'payment-report': {
    title: 'Detailed Payment Transactions Report',
    sheetName: 'Payments',
    requiredViewModule: 'payments',
  },
  'refund-report': {
    title: 'Payment Refunds Audit Report',
    sheetName: 'Refunds',
    requiredViewModule: 'payments',
  },
  'treatment-report': {
    title: 'Consultation & Treatment Performance Report',
    sheetName: 'Treatments',
    requiredViewModule: 'treatments',
  },
  'doctor-performance-report': {
    title: 'Doctor Performance & Revenue Report',
    sheetName: 'Doctor Performance',
    requiredViewModule: 'analytics',
  },
  'clinic-summary-report': {
    title: 'Complete Clinic Executive Summary Report',
    sheetName: 'Clinic Summary',
    requiredViewModule: 'analytics',
  },
};

const exportQuerySchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  doctorId: z.string().uuid().optional().or(z.literal('')),
  receptionistId: z.string().uuid().optional().or(z.literal('')),
  bookingSource: z.enum(['ONLINE', 'RECEPTION']).optional().or(z.literal('')),
  paymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'ONLINE_GATEWAY', 'OTHER']).optional().or(z.literal('')),
  status: z.string().optional().or(z.literal('')),
});

interface ColumnDef {
  header: string;
  key: string;
  width?: number;
  numFmt?: string;
  sumTotal?: boolean;
}

function buildStyledSheet(params: {
  workbook: ExcelJS.Workbook;
  sheetName: string;
  title: string;
  clinicName: string;
  filtersLabel: string;
  summaryItems: Array<{ label: string; value: string | number }>;
  columns: ColumnDef[];
  rows: Array<Record<string, unknown>>;
}) {
  const sheet = params.workbook.addWorksheet(params.sheetName.slice(0, 31));
  const colCount = Math.max(4, params.columns.length);

  // Title Row
  sheet.mergeCells(1, 1, 1, colCount);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = params.title;
  titleCell.font = { size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(1).height = 28;

  // Subtitle Metadata Row
  sheet.mergeCells(2, 1, 2, colCount);
  const metaCell = sheet.getCell(2, 1);
  const now = new Date();
  metaCell.value = `Clinic: ${params.clinicName} | Generated: ${getClinicDateStr(now)} ${formatKolkataTime12h(now)} IST | Filters: ${params.filtersLabel}`;
  metaCell.font = { size: 10, italic: true, color: { argb: 'FF334155' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  sheet.getRow(2).height = 20;

  // Summary KPI row
  if (params.summaryItems.length > 0) {
    sheet.mergeCells(3, 1, 3, colCount);
    const sumCell = sheet.getCell(3, 1);
    sumCell.value = `Summary: ${params.summaryItems.map((s) => `${s.label}: ${s.value}`).join('   |   ')}`;
    sumCell.font = { size: 10, bold: true, color: { argb: 'FF0F172A' } };
    sumCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
    sheet.getRow(3).height = 22;
  }

  const headerRowIdx = params.summaryItems.length > 0 ? 5 : 4;
  const headerRow = sheet.getRow(headerRowIdx);
  params.columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.header;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { vertical: 'middle', horizontal: col.numFmt ? 'right' : 'left' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
  headerRow.height = 22;

  params.rows.forEach((rowObj, rIdx) => {
    const r = sheet.getRow(headerRowIdx + 1 + rIdx);
    params.columns.forEach((col, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      const val = rowObj[col.key];
      cell.value = (val ?? '') as ExcelJS.CellValue;
      if (col.numFmt && typeof val === 'number') {
        cell.numFmt = col.numFmt;
      }
      if (rIdx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
    });
  });

  // Totals Footer Row
  if (params.columns.some((c) => c.sumTotal) && params.rows.length > 0) {
    const totRow = sheet.getRow(headerRowIdx + 1 + params.rows.length);
    params.columns.forEach((col, cIdx) => {
      const cell = totRow.getCell(cIdx + 1);
      if (cIdx === 0) {
        cell.value = 'TOTAL';
        cell.font = { bold: true, size: 10 };
      } else if (col.sumTotal) {
        const sum = params.rows.reduce((acc, row) => acc + Number(row[col.key] || 0), 0);
        cell.value = Number(sum.toFixed(2));
        if (col.numFmt) cell.numFmt = col.numFmt;
        cell.font = { bold: true, size: 10 };
      }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    });
  }

  // Fit column widths safely
  params.columns.forEach((col, cIdx) => {
    let maxLen = col.header.length;
    for (const row of params.rows) {
      const len = String(row[col.key] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    sheet.getColumn(cIdx + 1).width = col.width ?? Math.min(42, Math.max(12, maxLen + 4));
  });
}

export async function exportsRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/logs',
    { preHandler: [authenticate, authorizePermission('exports', 'view')] },
    async (request, reply) => {
      const clinicId =
        request.user!.role === 'SUPER_ADMIN' ? null : request.user!.clinicId;
      const res = await query(
        `SELECT l.*, u.full_name AS exported_by_name
         FROM report_export_logs l
         LEFT JOIN users u ON u.id = l.exported_by_user_id
         ${clinicId ? 'WHERE l.clinic_id = $1' : ''}
         ORDER BY l.created_at DESC
         LIMIT 50`,
        clinicId ? [clinicId] : []
      );
      return reply.send({ success: true, data: res.rows });
    }
  );

  fastify.get(
    '/:reportType',
    { preHandler: [authenticate, authorizePermission('exports', 'export')] },
    async (request, reply) => {
      const { reportType } = request.params as { reportType: string };
      if (!REPORT_TYPES.includes(reportType as ReportType)) {
        return reply.status(400).send({
          success: false,
          error: { code: 'INVALID_REPORT', message: `Unsupported report type: ${reportType}` },
        });
      }

      const type = reportType as ReportType;
      const meta = REPORT_META[type];

      const hasUnderlyingView = await hasUserPermission(
        request.user!.id,
        request.user!.role,
        meta.requiredViewModule,
        'view'
      );
      if (!hasUnderlyingView) {
        throw new ForbiddenError(
          `Permission denied: exporting ${type} requires ${meta.requiredViewModule}:view`
        );
      }

      const q = exportQuerySchema.parse(request.query);
      const today = getClinicDateStr();
      const thirtyAgo = getClinicDateStr(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
      const startDate = q.startDate || thirtyAgo;
      const endDate = q.endDate || today;
      const clinicId =
        request.user!.role === 'SUPER_ADMIN'
          ? null
          : request.user!.clinicId ||
            (await query<{ id: string }>('SELECT id FROM clinics WHERE is_active = TRUE LIMIT 1')).rows[0]?.id ||
            null;

      const clinicRes = await query<{ name: string }>(
        clinicId
          ? `SELECT name FROM clinics WHERE id = $1 LIMIT 1`
          : `SELECT name FROM clinics WHERE is_active = TRUE LIMIT 1`,
        clinicId ? [clinicId] : []
      );
      const clinicName = clinicRes.rows[0]?.name || 'DermCare Clinical Institute';

      const filtersLabel = [
        `${startDate} to ${endDate}`,
        q.doctorId ? `Doctor=${q.doctorId.slice(0, 8)}` : null,
        q.receptionistId ? `Staff=${q.receptionistId.slice(0, 8)}` : null,
        q.bookingSource ? `Source=${q.bookingSource}` : null,
        q.paymentMethod ? `Method=${q.paymentMethod}` : null,
        q.status ? `Status=${q.status}` : null,
      ]
        .filter(Boolean)
        .join(', ');

      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'DermCare Clinic Management';
      workbook.created = new Date();

      let totalRowCount = 0;

      if (type === 'patient-report') {
        const params: unknown[] = [startDate, endDate];
        const clinicCond = clinicId ? `AND p.clinic_id = $3` : '';
        if (clinicId) params.push(clinicId);
        const res = await query(
          `SELECT p.patient_code, p.full_name, p.phone, COALESCE(p.email, '') AS email,
                  COALESCE(p.gender, '') AS gender, to_char(p.date_of_birth, 'YYYY-MM-DD') AS dob,
                  COALESCE(p.address, '') AS address,
                  to_char((p.created_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS registered_date,
                  CASE WHEN u.id IS NULL THEN 'Walk-in Only' WHEN u.is_active THEN 'Active Login' ELSE 'Deactivated' END AS account_status,
                  (SELECT COUNT(*)::int FROM appointments a WHERE a.patient_id = p.id) AS total_appointments,
                  COALESCE((SELECT SUM(pt.amount_paid) FROM payment_transactions pt WHERE pt.patient_id = p.id), 0)::float AS total_paid
           FROM patients p
           LEFT JOIN users u ON u.id = p.user_id
           WHERE (p.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date ${clinicCond}
           ORDER BY p.created_at DESC`,
          params
        );
        totalRowCount = res.rows.length;
        buildStyledSheet({
          workbook,
          sheetName: meta.sheetName,
          title: meta.title,
          clinicName,
          filtersLabel,
          summaryItems: [
            { label: 'Patients', value: res.rows.length },
            {
              label: 'Total Paid',
              value: `INR ${res.rows.reduce((s, r) => s + Number(r.total_paid || 0), 0).toFixed(2)}`,
            },
          ],
          columns: [
            { header: 'Patient ID', key: 'patient_code' },
            { header: 'Full Name', key: 'full_name' },
            { header: 'Phone', key: 'phone' },
            { header: 'Email', key: 'email' },
            { header: 'Gender', key: 'gender' },
            { header: 'DOB', key: 'dob' },
            { header: 'Address', key: 'address' },
            { header: 'Registered Date', key: 'registered_date' },
            { header: 'Account Status', key: 'account_status' },
            { header: 'Appointments', key: 'total_appointments', numFmt: '#,##0', sumTotal: true },
            { header: 'Total Paid (INR)', key: 'total_paid', numFmt: '₹#,##0.00', sumTotal: true },
          ],
          rows: res.rows,
        });
      } else if (type === 'doctor-report') {
        const res = await query(
          `SELECT d.doctor_code, d.full_name, d.specialization, d.qualification,
                  COALESCE(d.medical_registration_number, '') AS reg_no,
                  d.contact_phone, d.email,
                  d.consultation_fee::float AS consultation_fee,
                  d.follow_up_fee::float AS follow_up_fee,
                  d.max_daily_capacity, d.default_consultation_duration_minutes,
                  d.availability_status,
                  CASE WHEN d.is_active THEN 'Active' ELSE 'Inactive' END AS status
           FROM doctors d
           ${clinicId ? 'WHERE d.clinic_id = $1' : ''}
           ORDER BY d.full_name ASC`,
          clinicId ? [clinicId] : []
        );
        totalRowCount = res.rows.length;
        buildStyledSheet({
          workbook,
          sheetName: meta.sheetName,
          title: meta.title,
          clinicName,
          filtersLabel,
          summaryItems: [{ label: 'Total Doctors', value: res.rows.length }],
          columns: [
            { header: 'Doctor ID', key: 'doctor_code' },
            { header: 'Full Name', key: 'full_name' },
            { header: 'Specialization', key: 'specialization' },
            { header: 'Qualification', key: 'qualification' },
            { header: 'Medical Reg #', key: 'reg_no' },
            { header: 'Phone', key: 'contact_phone' },
            { header: 'Email', key: 'email' },
            { header: 'Consultation Fee', key: 'consultation_fee', numFmt: '₹#,##0.00' },
            { header: 'Follow-Up Fee', key: 'follow_up_fee', numFmt: '₹#,##0.00' },
            { header: 'Max Daily Cap', key: 'max_daily_capacity', numFmt: '#,##0' },
            { header: 'Default Duration (m)', key: 'default_consultation_duration_minutes', numFmt: '#,##0' },
            { header: 'Availability', key: 'availability_status' },
            { header: 'Status', key: 'status' },
          ],
          rows: res.rows,
        });
      } else if (type === 'staff-report') {
        const res = await query(
          `SELECT COALESCE(sp.employee_code, '') AS employee_code, u.full_name,
                  COALESCE(u.username, '') AS username, u.email, COALESCE(u.phone, '') AS phone,
                  r.name AS role, COALESCE(sp.department, '') AS department,
                  COALESCE(sp.designation, '') AS designation,
                  CASE WHEN u.is_active THEN 'Active' ELSE 'Inactive' END AS status,
                  to_char(u.last_login_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS last_login_ist
           FROM users u
           JOIN roles r ON r.id = u.role_id
           LEFT JOIN staff_profiles sp ON sp.user_id = u.id
           WHERE r.name IN ('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')
           ${clinicId ? 'AND u.clinic_id = $1' : ''}
           ORDER BY r.name ASC, u.full_name ASC`,
          clinicId ? [clinicId] : []
        );
        totalRowCount = res.rows.length;
        buildStyledSheet({
          workbook,
          sheetName: meta.sheetName,
          title: meta.title,
          clinicName,
          filtersLabel,
          summaryItems: [{ label: 'Total Staff', value: res.rows.length }],
          columns: [
            { header: 'Employee ID', key: 'employee_code' },
            { header: 'Full Name', key: 'full_name' },
            { header: 'Username', key: 'username' },
            { header: 'Email', key: 'email' },
            { header: 'Phone', key: 'phone' },
            { header: 'Role', key: 'role' },
            { header: 'Department', key: 'department' },
            { header: 'Designation', key: 'designation' },
            { header: 'Status', key: 'status' },
            { header: 'Last Login (IST)', key: 'last_login_ist' },
          ],
          rows: res.rows,
        });
      } else if (type === 'receptionist-activity-report') {
        const params: unknown[] = [startDate, endDate];
        const extra = clinicId ? `AND u.clinic_id = $3` : '';
        if (clinicId) params.push(clinicId);
        const recFilter = q.receptionistId ? `AND u.id = $${params.length + 1}` : '';
        if (q.receptionistId) params.push(q.receptionistId);

        const res = await query(
          `SELECT COALESCE(sp.employee_code, '') AS employee_code, u.full_name, u.email,
                  (SELECT COUNT(*)::int FROM appointments a
                   WHERE a.created_by_user_id = u.id AND a.appointment_date BETWEEN $1 AND $2) AS appointments_created,
                  (SELECT COUNT(*)::int FROM payment_transactions pt
                   WHERE pt.recorded_by_user_id = u.id
                     AND (pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date) AS payments_recorded,
                  COALESCE((SELECT SUM(pt.amount_paid) FROM payment_transactions pt
                   WHERE pt.recorded_by_user_id = u.id
                     AND (pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date), 0)::float AS gross_collected
           FROM users u
           JOIN roles r ON r.id = u.role_id
           LEFT JOIN staff_profiles sp ON sp.user_id = u.id
           WHERE r.name = 'RECEPTIONIST' ${extra} ${recFilter}
           ORDER BY gross_collected DESC`,
          params
        );
        totalRowCount = res.rows.length;
        buildStyledSheet({
          workbook,
          sheetName: meta.sheetName,
          title: meta.title,
          clinicName,
          filtersLabel,
          summaryItems: [
            { label: 'Receptionists', value: res.rows.length },
            {
              label: 'Total Collected',
              value: `INR ${res.rows.reduce((s, r) => s + Number(r.gross_collected || 0), 0).toFixed(2)}`,
            },
          ],
          columns: [
            { header: 'Employee ID', key: 'employee_code' },
            { header: 'Receptionist Name', key: 'full_name' },
            { header: 'Email', key: 'email' },
            { header: 'Appointments Created', key: 'appointments_created', numFmt: '#,##0', sumTotal: true },
            { header: 'Payments Recorded', key: 'payments_recorded', numFmt: '#,##0', sumTotal: true },
            { header: 'Gross Collected (INR)', key: 'gross_collected', numFmt: '₹#,##0.00', sumTotal: true },
          ],
          rows: res.rows,
        });
      } else if (type === 'appointment-report' || type === 'token-report') {
        const params: unknown[] = [startDate, endDate];
        const conds = [`a.appointment_date BETWEEN $1 AND $2`];
        if (clinicId) {
          params.push(clinicId);
          conds.push(`a.clinic_id = $${params.length}`);
        }
        if (q.doctorId) {
          params.push(q.doctorId);
          conds.push(`a.doctor_id = $${params.length}`);
        }
        if (q.bookingSource) {
          params.push(q.bookingSource);
          conds.push(`a.booking_source = $${params.length}`);
        }
        if (q.status) {
          params.push(q.status);
          conds.push(`a.status = $${params.length}`);
        }
        const res = await query(
          `SELECT to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
                  COALESCE(t.token_number, '') AS token_number,
                  COALESCE(t.queue_position, 0) AS queue_position,
                  p.full_name AS patient_name, p.phone AS patient_phone,
                  d.full_name AS doctor_name, ct.name AS consultation_type_name,
                  a.booking_source, a.status,
                  to_char(COALESCE(a.booked_at, a.created_at) AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS booked_at_ist,
                  to_char(t.checked_in_at AT TIME ZONE 'Asia/Kolkata', 'HH24:MI') AS checked_in_ist,
                  to_char(t.estimated_consultation_at AT TIME ZONE 'Asia/Kolkata', 'HH24:MI') AS estimated_ist,
                  a.fee_amount::float AS fee_amount,
                  COALESCE((SELECT SUM(pt.amount_paid) FROM payment_transactions pt WHERE pt.appointment_id = a.id), 0)::float AS paid_amount
           FROM appointments a
           JOIN patients p ON p.id = a.patient_id
           JOIN doctors d ON d.id = a.doctor_id
           JOIN consultation_types ct ON ct.id = a.consultation_type_id
           LEFT JOIN tokens t ON t.appointment_id = a.id
           WHERE ${conds.join(' AND ')}
           ORDER BY a.appointment_date DESC, COALESCE(t.token_sequence, a.queue_sequence) ASC`,
          params
        );
        totalRowCount = res.rows.length;
        buildStyledSheet({
          workbook,
          sheetName: meta.sheetName,
          title: meta.title,
          clinicName,
          filtersLabel,
          summaryItems: [
            { label: 'Records', value: res.rows.length },
            {
              label: 'Total Fee Snapshot',
              value: `INR ${res.rows.reduce((s, r) => s + Number(r.fee_amount || 0), 0).toFixed(2)}`,
            },
          ],
          columns: [
            { header: 'Date', key: 'appointment_date' },
            { header: 'Token', key: 'token_number' },
            { header: 'Queue Pos', key: 'queue_position', numFmt: '#,##0' },
            { header: 'Patient', key: 'patient_name' },
            { header: 'Phone', key: 'patient_phone' },
            { header: 'Doctor', key: 'doctor_name' },
            { header: 'Treatment', key: 'consultation_type_name' },
            { header: 'Source', key: 'booking_source' },
            { header: 'Status', key: 'status' },
            { header: 'Booked At (IST)', key: 'booked_at_ist' },
            { header: 'Check-In (IST)', key: 'checked_in_ist' },
            { header: 'Est. Time (IST)', key: 'estimated_ist' },
            { header: 'Fee Snapshot', key: 'fee_amount', numFmt: '₹#,##0.00', sumTotal: true },
            { header: 'Paid', key: 'paid_amount', numFmt: '₹#,##0.00', sumTotal: true },
          ],
          rows: res.rows,
        });
      } else if (
        type === 'daily-revenue-report' ||
        type === 'weekly-revenue-report' ||
        type === 'monthly-revenue-report'
      ) {
        const truncUnit =
          type === 'daily-revenue-report'
            ? 'day'
            : type === 'weekly-revenue-report'
              ? 'week'
              : 'month';
        const formatStr = type === 'monthly-revenue-report' ? 'YYYY-MM' : 'YYYY-MM-DD';
        const params: unknown[] = [startDate, endDate];
        const txConds = [
          `(pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date`,
        ];
        if (clinicId) {
          params.push(clinicId);
          txConds.push(`pt.clinic_id = $${params.length}`);
        }
        if (q.doctorId) {
          params.push(q.doctorId);
          txConds.push(`pt.doctor_id = $${params.length}`);
        }
        if (q.paymentMethod) {
          params.push(q.paymentMethod);
          txConds.push(`pt.payment_method = $${params.length}`);
        }

        const res = await query(
          `WITH tx_p AS (
             SELECT to_char(DATE_TRUNC('${truncUnit}', pt.payment_date AT TIME ZONE 'Asia/Kolkata'), '${formatStr}') AS period,
                    COUNT(*)::int AS tx_count,
                    SUM(pt.amount_paid)::float AS gross_collections,
                    SUM(pt.amount_paid) FILTER (WHERE pt.payment_method = 'CASH')::float AS cash_amt,
                    SUM(pt.amount_paid) FILTER (WHERE pt.payment_method = 'UPI')::float AS upi_amt,
                    SUM(pt.amount_paid) FILTER (WHERE pt.payment_method IN ('CARD', 'ONLINE_GATEWAY'))::float AS card_online_amt
             FROM payment_transactions pt
             WHERE ${txConds.join(' AND ')}
             GROUP BY 1
           ),
           ref_p AS (
             SELECT to_char(DATE_TRUNC('${truncUnit}', pr.refunded_at AT TIME ZONE 'Asia/Kolkata'), '${formatStr}') AS period,
                    SUM(pr.refund_amount)::float AS total_refunds
             FROM payment_refunds pr
             JOIN payment_transactions pt ON pt.id = pr.payment_transaction_id
             WHERE pr.status = 'COMPLETED'
               AND (pr.refunded_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date
               ${clinicId ? 'AND pr.clinic_id = $3' : ''}
             GROUP BY 1
           )
           SELECT COALESCE(t.period, r.period) AS period,
                  COALESCE(t.tx_count, 0)::int AS tx_count,
                  COALESCE(t.gross_collections, 0)::float AS gross_collections,
                  COALESCE(r.total_refunds, 0)::float AS total_refunds,
                  ROUND((COALESCE(t.gross_collections, 0) - COALESCE(r.total_refunds, 0))::numeric, 2)::float AS net_collections,
                  COALESCE(t.cash_amt, 0)::float AS cash_amt,
                  COALESCE(t.upi_amt, 0)::float AS upi_amt,
                  COALESCE(t.card_online_amt, 0)::float AS card_online_amt
           FROM tx_p t FULL OUTER JOIN ref_p r ON t.period = r.period
           ORDER BY period ASC`,
          params
        );
        totalRowCount = res.rows.length;
        buildStyledSheet({
          workbook,
          sheetName: meta.sheetName,
          title: meta.title,
          clinicName,
          filtersLabel,
          summaryItems: [
            { label: 'Periods', value: res.rows.length },
            {
              label: 'Net Revenue',
              value: `INR ${res.rows.reduce((s, r) => s + Number(r.net_collections || 0), 0).toFixed(2)}`,
            },
          ],
          columns: [
            { header: 'Period', key: 'period' },
            { header: 'Transactions', key: 'tx_count', numFmt: '#,##0', sumTotal: true },
            { header: 'Gross Collections', key: 'gross_collections', numFmt: '₹#,##0.00', sumTotal: true },
            { header: 'Refunds', key: 'total_refunds', numFmt: '₹#,##0.00', sumTotal: true },
            { header: 'Net Collections', key: 'net_collections', numFmt: '₹#,##0.00', sumTotal: true },
            { header: 'Cash', key: 'cash_amt', numFmt: '₹#,##0.00', sumTotal: true },
            { header: 'UPI', key: 'upi_amt', numFmt: '₹#,##0.00', sumTotal: true },
            { header: 'Card & Online', key: 'card_online_amt', numFmt: '₹#,##0.00', sumTotal: true },
          ],
          rows: res.rows,
        });
      } else if (type === 'payment-report') {
        const params: unknown[] = [startDate, endDate];
        const conds = [
          `(pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date`,
        ];
        if (clinicId) {
          params.push(clinicId);
          conds.push(`pt.clinic_id = $${params.length}`);
        }
        if (q.doctorId) {
          params.push(q.doctorId);
          conds.push(`pt.doctor_id = $${params.length}`);
        }
        if (q.receptionistId) {
          params.push(q.receptionistId);
          conds.push(`pt.recorded_by_user_id = $${params.length}`);
        }
        if (q.paymentMethod) {
          params.push(q.paymentMethod);
          conds.push(`pt.payment_method = $${params.length}`);
        }
        const res = await query(
          `SELECT COALESCE(r.receipt_number, '') AS receipt_number,
                  to_char(pt.payment_date AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS payment_date_ist,
                  COALESCE(t.token_number, '') AS token_number,
                  p.full_name AS patient_name, d.full_name AS doctor_name,
                  ct.name AS treatment_name,
                  pt.consultation_fee::float AS consultation_fee,
                  pt.discount_amount::float AS discount_amount,
                  pt.tax_amount::float AS tax_amount,
                  pt.amount_paid::float AS amount_paid,
                  pt.balance_amount::float AS balance_amount,
                  pt.payment_method, pt.payment_status,
                  COALESCE(pt.transaction_reference, '') AS transaction_reference,
                  COALESCE(u.full_name, '') AS recorded_by
           FROM payment_transactions pt
           JOIN patients p ON p.id = pt.patient_id
           JOIN doctors d ON d.id = pt.doctor_id
           JOIN consultation_types ct ON ct.id = pt.consultation_type_id
           LEFT JOIN tokens t ON t.appointment_id = pt.appointment_id
           LEFT JOIN receipts r ON r.payment_transaction_id = pt.id
           LEFT JOIN users u ON u.id = pt.recorded_by_user_id
           WHERE ${conds.join(' AND ')}
           ORDER BY pt.payment_date DESC`,
          params
        );
        totalRowCount = res.rows.length;
        buildStyledSheet({
          workbook,
          sheetName: meta.sheetName,
          title: meta.title,
          clinicName,
          filtersLabel,
          summaryItems: [
            { label: 'Transactions', value: res.rows.length },
            {
              label: 'Amount Collected',
              value: `INR ${res.rows.reduce((s, r) => s + Number(r.amount_paid || 0), 0).toFixed(2)}`,
            },
          ],
          columns: [
            { header: 'Receipt #', key: 'receipt_number' },
            { header: 'Payment Date (IST)', key: 'payment_date_ist' },
            { header: 'Token', key: 'token_number' },
            { header: 'Patient', key: 'patient_name' },
            { header: 'Doctor', key: 'doctor_name' },
            { header: 'Treatment', key: 'treatment_name' },
            { header: 'Fee', key: 'consultation_fee', numFmt: '₹#,##0.00' },
            { header: 'Discount', key: 'discount_amount', numFmt: '₹#,##0.00', sumTotal: true },
            { header: 'Tax', key: 'tax_amount', numFmt: '₹#,##0.00', sumTotal: true },
            { header: 'Amount Paid', key: 'amount_paid', numFmt: '₹#,##0.00', sumTotal: true },
            { header: 'Balance After', key: 'balance_amount', numFmt: '₹#,##0.00' },
            { header: 'Method', key: 'payment_method' },
            { header: 'Status', key: 'payment_status' },
            { header: 'Reference', key: 'transaction_reference' },
            { header: 'Recorded By', key: 'recorded_by' },
          ],
          rows: res.rows,
        });
      } else if (type === 'refund-report') {
        const params: unknown[] = [startDate, endDate];
        const clinicCond = clinicId ? `AND pr.clinic_id = $3` : '';
        if (clinicId) params.push(clinicId);
        const res = await query(
          `SELECT to_char(pr.refunded_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS refunded_at_ist,
                  COALESCE(r.receipt_number, '') AS receipt_number,
                  p.full_name AS patient_name, d.full_name AS doctor_name,
                  pr.refund_amount::float AS refund_amount, pr.refund_method,
                  COALESCE(pr.refund_reference, '') AS refund_reference,
                  pr.reason, pr.status, COALESCE(u.full_name, '') AS refunded_by
           FROM payment_refunds pr
           JOIN payment_transactions pt ON pt.id = pr.payment_transaction_id
           JOIN patients p ON p.id = pr.patient_id
           JOIN doctors d ON d.id = pt.doctor_id
           LEFT JOIN receipts r ON r.payment_transaction_id = pt.id
           LEFT JOIN users u ON u.id = pr.refunded_by_user_id
           WHERE (pr.refunded_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date ${clinicCond}
           ORDER BY pr.refunded_at DESC`,
          params
        );
        totalRowCount = res.rows.length;
        buildStyledSheet({
          workbook,
          sheetName: meta.sheetName,
          title: meta.title,
          clinicName,
          filtersLabel,
          summaryItems: [
            { label: 'Refunds', value: res.rows.length },
            {
              label: 'Total Refunded',
              value: `INR ${res.rows.reduce((s, r) => s + Number(r.refund_amount || 0), 0).toFixed(2)}`,
            },
          ],
          columns: [
            { header: 'Refund Date (IST)', key: 'refunded_at_ist' },
            { header: 'Original Receipt', key: 'receipt_number' },
            { header: 'Patient', key: 'patient_name' },
            { header: 'Doctor', key: 'doctor_name' },
            { header: 'Refund Amount', key: 'refund_amount', numFmt: '₹#,##0.00', sumTotal: true },
            { header: 'Method', key: 'refund_method' },
            { header: 'Reference', key: 'refund_reference' },
            { header: 'Reason', key: 'reason' },
            { header: 'Status', key: 'status' },
            { header: 'Processed By', key: 'refunded_by' },
          ],
          rows: res.rows,
        });
      } else if (type === 'treatment-report') {
        const params: unknown[] = [startDate, endDate];
        if (clinicId) params.push(clinicId);
        const res = await query(
          `SELECT ct.treatment_code, ct.name, ct.category, ct.fee_amount::float AS configured_fee,
                  ct.estimated_duration_minutes,
                  COUNT(a.id)::int AS total_bookings,
                  COUNT(a.id) FILTER (WHERE a.status = 'COMPLETED')::int AS completed_count,
                  COALESCE((SELECT SUM(pt.amount_paid) FROM payment_transactions pt
                            WHERE pt.consultation_type_id = ct.id
                              AND (pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date), 0)::float AS gross_revenue
           FROM consultation_types ct
           LEFT JOIN appointments a ON a.consultation_type_id = ct.id AND a.appointment_date BETWEEN $1 AND $2
           ${clinicId ? 'WHERE ct.clinic_id = $3' : ''}
           GROUP BY ct.id
           ORDER BY gross_revenue DESC`,
          params
        );
        totalRowCount = res.rows.length;
        buildStyledSheet({
          workbook,
          sheetName: meta.sheetName,
          title: meta.title,
          clinicName,
          filtersLabel,
          summaryItems: [{ label: 'Treatments', value: res.rows.length }],
          columns: [
            { header: 'Treatment ID', key: 'treatment_code' },
            { header: 'Treatment Name', key: 'name' },
            { header: 'Category', key: 'category' },
            { header: 'Default Fee', key: 'configured_fee', numFmt: '₹#,##0.00' },
            { header: 'Default Duration (m)', key: 'estimated_duration_minutes', numFmt: '#,##0' },
            { header: 'Total Bookings', key: 'total_bookings', numFmt: '#,##0', sumTotal: true },
            { header: 'Completed', key: 'completed_count', numFmt: '#,##0', sumTotal: true },
            { header: 'Gross Revenue', key: 'gross_revenue', numFmt: '₹#,##0.00', sumTotal: true },
          ],
          rows: res.rows,
        });
      } else if (type === 'doctor-performance-report') {
        const params: unknown[] = [startDate, endDate];
        if (clinicId) params.push(clinicId);
        const res = await query(
          `SELECT d.doctor_code, d.full_name, d.specialization,
                  COUNT(a.id)::int AS total_appointments,
                  COUNT(a.id) FILTER (WHERE a.status = 'COMPLETED')::int AS completed_count,
                  COUNT(a.id) FILTER (WHERE a.status = 'CANCELLED')::int AS cancelled_count,
                  COUNT(a.id) FILTER (WHERE a.status = 'NO_SHOW')::int AS no_show_count,
                  COALESCE(ROUND(AVG(cs.actual_duration_minutes)::numeric, 1), d.default_consultation_duration_minutes)::float AS avg_duration_minutes,
                  COALESCE((SELECT SUM(pt.amount_paid) FROM payment_transactions pt
                            WHERE pt.doctor_id = d.id
                              AND (pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date), 0)::float AS gross_revenue,
                  COALESCE((SELECT SUM(pr.refund_amount) FROM payment_refunds pr
                            JOIN payment_transactions pt ON pt.id = pr.payment_transaction_id
                            WHERE pt.doctor_id = d.id AND pr.status = 'COMPLETED'
                              AND (pr.refunded_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date), 0)::float AS refunds
           FROM doctors d
           LEFT JOIN appointments a ON a.doctor_id = d.id AND a.appointment_date BETWEEN $1 AND $2
           LEFT JOIN consultation_sessions cs ON cs.appointment_id = a.id AND cs.completed_at IS NOT NULL
           ${clinicId ? 'WHERE d.clinic_id = $3' : ''}
           GROUP BY d.id
           ORDER BY gross_revenue DESC`,
          params
        );
        const mapped = res.rows.map((r) => ({
          ...r,
          net_revenue: Number((Number(r.gross_revenue) - Number(r.refunds)).toFixed(2)),
        }));
        totalRowCount = mapped.length;
        buildStyledSheet({
          workbook,
          sheetName: meta.sheetName,
          title: meta.title,
          clinicName,
          filtersLabel,
          summaryItems: [{ label: 'Doctors', value: mapped.length }],
          columns: [
            { header: 'Doctor ID', key: 'doctor_code' },
            { header: 'Doctor Name', key: 'full_name' },
            { header: 'Specialization', key: 'specialization' },
            { header: 'Appointments', key: 'total_appointments', numFmt: '#,##0', sumTotal: true },
            { header: 'Completed', key: 'completed_count', numFmt: '#,##0', sumTotal: true },
            { header: 'Cancelled', key: 'cancelled_count', numFmt: '#,##0', sumTotal: true },
            { header: 'No-Show', key: 'no_show_count', numFmt: '#,##0', sumTotal: true },
            { header: 'Avg Consult (m)', key: 'avg_duration_minutes', numFmt: '0.0' },
            { header: 'Gross Revenue', key: 'gross_revenue', numFmt: '₹#,##0.00', sumTotal: true },
            { header: 'Refunds', key: 'refunds', numFmt: '₹#,##0.00', sumTotal: true },
            { header: 'Net Revenue', key: 'net_revenue', numFmt: '₹#,##0.00', sumTotal: true },
          ],
          rows: mapped,
        });
      } else if (type === 'clinic-summary-report') {
        const params: unknown[] = [startDate, endDate];
        if (clinicId) params.push(clinicId);
        const cFilterA = clinicId ? 'AND clinic_id = $3' : '';
        const kpiRes = await query(
          `SELECT
             (SELECT COUNT(*)::int FROM patients WHERE TRUE ${cFilterA}) AS total_patients,
             (SELECT COUNT(*)::int FROM patients WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date ${cFilterA}) AS new_patients,
             (SELECT COUNT(*)::int FROM appointments WHERE appointment_date BETWEEN $1 AND $2 ${cFilterA}) AS total_appointments,
             (SELECT COUNT(*)::int FROM appointments WHERE appointment_date BETWEEN $1 AND $2 AND booking_source = 'ONLINE' ${cFilterA}) AS online_bookings,
             (SELECT COUNT(*)::int FROM appointments WHERE appointment_date BETWEEN $1 AND $2 AND booking_source = 'RECEPTION' ${cFilterA}) AS reception_bookings,
             (SELECT COUNT(*)::int FROM appointments WHERE appointment_date BETWEEN $1 AND $2 AND status = 'COMPLETED' ${cFilterA}) AS completed_consultations,
             (SELECT COUNT(*)::int FROM appointments WHERE appointment_date BETWEEN $1 AND $2 AND status = 'CANCELLED' ${cFilterA}) AS cancelled_appointments,
             (SELECT COUNT(*)::int FROM appointments WHERE appointment_date BETWEEN $1 AND $2 AND status = 'NO_SHOW' ${cFilterA}) AS no_show_patients,
             COALESCE((SELECT SUM(amount_paid) FROM payment_transactions WHERE (payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date ${cFilterA}), 0)::float AS gross_collections,
             COALESCE((SELECT SUM(refund_amount) FROM payment_refunds WHERE status = 'COMPLETED' AND (refunded_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date ${cFilterA}), 0)::float AS total_refunds`,
          params
        );
        const kpi = kpiRes.rows[0];
        const net = Number((Number(kpi.gross_collections) - Number(kpi.total_refunds)).toFixed(2));
        const metricRows = [
          { metric: 'Total Registered Patients', value: kpi.total_patients },
          { metric: 'New Patient Registrations (Range)', value: kpi.new_patients },
          { metric: 'Total Appointments (Range)', value: kpi.total_appointments },
          { metric: 'Online Bookings', value: kpi.online_bookings },
          { metric: 'Reception / Walk-In Bookings', value: kpi.reception_bookings },
          { metric: 'Completed Consultations', value: kpi.completed_consultations },
          { metric: 'Cancelled Appointments', value: kpi.cancelled_appointments },
          { metric: 'No-Show Patients', value: kpi.no_show_patients },
          { metric: 'Gross Collections (INR)', value: kpi.gross_collections },
          { metric: 'Total Refunds (INR)', value: kpi.total_refunds },
          { metric: 'Net Collections (INR)', value: net },
        ];
        totalRowCount = metricRows.length;
        buildStyledSheet({
          workbook,
          sheetName: 'Clinic Executive Summary',
          title: meta.title,
          clinicName,
          filtersLabel,
          summaryItems: [
            { label: 'Appointments', value: kpi.total_appointments },
            { label: 'Net Revenue', value: `INR ${net.toFixed(2)}` },
          ],
          columns: [
            { header: 'Clinic Performance Metric', key: 'metric', width: 38 },
            { header: 'Value', key: 'value', width: 22 },
          ],
          rows: metricRows,
        });
      }

      const fileName = `${type}_${startDate}_to_${endDate}.xlsx`;

      await query(
        `INSERT INTO report_export_logs (
           clinic_id, exported_by_user_id, exported_by_role, report_type, filters, row_count, file_name
         ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)`,
        [
          clinicId,
          request.user!.id,
          request.user!.role,
          type,
          JSON.stringify({ startDate, endDate, ...q }),
          totalRowCount,
          fileName,
        ]
      );

      await recordAuditLog({
        clinicId,
        actorUserId: request.user!.id,
        actorRole: request.user!.role,
        module: 'exports',
        action: 'EXCEL_REPORT_EXPORTED',
        entityType: 'report_export',
        details: { reportType: type, fileName, rowCount: totalRowCount, filters: q },
        ipAddress: request.ip,
      });

      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
      reply
        .header(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        .header('Content-Disposition', `attachment; filename="${fileName}"`);
      return reply.send(buffer);
    }
  );
}
