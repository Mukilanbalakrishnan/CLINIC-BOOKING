import ExcelJS from 'exceljs';
import { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { closeDatabase, query } from '../src/config/database';
import { getClinicDateStr } from '../src/utils/timezone';

function getFutureDateStr(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return getClinicDateStr(d);
}

const ALL_14_EXPORTS = [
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

describe('Clinic ERP Expansion — Doctors, Staff, CRM, Payments, Analytics, RBAC & 14 Excel Exports', () => {
  let app: FastifyInstance;
  let adminToken = '';
  let receptionToken = '';
  let doctorToken = '';
  let patientToken = '';
  let createdDoctorId = '';
  let createdTreatmentId = '';
  let createdReceptionistId = '';
  let createdPatientId = '';
  let testAppointmentId = '';
  let unpaidAppointmentId = '';
  let firstTxId = '';

  const clinicId = '20000000-0000-4000-8000-000000000001';
  const existingDoctorId = '40000000-0000-4000-8000-000000000001';
  const existingCtId = '50000000-0000-4000-8000-000000000001';

  async function loginAs(email: string, password = 'Clinic@2026!') {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password },
    });
    expect(res.statusCode).toBe(200);
    return res.json().data;
  }

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();

    adminToken = (await loginAs('admin@dermcare.clinic')).accessToken;
    receptionToken = (await loginAs('reception@dermcare.clinic')).accessToken;
    doctorToken = (await loginAs('dr.meera@dermcare.clinic')).accessToken;
    patientToken = (await loginAs('patient@dermcare.clinic')).accessToken;
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it('Phase 2 & 4: Doctor CRUD, auto-generated code, custom fee, OFFLINE block & fee snapshot preservation', async () => {
    // 1. Create a fresh consultation type
    const ctRes = await app.inject({
      method: 'POST',
      url: '/api/v1/consultation-types',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        name: 'Laser Scar Revision',
        category: 'Cosmetic Dermatology',
        estimatedDurationMinutes: 20,
        defaultCapacity: 1,
        feeAmount: 850,
        isFollowUpEligible: true,
        colorCode: '#0f766e',
      },
    });
    expect(ctRes.statusCode).toBe(201);
    createdTreatmentId = ctRes.json().data.id;
    expect(ctRes.json().data.treatment_code).toMatch(/^TRT-\d{3,4}$/);

    // 2. Create a new doctor with medical registration number and fees
    const docEmail = `dr.erp.${Date.now()}@dermcare.clinic`;
    const docRes = await app.inject({
      method: 'POST',
      url: '/api/v1/doctors',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        fullName: 'Dr. Vikram Sethi',
        specialization: 'Cosmetic & Laser Dermatology',
        qualification: 'MBBS, MD (DVL)',
        medicalRegistrationNumber: 'KMC-88412',
        contactPhone: '+91-9880011223',
        email: docEmail,
        consultationFee: 900,
        followUpFee: 500,
        defaultConsultationDurationMinutes: 20,
        maxDailyCapacity: 25,
        consultationTypes: [
          {
            consultationTypeId: createdTreatmentId,
            customFeeAmount: 850,
          },
          {
            consultationTypeId: existingCtId,
          },
        ],
      },
    });
    expect(docRes.statusCode).toBe(201);
    const createdDoc = docRes.json().data;
    createdDoctorId = createdDoc.id;
    expect(createdDoc.doctor_code).toMatch(/^DOC-\d{3,4}$/);
    expect(createdDoc.medical_registration_number).toBe('KMC-88412');

    // Add Mon-Sun weekly schedule for the new doctor
    for (const dayOfWeek of [0, 1, 2, 3, 4, 5, 6]) {
      const schedRes = await app.inject({
        method: 'POST',
        url: '/api/v1/schedules',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          doctorId: createdDoctorId,
          dayOfWeek,
          startTime: '09:00',
          endTime: '18:00',
          slotDurationMinutes: 20,
          isActive: true,
        },
      });
      expect(schedRes.statusCode).toBe(201);
    }

    // 3. Create a patient for ERP billing/CRM tests
    const uniquePhone = `+919900${Math.floor(100000 + Math.random() * 899999)}`;
    const patEmail = `erp.patient.${Date.now()}@example.com`;
    const patRes = await app.inject({
      method: 'POST',
      url: '/api/v1/patients',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        fullName: 'Nandini Rao',
        phone: uniquePhone,
        email: patEmail,
        address: 'Indiranagar, Bengaluru',
        gender: 'FEMALE',
        skinType: 'Combination',
        createLoginAccount: false,
      },
    });
    expect(patRes.statusCode).toBe(201);
    createdPatientId = patRes.json().data.id;
    expect(patRes.json().data.patient_code).toMatch(/^PAT-\d{3,4}$/);

    // Duplicate phone or email rejected with 409
    const dupPatRes = await app.inject({
      method: 'POST',
      url: '/api/v1/patients',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        fullName: 'Duplicate Person',
        phone: uniquePhone,
      },
    });
    expect(dupPatRes.statusCode).toBe(409);

    // 4. Mark doctor OFFLINE and confirm booking is blocked
    const offRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/doctors/${createdDoctorId}/availability-status`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { availabilityStatus: 'OFFLINE', reason: 'Conference' },
    });
    expect(offRes.statusCode).toBe(200);

    const testDate = getFutureDateStr(20);
    const blockedBook = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/reception',
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: {
        patientId: createdPatientId,
        doctorId: createdDoctorId,
        consultationTypeId: createdTreatmentId,
        appointmentDate: testDate,
        markArrived: false,
      },
    });
    expect([400, 409]).toContain(blockedBook.statusCode);

    // Reactivate doctor AVAILABLE
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/doctors/${createdDoctorId}/availability-status`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { availabilityStatus: 'AVAILABLE' },
    });

    // 5. Book appointment at ₹850 fee snapshot
    const bookRes = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/reception',
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: {
        patientId: createdPatientId,
        doctorId: createdDoctorId,
        consultationTypeId: createdTreatmentId,
        appointmentDate: testDate,
        markArrived: false,
      },
    });
    expect(bookRes.statusCode).toBe(201);
    testAppointmentId = bookRes.json().data.appointmentId;
    expect(Number(bookRes.json().data.feeAmount)).toBe(850);

    // Book a second appointment that will remain UNPAID (must never count as collected revenue)
    const unpaidRes = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/reception',
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: {
        patientId: createdPatientId,
        doctorId: createdDoctorId,
        consultationTypeId: existingCtId,
        appointmentDate: testDate,
        markArrived: false,
      },
    });
    expect(unpaidRes.statusCode).toBe(201);
    unpaidAppointmentId = unpaidRes.json().data.appointmentId;

    // 6. Change treatment + custom doctor fee later -> existing appointment's fee_amount must NOT mutate
    const updateFeeRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/consultation-types/${createdTreatmentId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { feeAmount: 1400 },
    });
    expect(updateFeeRes.statusCode).toBe(200);

    await app.inject({
      method: 'PATCH',
      url: `/api/v1/doctors/${createdDoctorId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        consultationTypes: [{ consultationTypeId: createdTreatmentId, customFeeAmount: 1400 }],
      },
    });

    const apptCheck = await app.inject({
      method: 'GET',
      url: `/api/v1/appointments/${testAppointmentId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(apptCheck.statusCode).toBe(200);
    expect(Number(apptCheck.json().data.fee_amount)).toBe(850);
  });

  it('Phase 3 & 9: Staff & Receptionist CRUD, Password Reset, Activity Summary & RBAC boundaries', async () => {
    const recEmail = `desk.staff.${Date.now()}@dermcare.clinic`;
    const createStaffRes = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        fullName: 'Kavya Menon',
        email: recEmail,
        username: `kavya_${Date.now()}`,
        phone: '+91-9876501122',
        password: 'InitialPass@2026!',
        role: 'RECEPTIONIST',
        department: 'Front Desk',
        designation: 'Senior Receptionist',
      },
    });
    expect(createStaffRes.statusCode).toBe(201);
    createdReceptionistId = createStaffRes.json().data.id;

    // Reset password & login as new receptionist
    const resetRes = await app.inject({
      method: 'POST',
      url: `/api/v1/users/${createdReceptionistId}/reset-password`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { newPassword: 'NewDeskPass@2026!' },
    });
    expect(resetRes.statusCode).toBe(200);

    const newRecAuth = await loginAs(recEmail, 'NewDeskPass@2026!');
    expect(newRecAuth.user.permissions).toBeDefined();

    // Check activity summary includes login
    const actRes = await app.inject({
      method: 'GET',
      url: `/api/v1/users/${createdReceptionistId}/activity`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(actRes.statusCode).toBe(200);
    expect(actRes.json().data.loginHistory.length).toBeGreaterThanOrEqual(1);

    // RBAC checks: Receptionist cannot create Clinic Admin, edit roles, edit clinic settings, or view audit logs
    const blockedCreateAdmin = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: { authorization: `Bearer ${newRecAuth.accessToken}` },
      payload: {
        fullName: 'Rogue Admin',
        email: `rogue.${Date.now()}@dermcare.clinic`,
        password: 'Password@123!',
        role: 'CLINIC_ADMIN',
      },
    });
    expect(blockedCreateAdmin.statusCode).toBe(403);

    const blockedAudit = await app.inject({
      method: 'GET',
      url: '/api/v1/audit-logs',
      headers: { authorization: `Bearer ${newRecAuth.accessToken}` },
    });
    expect(blockedAudit.statusCode).toBe(403);

    const blockedSettings = await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings',
      headers: { authorization: `Bearer ${newRecAuth.accessToken}` },
      payload: { lateArrivalGraceMinutes: 45 },
    });
    expect(blockedSettings.statusCode).toBe(403);

    // Receptionist cannot inspect full Doctor Profile / Revenue CRM, only availability & schedules & patients & tokens
    const blockedDoctorProfile = await app.inject({
      method: 'GET',
      url: `/api/v1/doctors/${existingDoctorId}/profile`,
      headers: { authorization: `Bearer ${newRecAuth.accessToken}` },
    });
    expect(blockedDoctorProfile.statusCode).toBe(403);

    const recDoctorsAvail = await app.inject({
      method: 'GET',
      url: '/api/v1/doctors',
      headers: { authorization: `Bearer ${newRecAuth.accessToken}` },
    });
    expect(recDoctorsAvail.statusCode).toBe(200);

    const recSchedulesReadOnly = await app.inject({
      method: 'GET',
      url: `/api/v1/schedules?doctorId=${existingDoctorId}`,
      headers: { authorization: `Bearer ${newRecAuth.accessToken}` },
    });
    expect(recSchedulesReadOnly.statusCode).toBe(200);
  });

  it('Phase 5: Patient Credentials & 360 Patient Summary', async () => {
    const credRes = await app.inject({
      method: 'POST',
      url: `/api/v1/patients/${createdPatientId}/credentials`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        newPassword: 'PatientPortal@2026!',
        isActive: true,
      },
    });
    expect(credRes.statusCode).toBe(200);

    const sumRes = await app.inject({
      method: 'GET',
      url: `/api/v1/patients/${createdPatientId}/summary`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(sumRes.statusCode).toBe(200);
    expect(sumRes.json().data.appointments.length).toBeGreaterThanOrEqual(2);
    expect(sumRes.json().data.financialSummary.totalBilled).toBeGreaterThanOrEqual(850);

    // Patient cannot self-check-in; reception desk checks in on arrival
    const patientCheckInDenied = await app.inject({
      method: 'POST',
      url: `/api/v1/queue/${createdDoctorId}/check-in`,
      headers: { authorization: `Bearer ${patientToken}` },
      payload: { appointmentId: testAppointmentId },
    });
    expect(patientCheckInDenied.statusCode).toBe(403);

    const receptionCheckInOk = await app.inject({
      method: 'POST',
      url: `/api/v1/queue/${createdDoctorId}/check-in`,
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: { appointmentId: testAppointmentId },
    });
    expect(receptionCheckInOk.statusCode).toBe(200);
  });

  it('Phase 6 & 7: Partial + Final Payment, Receipt Generation, Duplicate Ref / Overpayment Guards, Refunds & Net Revenue Accuracy', async () => {
    const txRef1 = `UPI-REF-${Date.now()}-A`;
    // 1. Partial payment: ₹400 of ₹850
    const pay1Res = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: {
        appointmentId: testAppointmentId,
        amountPaid: 400,
        discountAmount: 0,
        taxAmount: 0,
        paymentMethod: 'UPI',
        transactionReference: txRef1,
        idempotencyKey: `idem-${Date.now()}-1`,
        notes: 'Partial advance',
      },
    });
    expect(pay1Res.statusCode).toBe(201);
    const { transaction: tx1, receipt: rcp1 } = pay1Res.json().data;
    firstTxId = tx1.id;
    expect(tx1.payment_status).toBe('PARTIALLY_PAID');
    expect(rcp1.receipt_number).toMatch(/^RCP-\d{8}-\d{4}$/);

    // 2. Duplicate transaction reference rejected (409)
    const dupRefRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: {
        appointmentId: testAppointmentId,
        amountPaid: 100,
        paymentMethod: 'UPI',
        transactionReference: txRef1,
      },
    });
    expect(dupRefRes.statusCode).toBe(409);

    // 3. Overpayment rejected (400): remaining balance is 450
    const overPayRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: {
        appointmentId: testAppointmentId,
        amountPaid: 900,
        paymentMethod: 'CASH',
      },
    });
    expect(overPayRes.statusCode).toBe(400);

    // 4. Final settlement: ₹450 -> PAID
    const pay2Res = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: {
        appointmentId: testAppointmentId,
        amountPaid: 450,
        paymentMethod: 'CASH',
      },
    });
    expect(pay2Res.statusCode).toBe(201);
    expect(pay2Res.json().data.transaction.payment_status).toBe('PAID');

    // Fetch receipt detail
    const recRes = await app.inject({
      method: 'GET',
      url: `/api/v1/payments/receipts/${rcp1.id}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(recRes.statusCode).toBe(200);
    expect(Number(recRes.json().data.amount_paid)).toBe(400);

    // 5. Process refund of ₹100 on tx1 (Admin approval)
    const refundRes = await app.inject({
      method: 'POST',
      url: `/api/v1/payments/${firstTxId}/refund`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        refundAmount: 100,
        refundMethod: 'UPI',
        reason: 'Partial procedure adjustment',
      },
    });
    expect(refundRes.statusCode).toBe(201);

    // 6. Verify revenue analytics counts ONLY verified payments minus completed refunds (850 - 100 = 750), NOT double-counting or counting unpaidAppointmentId
    const todayStr = getClinicDateStr();
    const revRes = await app.inject({
      method: 'GET',
      url: `/api/v1/analytics/revenue?from=${todayStr}&to=${todayStr}&doctorId=${createdDoctorId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(revRes.statusCode).toBe(200);
    const revData = revRes.json().data;
    expect(Number(revData.summary.gross_collections)).toBe(850);
    expect(Number(revData.summary.total_refunds)).toBe(100);
    expect(Number(revData.summary.net_collections)).toBe(750);

    // Ensure unpaidAppointmentId is listed under outstandingAppointments (or verify unpaid wasn't counted as collected)
    const docRev = revData.doctorRevenue.find((d: any) => d.doctor_id === createdDoctorId);
    expect(docRev).toBeDefined();
    expect(Number(docRev.gross_collections)).toBe(850);
    expect(Number(docRev.net_collections)).toBe(750);

    // Patient analytics endpoint returns clean structure
    const patAnalytics = await app.inject({
      method: 'GET',
      url: `/api/v1/analytics/patients?preset=this_month`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(patAnalytics.statusCode).toBe(200);
    expect(patAnalytics.json().data.summary.total_registered_patients).toBeGreaterThan(0);
    expect(unpaidAppointmentId).toBeTruthy();
  });

  it('Phase 8: All 14 ExcelJS Exports return valid parseable .xlsx workbooks + RBAC blocks unauthorized roles', async () => {
    const todayStr = getClinicDateStr();
    const startStr = getFutureDateStr(-30);
    const endStr = getFutureDateStr(30);

    for (const reportType of ALL_14_EXPORTS) {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/exports/${reportType}?startDate=${startStr}&endDate=${endStr}`,
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(res.statusCode, `Expected 200 for ${reportType}`).toBe(200);
      expect(res.headers['content-type']).toContain(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      const buf = res.rawPayload;
      expect(buf.length).toBeGreaterThan(1000);
      // PK zip header for OOXML .xlsx
      expect(buf[0]).toBe(0x50);
      expect(buf[1]).toBe(0x4b);

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as any);
      expect(wb.worksheets.length).toBeGreaterThanOrEqual(1);
    }

    // Export logs persisted
    const logsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/exports/logs',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(logsRes.statusCode).toBe(200);
    expect(logsRes.json().data.length).toBeGreaterThanOrEqual(14);

    // Doctor is forbidden from exporting clinic financial summary
    const deniedExport = await app.inject({
      method: 'GET',
      url: `/api/v1/exports/clinic-summary-report?startDate=${todayStr}&endDate=${todayStr}`,
      headers: { authorization: `Bearer ${doctorToken}` },
    });
    expect(deniedExport.statusCode).toBe(403);

    // Doctor profile endpoint works
    const profRes = await app.inject({
      method: 'GET',
      url: `/api/v1/doctors/${existingDoctorId}/profile`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(profRes.statusCode).toBe(200);
    expect(profRes.json().data.doctor.id).toBe(existingDoctorId);
  });

  it('Phase 9 & 10: Roles matrix, Per-User permission overrides & Immutable Audit Logs', async () => {
    const rolesRes = await app.inject({
      method: 'GET',
      url: '/api/v1/roles',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(rolesRes.statusCode).toBe(200);
    expect(rolesRes.json().data.roles.length).toBeGreaterThanOrEqual(4);

    // Grant per-user export view/export override to the created receptionist and verify effective permissions
    const userOverrideRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/roles/users/${createdReceptionistId}/permissions`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        permissions: [
          { module: 'exports', action: 'view', allowed: true },
          { module: 'exports', action: 'export', allowed: true },
        ],
      },
    });
    expect(userOverrideRes.statusCode).toBe(200);
    expect(userOverrideRes.json().data.effective.exports.export).toBe(true);

    // Verify audit logs contain PAYMENT_REFUNDED and USER_PERMISSIONS_UPDATED
    const auditRes = await app.inject({
      method: 'GET',
      url: '/api/v1/audit-logs?limit=50',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(auditRes.statusCode).toBe(200);
    const actions = auditRes.json().data.map((r: any) => r.action);
    expect(actions).toContain('PAYMENT_REFUNDED');
    expect(actions).toContain('USER_PERMISSIONS_UPDATED');

    // Clean verification query against payment_refunds
    const refundCountRes = await query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM payment_refunds WHERE payment_transaction_id = $1`,
      [firstTxId]
    );
    expect(Number(refundCountRes.rows[0].cnt)).toBe(1);

    // Phase 11: Consultation Rx Prescription Template Persistence & Printable History
    const startRxRes = await app.inject({
      method: 'POST',
      url: `/api/v1/consultations/${testAppointmentId}/start`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(startRxRes.statusCode).toBe(200);

    const saveRxRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/consultations/${testAppointmentId}/prescription`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        prescription: {
          diagnosis: 'Acne Vulgaris Grade II',
          complaints: 'Recurrent facial papules',
          vitalsOrSkinExam: 'Mild comedones',
          medications: [
            {
              medicineName: 'Adapalene 0.1% Gel',
              dosage: 'Pea-sized',
              frequency: '0-0-1',
              duration: '4 Weeks',
              instructions: 'Apply thinly at night + SPF daily',
            },
          ],
          careInstructions: 'Use mild cleanser and SPF 50 daily',
          followUpAfter: 'After 4 weeks',
        },
      },
    });
    expect(saveRxRes.statusCode).toBe(200);
    expect(saveRxRes.json().data.prescription.diagnosis).toBe('Acne Vulgaris Grade II');

    const completeRxRes = await app.inject({
      method: 'POST',
      url: `/api/v1/consultations/${testAppointmentId}/complete`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { overrideDurationMinutes: 12 },
    });
    expect(completeRxRes.statusCode).toBe(200);

    const histRxRes = await app.inject({
      method: 'GET',
      url: `/api/v1/consultations/history?doctorId=${createdDoctorId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(histRxRes.statusCode).toBe(200);
    const savedVisit = histRxRes.json().data.find(
      (r: any) => r.appointment_id === testAppointmentId
    );
    expect(savedVisit).toBeDefined();
    expect(savedVisit.prescription.medications[0].medicineName).toBe('Adapalene 0.1% Gel');
    expect(savedVisit.doctor_reg_no).toBe('KMC-88412');
    expect(savedVisit.clinic_name).toBeTruthy();
  });
});
