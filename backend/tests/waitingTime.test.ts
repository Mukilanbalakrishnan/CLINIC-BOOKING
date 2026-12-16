import { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { closeDatabase, query } from '../src/config/database';
import { calculateDoctorQueueState } from '../src/modules/queue/waitingTime.service';
import { getClinicDateStr, toKolkataDate } from '../src/utils/timezone';

describe('Token-Based Queue Dynamic Consultation Time Estimation (Asia/Kolkata)', () => {
  let app: FastifyInstance;
  let receptionToken = '';
  let doctor1Token = '';

  const doctor1Id = '40000000-0000-4000-8000-000000000001'; // Dr. Meera Nair (break 13:00-13:45)
  const ctGeneralId = '50000000-0000-4000-8000-000000000001';
  const patient1Id = '60000000-0000-4000-8000-000000000001';
  const patient2Id = '60000000-0000-4000-8000-000000000002';
  const patient3Id = '60000000-0000-4000-8000-000000000003';

  async function loginAs(email: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password: 'Clinic@2026!' },
    });
    expect(res.statusCode).toBe(200);
    return res.json().data.accessToken as string;
  }

  function futureClinicDate(daysAhead: number): string {
    return getClinicDateStr(new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000));
  }

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
    receptionToken = await loginAs('reception@dermcare.clinic');
    doctor1Token = await loginAs('dr.meera@dermcare.clinic');
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it('Case 1 & 2: Token check-in at 9:00 AM vs 2:55 PM keeps booked_at, checked_in_at, and valid Asia/Kolkata estimate without fixed scheduled_at', async () => {
    const testDate = futureClinicDate(30);

    const bookRes = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/reception',
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: {
        patientId: patient1Id,
        doctorId: doctor1Id,
        consultationTypeId: ctGeneralId,
        appointmentDate: testDate,
        markArrived: false,
      },
    });
    expect(bookRes.statusCode).toBe(201);
    const apptId = bookRes.json().data.appointmentId as string;

    await app.inject({
      method: 'POST',
      url: `/api/v1/queue/${doctor1Id}/check-in`,
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: { appointmentId: apptId },
    });

    const nineAmIst = toKolkataDate(testDate, '09:00');
    await query(`UPDATE tokens SET checked_in_at = $1 WHERE appointment_id = $2`, [
      nineAmIst,
      apptId,
    ]);

    const stateAt9Am = await calculateDoctorQueueState(doctor1Id, testDate, {
      referenceNow: nineAmIst,
    });
    expect(stateAt9Am).not.toBeNull();
    expect(stateAt9Am!.queue).toHaveLength(1);
    const entry9Am = stateAt9Am!.queue[0];
    expect(entry9Am.scheduledAt).toBeNull();
    expect(entry9Am.bookedAt).toBeTruthy();
    expect(entry9Am.checkedInTimeLabel).toBe('09:00 AM');
    expect(entry9Am.estimatedWaitMinMinutes).toBe(0);
    expect(new Date(entry9Am.estimatedConsultationAt).getTime()).toBeGreaterThanOrEqual(
      nineAmIst.getTime()
    );

    const twoFiftyFivePmIst = toKolkataDate(testDate, '14:55');
    await query(`UPDATE tokens SET checked_in_at = $1 WHERE appointment_id = $2`, [
      twoFiftyFivePmIst,
      apptId,
    ]);

    const stateAt255Pm = await calculateDoctorQueueState(doctor1Id, testDate, {
      referenceNow: twoFiftyFivePmIst,
      persistQueuePositions: true,
    });
    expect(stateAt255Pm!.queue).toHaveLength(1);
    const entry255Pm = stateAt255Pm!.queue[0];
    expect(entry255Pm.scheduledAt).toBeNull();
    expect(entry255Pm.checkedInTimeLabel).toBe('02:55 PM');
    expect(entry255Pm.estimatedWaitMinMinutes).toBe(0);
    expect(new Date(entry255Pm.estimatedConsultationAt).getTime()).toBeGreaterThanOrEqual(
      twoFiftyFivePmIst.getTime()
    );
    expect(entry255Pm.estimatedWindowLabel.startsWith('02:55 PM')).toBe(true);
  });

  it('Case 3..8: Pre-arrival isolation, active consultation remaining duration, early completion, and break avoidance', async () => {
    const testDate = futureClinicDate(31);

    const [r1, r2, r3] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/appointments/reception',
        headers: { authorization: `Bearer ${receptionToken}` },
        payload: {
          patientId: patient1Id,
          doctorId: doctor1Id,
          consultationTypeId: ctGeneralId,
          appointmentDate: testDate,
          markArrived: true,
        },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/appointments/reception',
        headers: { authorization: `Bearer ${receptionToken}` },
        payload: {
          patientId: patient2Id,
          doctorId: doctor1Id,
          consultationTypeId: ctGeneralId,
          appointmentDate: testDate,
          markArrived: true,
        },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/appointments/reception',
        headers: { authorization: `Bearer ${receptionToken}` },
        payload: {
          patientId: patient3Id,
          doctorId: doctor1Id,
          consultationTypeId: ctGeneralId,
          appointmentDate: testDate,
          markArrived: false, // Pre-arrival
        },
      }),
    ]);

    expect(r1.statusCode).toBe(201);
    expect(r2.statusCode).toBe(201);
    expect(r3.statusCode).toBe(201);

    const appt1 = r1.json().data.appointmentId as string;
    const appt2 = r2.json().data.appointmentId as string;
    const appt3 = r3.json().data.appointmentId as string;

    const tenAm = toKolkataDate(testDate, '10:00');
    const ten01 = toKolkataDate(testDate, '10:01');
    await query(`UPDATE tokens SET checked_in_at = $1 WHERE appointment_id = $2`, [tenAm, appt1]);
    await query(`UPDATE tokens SET checked_in_at = $1 WHERE appointment_id = $2`, [ten01, appt2]);

    const stateBeforeConsult = await calculateDoctorQueueState(doctor1Id, testDate, {
      referenceNow: tenAm,
    });
    expect(stateBeforeConsult!.queue.map((q) => q.appointmentId)).toEqual([appt1, appt2]);
    expect(stateBeforeConsult!.preArrival.map((q) => q.appointmentId)).toEqual([appt3]);
    expect(stateBeforeConsult!.preArrival[0].checkedInAt).toBeNull();
    expect(stateBeforeConsult!.preArrival[0].queuePosition).toBe(0);
    expect(stateBeforeConsult!.queue[0].estimatedWaitMinMinutes).toBe(0);
    expect(stateBeforeConsult!.queue[1].estimatedWaitMinMinutes).toBeGreaterThan(5);

    const startRes = await app.inject({
      method: 'POST',
      url: `/api/v1/consultations/${appt1}/start`,
      headers: { authorization: `Bearer ${doctor1Token}` },
    });
    expect(startRes.statusCode).toBe(200);

    const ten05 = toKolkataDate(testDate, '10:05');
    await query(
      `UPDATE consultation_sessions SET started_at = $1 WHERE appointment_id = $2`,
      [tenAm, appt1]
    );
    await query(
      `UPDATE tokens SET consultation_started_at = $1 WHERE appointment_id = $2`,
      [tenAm, appt1]
    );

    const stateDuringConsult = await calculateDoctorQueueState(doctor1Id, testDate, {
      referenceNow: ten05,
    });
    expect(stateDuringConsult!.currentConsultation?.appointmentId).toBe(appt1);
    expect(stateDuringConsult!.queue[0].estimatedWaitMinMinutes).toBeGreaterThan(0);

    // Early completion frees Patient 2 immediately since there is no rigid fixed 10:15 slot lock!
    const completeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/consultations/${appt1}/complete`,
      headers: { authorization: `Bearer ${doctor1Token}` },
      payload: { overrideDurationMinutes: 5 },
    });
    expect(completeRes.statusCode).toBe(200);

    const stateAfterEarlyComplete = await calculateDoctorQueueState(doctor1Id, testDate, {
      referenceNow: ten05,
    });
    expect(stateAfterEarlyComplete!.currentConsultation).toBeNull();
    expect(stateAfterEarlyComplete!.queue[0].appointmentId).toBe(appt2);
    expect(stateAfterEarlyComplete!.queue[0].estimatedWaitMinMinutes).toBe(0);

    // During Doctor Lunch Break (13:00-13:45), wait time clears the break
    const oneFifteenPm = toKolkataDate(testDate, '13:15');
    await query(`UPDATE tokens SET checked_in_at = $1 WHERE appointment_id = $2`, [
      oneFifteenPm,
      appt2,
    ]);
    const stateDuringBreak = await calculateDoctorQueueState(doctor1Id, testDate, {
      referenceNow: oneFifteenPm,
    });
    expect(stateDuringBreak!.queue[0].estimatedWaitMinMinutes).toBeGreaterThanOrEqual(25);
    expect(
      new Date(stateDuringBreak!.queue[0].estimatedConsultationAt).getTime()
    ).toBeGreaterThanOrEqual(toKolkataDate(testDate, '13:40').getTime());
  });
});
