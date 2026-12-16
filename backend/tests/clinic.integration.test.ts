import { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { closeDatabase, query } from '../src/config/database';

function getFutureDateStr(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

describe('Clinic Appointment & Smart Queue Integration + Concurrency Suite', () => {
  let app: FastifyInstance;
  let adminToken = '';
  let receptionToken = '';
  let doctor1Token = '';
  let patient1Token = '';
  let patient2Token = '';

  const doctor1Id = '40000000-0000-4000-8000-000000000001'; // Dr. Meera Nair (works all 7 days)
  const ctGeneralId = '50000000-0000-4000-8000-000000000001'; // capacity 2, 15m
  const ctSkinExamId = '50000000-0000-4000-8000-000000000002'; // capacity 1, 20m
  const ctFollowUpId = '50000000-0000-4000-8000-000000000003'; // capacity 3, 10m
  const patient1Id = '60000000-0000-4000-8000-000000000001';
  const patient2Id = '60000000-0000-4000-8000-000000000002';
  const patient3Id = '60000000-0000-4000-8000-000000000003';
  const patient4Id = '60000000-0000-4000-8000-000000000004';

  async function loginAs(email: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password: 'Clinic@2026!' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    return body.data;
  }

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();

    adminToken = (await loginAs('admin@dermcare.clinic')).accessToken;
    receptionToken = (await loginAs('reception@dermcare.clinic')).accessToken;
    doctor1Token = (await loginAs('dr.meera@dermcare.clinic')).accessToken;
    patient1Token = (await loginAs('patient@dermcare.clinic')).accessToken;
    patient2Token = (await loginAs('rohan@dermcare.clinic')).accessToken;
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it('Scenario 1: Online vs Reception concurrent bookings issue distinct sequential tokens without fixed slots', async () => {
    const testDate = getFutureDateStr(10);

    const [onlineRes, receptionRes] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/appointments/online',
        headers: { authorization: `Bearer ${patient1Token}` },
        payload: {
          doctorId: doctor1Id,
          consultationTypeId: ctSkinExamId,
          appointmentDate: testDate,
        },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/appointments/reception',
        headers: { authorization: `Bearer ${receptionToken}` },
        payload: {
          patientId: patient2Id,
          doctorId: doctor1Id,
          consultationTypeId: ctSkinExamId,
          appointmentDate: testDate,
          markArrived: false,
        },
      }),
    ]);

    expect(onlineRes.statusCode).toBe(201);
    expect(receptionRes.statusCode).toBe(201);
    const tokens = [
      onlineRes.json().data.tokenNumber,
      receptionRes.json().data.tokenNumber,
    ].sort();
    expect(tokens).toEqual(['T-001', 'T-002']);
  });

  it('Scenario 2: Simultaneous requests honor max_daily_capacity and prevent duplicate tokens', async () => {
    const testDate = getFutureDateStr(11);

    await query(`UPDATE doctors SET max_daily_capacity = 3 WHERE id = $1`, [doctor1Id]);

    try {
      const responses = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/appointments/online',
          headers: { authorization: `Bearer ${patient1Token}` },
          payload: {
            doctorId: doctor1Id,
            consultationTypeId: ctFollowUpId,
            appointmentDate: testDate,
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/appointments/online',
          headers: { authorization: `Bearer ${patient2Token}` },
          payload: {
            doctorId: doctor1Id,
            consultationTypeId: ctFollowUpId,
            appointmentDate: testDate,
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/appointments/reception',
          headers: { authorization: `Bearer ${receptionToken}` },
          payload: {
            patientId: patient3Id,
            doctorId: doctor1Id,
            consultationTypeId: ctFollowUpId,
            appointmentDate: testDate,
            markArrived: false,
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/appointments/reception',
          headers: { authorization: `Bearer ${receptionToken}` },
          payload: {
            patientId: patient4Id,
            doctorId: doctor1Id,
            consultationTypeId: ctFollowUpId,
            appointmentDate: testDate,
            markArrived: false,
          },
        }),
      ]);

      const created = responses.filter((r) => r.statusCode === 201);
      const conflicts = responses.filter((r) => r.statusCode === 409);
      expect(created).toHaveLength(3);
      expect(conflicts).toHaveLength(1);
      const tokenNums = created.map((r) => r.json().data.tokenNumber).sort();
      expect(tokenNums).toEqual(['T-001', 'T-002', 'T-003']);
    } finally {
      await query(`UPDATE doctors SET max_daily_capacity = 40 WHERE id = $1`, [doctor1Id]);
    }
  });

  it('Scenario 5: Cancelling a booking releases capacity and never reuses cancelled token numbers', async () => {
    const testDate = getFutureDateStr(12);

    await query(`UPDATE doctors SET max_daily_capacity = 1 WHERE id = $1`, [doctor1Id]);

    try {
      const first = await app.inject({
        method: 'POST',
        url: '/api/v1/appointments/online',
        headers: { authorization: `Bearer ${patient1Token}` },
        payload: {
          doctorId: doctor1Id,
          consultationTypeId: ctSkinExamId,
          appointmentDate: testDate,
        },
      });
      expect(first.statusCode).toBe(201);
      const firstData = first.json().data;
      expect(firstData.tokenNumber).toBe('T-001');

      // Second booking blocked due to daily cap 1
      const blocked = await app.inject({
        method: 'POST',
        url: '/api/v1/appointments/reception',
        headers: { authorization: `Bearer ${receptionToken}` },
        payload: {
          patientId: patient2Id,
          doctorId: doctor1Id,
          consultationTypeId: ctSkinExamId,
          appointmentDate: testDate,
        },
      });
      expect(blocked.statusCode).toBe(409);

      // Cancel first appointment
      const cancelRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/appointments/${firstData.appointmentId}/cancel`,
        headers: { authorization: `Bearer ${patient1Token}` },
        payload: { reason: 'Unable to travel' },
      });
      expect(cancelRes.statusCode).toBe(200);

      // Rebooking now succeeds with a NEW token number T-002 (never reuses T-001)
      const rebooked = await app.inject({
        method: 'POST',
        url: '/api/v1/appointments/reception',
        headers: { authorization: `Bearer ${receptionToken}` },
        payload: {
          patientId: patient2Id,
          doctorId: doctor1Id,
          consultationTypeId: ctSkinExamId,
          appointmentDate: testDate,
        },
      });
      expect(rebooked.statusCode).toBe(201);
      expect(rebooked.json().data.tokenNumber).toBe('T-002');
    } finally {
      await query(`UPDATE doctors SET max_daily_capacity = 40 WHERE id = $1`, [doctor1Id]);
    }
  });

  it('Scenario 3, 4, 6, 7, 8 & 9: Live queue concurrency, dynamic wait estimates, breaks, no-show, emergency, and single-session lock', async () => {
    const testDate = getFutureDateStr(13);

    // Scenario 9: Multiple receptionists simultaneously add walk-in patients
    const [walkInA, walkInB, walkInC] = await Promise.all([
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
          markArrived: true,
        },
      }),
    ]);

    expect(walkInA.statusCode).toBe(201);
    expect(walkInB.statusCode).toBe(201);
    expect(walkInC.statusCode).toBe(201);

    const apptA = walkInA.json().data.appointmentId;
    const apptB = walkInB.json().data.appointmentId;
    const apptC = walkInC.json().data.appointmentId;

    const tokens = [
      walkInA.json().data.tokenNumber,
      walkInB.json().data.tokenNumber,
      walkInC.json().data.tokenNumber,
    ];
    expect(new Set(tokens).size).toBe(3);

    // Start consultation for Walk-in A
    const startA = await app.inject({
      method: 'POST',
      url: `/api/v1/consultations/${apptA}/start`,
      headers: { authorization: `Bearer ${doctor1Token}` },
    });
    expect(startA.statusCode).toBe(200);

    // Prevent two patients from simultaneously occupying the same doctor's consultation session
    const concurrentStartB = await app.inject({
      method: 'POST',
      url: `/api/v1/consultations/${apptB}/start`,
      headers: { authorization: `Bearer ${doctor1Token}` },
    });
    expect(concurrentStartB.statusCode).toBe(409);

    // Baseline estimate for apptC
    const estBefore = await app.inject({
      method: 'GET',
      url: `/api/v1/queue/${doctor1Id}/estimate?date=${testDate}&appointmentId=${apptC}`,
      headers: { authorization: `Bearer ${receptionToken}` },
    });
    expect(estBefore.statusCode).toBe(200);
    const waitBeforeMin = estBefore.json().data.estimatedWaitMinMinutes;

    // Scenario 3: Simulate consultation A taking longer than expected
    await query(
      `UPDATE consultation_sessions SET started_at = NOW() - INTERVAL '22 minutes' WHERE appointment_id = $1`,
      [apptA]
    );
    await query(
      `UPDATE tokens SET consultation_started_at = NOW() - INTERVAL '22 minutes' WHERE appointment_id = $1`,
      [apptA]
    );
    const recalcLong = await app.inject({
      method: 'POST',
      url: `/api/v1/queue/${doctor1Id}/recalculate?date=${testDate}`,
      headers: { authorization: `Bearer ${receptionToken}` },
    });
    expect(recalcLong.statusCode).toBe(200);

    // Scenario 4: Doctor completes consultation A early/now -> apptC wait updates cleanly
    const completeA = await app.inject({
      method: 'POST',
      url: `/api/v1/consultations/${apptA}/complete`,
      headers: { authorization: `Bearer ${doctor1Token}` },
      payload: { clinicalNotes: 'Completed ahead of schedule', overrideDurationMinutes: 8 },
    });
    expect(completeA.statusCode).toBe(200);

    const estAfterComplete = await app.inject({
      method: 'GET',
      url: `/api/v1/queue/${doctor1Id}/estimate?date=${testDate}&appointmentId=${apptC}`,
      headers: { authorization: `Bearer ${receptionToken}` },
    });
    expect(estAfterComplete.json().data.estimatedWaitMinMinutes).toBeLessThanOrEqual(waitBeforeMin);

    // Scenario 8: Emergency patient enters the queue -> jumps ahead of waiting patients
    const emergRes = await app.inject({
      method: 'POST',
      url: `/api/v1/queue/${doctor1Id}/emergency`,
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: {
        patientId: patient4Id,
        consultationTypeId: ctGeneralId,
        appointmentDate: testDate,
        emergencyLevel: 3,
        emergencyReason: 'Severe acute allergic urticaria',
      },
    });
    expect(emergRes.statusCode).toBe(201);
    const emergApptId = emergRes.json().data.appointmentId;

    const queueAfterEmerg = await app.inject({
      method: 'GET',
      url: `/api/v1/queue/${doctor1Id}?date=${testDate}`,
      headers: { authorization: `Bearer ${receptionToken}` },
    });
    expect(queueAfterEmerg.json().data.queue[0].appointmentId).toBe(emergApptId);
    expect(queueAfterEmerg.json().data.queue[0].isEmergency).toBe(true);

    // Scenario 7: Mark earlier waiting patient (of apptB/apptC) as NO_SHOW -> wait for remaining patient decreases
    const waitingCandidates = queueAfterEmerg
      .json()
      .data.queue.filter(
        (q: { appointmentId: string }) => q.appointmentId === apptB || q.appointmentId === apptC
      )
      .sort((a: { queuePosition: number }, b: { queuePosition: number }) => a.queuePosition - b.queuePosition);
    const noShowTargetId = waitingCandidates[0].appointmentId;
    const trackedAfterId = waitingCandidates[1].appointmentId;
    const estBeforeNoShow = waitingCandidates[1].estimatedWaitMinMinutes;

    const noShowRes = await app.inject({
      method: 'POST',
      url: `/api/v1/queue/${doctor1Id}/no-show`,
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: { appointmentId: noShowTargetId, reason: 'No response at counter' },
    });
    expect(noShowRes.statusCode).toBe(200);

    const queueAfterNoShow = noShowRes.json().data.queueState.queue;
    const estAfterNoShow = queueAfterNoShow.find(
      (q: { appointmentId: string }) => q.appointmentId === trackedAfterId
    ).estimatedWaitMinMinutes;
    expect(estAfterNoShow).toBeLessThan(estBeforeNoShow);

    // Scenario 6: Doctor pauses availability
    const pauseRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/doctors/${doctor1Id}/availability-status`,
      headers: { authorization: `Bearer ${doctor1Token}` },
      payload: { availabilityStatus: 'PAUSED', reason: 'Short clinical break', date: testDate },
    });
    expect(pauseRes.statusCode).toBe(200);

    const queuePaused = await app.inject({
      method: 'GET',
      url: `/api/v1/queue/${doctor1Id}?date=${testDate}`,
      headers: { authorization: `Bearer ${receptionToken}` },
    });
    expect(queuePaused.json().data.doctorAvailabilityStatus).toBe('PAUSED');

    // Resume availability cleanly
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/doctors/${doctor1Id}/availability-status`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { availabilityStatus: 'AVAILABLE', date: testDate },
    });

    // Verify token-based record has booked_at & null fixed scheduled_start_time
    const apptCRecord = await app.inject({
      method: 'GET',
      url: `/api/v1/appointments/${apptC}`,
      headers: { authorization: `Bearer ${receptionToken}` },
    });
    expect(apptCRecord.json().data.scheduled_start_time).toBeNull();
    expect(apptCRecord.json().data.booked_at).toBeTruthy();
  });

  it('Scenario 10: Unauthorized patient attempting to view another patient’s booking or profile is denied (403)', async () => {
    const testDate = getFutureDateStr(15);
    const p1Appt = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/online',
      headers: { authorization: `Bearer ${patient1Token}` },
      payload: {
        doctorId: doctor1Id,
        consultationTypeId: ctGeneralId,
        appointmentDate: testDate,
      },
    });
    expect(p1Appt.statusCode).toBe(201);
    const p1ApptId = p1Appt.json().data.appointmentId;

    // Patient 2 tries to view Patient 1's appointment
    const deniedAppt = await app.inject({
      method: 'GET',
      url: `/api/v1/appointments/${p1ApptId}`,
      headers: { authorization: `Bearer ${patient2Token}` },
    });
    expect(deniedAppt.statusCode).toBe(403);

    // Patient 2 tries to view Patient 1's profile
    const deniedProfile = await app.inject({
      method: 'GET',
      url: `/api/v1/patients/${patient1Id}`,
      headers: { authorization: `Bearer ${patient2Token}` },
    });
    expect(deniedProfile.statusCode).toBe(403);

    // Patient 2 tries to cancel Patient 1's appointment
    const deniedCancel = await app.inject({
      method: 'PATCH',
      url: `/api/v1/appointments/${p1ApptId}/cancel`,
      headers: { authorization: `Bearer ${patient2Token}` },
      payload: {},
    });
    expect(deniedCancel.statusCode).toBe(403);
  });

  it('Auth refresh rotation, queue reschedule, availability forecast, and analytics endpoints work end-to-end', async () => {
    // 1. Refresh token rotation & reuse detection
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'patient@dermcare.clinic', password: 'Clinic@2026!' },
    });
    const { refreshToken } = loginRes.json().data;

    const refreshed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken },
    });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json().data.refreshToken).not.toBe(refreshToken);

    // Reusing old refresh token must fail
    const reused = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken },
    });
    expect(reused.statusCode).toBe(401);

    // 2. Availability returns queue forecast & break schedule without slot grid
    const futureDate = getFutureDateStr(20);
    const availRes = await app.inject({
      method: 'GET',
      url: `/api/v1/availability?doctorId=${doctor1Id}&consultationTypeId=${ctGeneralId}&date=${futureDate}`,
    });
    expect(availRes.statusCode).toBe(200);
    const availData = availRes.json().data;
    expect(availData.isWorkingDay).toBe(true);
    expect(availData.isBookable).toBe(true);
    expect(availData.slots).toBeUndefined();
    expect(Array.isArray(availData.breaks)).toBe(true);
    expect(availData.breaks.length).toBeGreaterThan(0);

    // 3. Token reschedule issues a new token without fixed slot selection
    const freshLogin = await loginAs('patient@dermcare.clinic');
    const bookRes = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/online',
      headers: { authorization: `Bearer ${freshLogin.accessToken}` },
      payload: {
        doctorId: doctor1Id,
        consultationTypeId: ctSkinExamId,
        appointmentDate: futureDate,
      },
    });
    expect(bookRes.statusCode).toBe(201);
    const oldApptId = bookRes.json().data.appointmentId;
    const oldToken = bookRes.json().data.tokenNumber;

    const nextDate = getFutureDateStr(21);
    const reschedRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/appointments/${oldApptId}/reschedule`,
      headers: { authorization: `Bearer ${freshLogin.accessToken}` },
      payload: { newDate: nextDate, reason: 'Moving to next day' },
    });
    expect(reschedRes.statusCode).toBe(200);
    expect(reschedRes.json().data.newDate).toBe(nextDate);
    expect(reschedRes.json().data.newTokenNumber).toBeTruthy();

    // Verify original appointment marked RESCHEDULED and never deleted
    const oldApptRow = await query<{ status: string }>(
      `SELECT status FROM appointments WHERE id = $1`,
      [oldApptId]
    );
    expect(oldApptRow.rows[0].status).toBe('RESCHEDULED');
    expect(oldToken).toBe('T-001');

    // 4. Analytics dashboard returns structured metrics
    const analyticsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/dashboard',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(analyticsRes.statusCode).toBe(200);
    expect(analyticsRes.json().data.summary).toBeDefined();
    expect(analyticsRes.json().data.doctorPerformance.length).toBeGreaterThanOrEqual(3);
  });
});
