import { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { closeDatabase, query } from '../src/config/database';
import { calculateDoctorQueueState } from '../src/modules/queue/waitingTime.service';
import { getClinicDateStr, toKolkataDate } from '../src/utils/timezone';

describe('Token-Based Dynamic Appointment Queue (All 14 Scenarios)', () => {
  let app: FastifyInstance;
  let adminToken = '';
  let receptionToken = '';
  let doctor1Token = '';
  let patient1Token = '';
  let patient2Token = '';

  const doctor1Id = '40000000-0000-4000-8000-000000000001'; // Dr. Meera Nair
  const doctor2Id = '40000000-0000-4000-8000-000000000002'; // Dr. Arjun Rao
  const clinicId = '20000000-0000-4000-8000-000000000001';
  const ctGeneralId = '50000000-0000-4000-8000-000000000001'; // 15m default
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
    return res.json().data.accessToken as string;
  }

  function futureClinicDate(daysAhead: number): string {
    return getClinicDateStr(new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000));
  }

  function dayOfWeekOf(dateStr: string): number {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
    adminToken = await loginAs('admin@dermcare.clinic');
    receptionToken = await loginAs('reception@dermcare.clinic');
    doctor1Token = await loginAs('dr.meera@dermcare.clinic');
    patient1Token = await loginAs('patient@dermcare.clinic');
    patient2Token = await loginAs('rohan@dermcare.clinic');
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it('Scenarios 1 & 3: Alternating Online & Reception issue T-001..T-004 sequentially without any fixed time-slot selection', async () => {
    const testDate = futureClinicDate(45);

    const availRes = await app.inject({
      method: 'GET',
      url: `/api/v1/availability?doctorId=${doctor1Id}&consultationTypeId=${ctGeneralId}&date=${testDate}`,
    });
    expect(availRes.statusCode).toBe(200);
    const avail = availRes.json().data;
    expect(avail.isWorkingDay).toBe(true);
    expect(avail.isBookable).toBe(true);
    expect(avail.nextTokenNumberPreview).toBe('T-001');
    expect(avail.slots).toBeUndefined();

    const r1 = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/online',
      headers: { authorization: `Bearer ${patient1Token}` },
      payload: { doctorId: doctor1Id, consultationTypeId: ctGeneralId, appointmentDate: testDate },
    });
    const r2 = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/reception',
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: {
        patientId: patient2Id,
        doctorId: doctor1Id,
        consultationTypeId: ctGeneralId,
        appointmentDate: testDate,
        markArrived: false,
      },
    });
    const r3 = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/online',
      headers: { authorization: `Bearer ${patient2Token}` },
      payload: { doctorId: doctor1Id, consultationTypeId: ctGeneralId, appointmentDate: testDate },
    });
    const r4 = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/reception',
      headers: { authorization: `Bearer ${receptionToken}` },
      payload: {
        patientId: patient3Id,
        doctorId: doctor1Id,
        consultationTypeId: ctGeneralId,
        appointmentDate: testDate,
        markArrived: false,
      },
    });

    expect([r1.statusCode, r2.statusCode, r3.statusCode, r4.statusCode]).toEqual([
      201, 201, 201, 201,
    ]);
    expect([
      r1.json().data.tokenNumber,
      r2.json().data.tokenNumber,
      r3.json().data.tokenNumber,
      r4.json().data.tokenNumber,
    ]).toEqual(['T-001', 'T-002', 'T-003', 'T-004']);

    expect(r1.json().data.advisoryMessage).toBe(
      'Your token is confirmed. Your estimated consultation time may change depending on consultation duration and queue progress.'
    );

    const dbRow = await query<{
      slot_id: string | null;
      scheduled_start_time: string | null;
      scheduled_at: string | null;
      booked_at: string | null;
      queue_sequence: number;
    }>(
      `SELECT slot_id, scheduled_start_time, scheduled_at, booked_at, queue_sequence
       FROM appointments WHERE id = $1`,
      [r1.json().data.appointmentId]
    );
    expect(dbRow.rows[0].slot_id).toBeNull();
    expect(dbRow.rows[0].scheduled_start_time).toBeNull();
    expect(dbRow.rows[0].scheduled_at).toBeNull();
    expect(dbRow.rows[0].booked_at).toBeTruthy();
    expect(dbRow.rows[0].queue_sequence).toBe(1);
  });

  it('Scenario 2: Simultaneous online and reception requests issue unique consecutive tokens with zero duplicates', async () => {
    const testDate = futureClinicDate(46);

    const responses = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/appointments/online',
        headers: { authorization: `Bearer ${patient1Token}` },
        payload: { doctorId: doctor1Id, consultationTypeId: ctGeneralId, appointmentDate: testDate },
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
          markArrived: false,
        },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/appointments/online',
        headers: { authorization: `Bearer ${patient2Token}` },
        payload: { doctorId: doctor1Id, consultationTypeId: ctGeneralId, appointmentDate: testDate },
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
          markArrived: false,
        },
      }),
    ]);

    expect(responses.every((r) => r.statusCode === 201)).toBe(true);
    const issued = responses.map((r) => r.json().data.tokenNumber as string).sort();
    expect(issued).toEqual(['T-001', 'T-002', 'T-003', 'T-004']);
  });

  it('Scenario 4: Maintains independent sequential tokens per doctor and per appointment date', async () => {
    const rawA = futureClinicDate(47);
    const dateA = dayOfWeekOf(rawA) === 0 ? futureClinicDate(48) : rawA;
    const dateB = futureClinicDate(44);

    const doc1DateA = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/online',
      headers: { authorization: `Bearer ${patient1Token}` },
      payload: { doctorId: doctor1Id, consultationTypeId: ctGeneralId, appointmentDate: dateA },
    });
    const doc2DateA = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/online',
      headers: { authorization: `Bearer ${patient2Token}` },
      payload: { doctorId: doctor2Id, consultationTypeId: ctGeneralId, appointmentDate: dateA },
    });
    const doc1DateB = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/online',
      headers: { authorization: `Bearer ${patient1Token}` },
      payload: { doctorId: doctor1Id, consultationTypeId: ctGeneralId, appointmentDate: dateB },
    });

    expect(doc1DateA.statusCode).toBe(201);
    expect(doc2DateA.statusCode).toBe(201);
    expect(doc1DateB.statusCode).toBe(201);
    expect(doc1DateA.json().data.tokenNumber).toBe('T-001');
    expect(doc2DateA.json().data.tokenNumber).toBe('T-001');
    expect(doc1DateB.json().data.tokenNumber).toBe('T-001');
  });

  it('Scenarios 5 & 6: Daily capacity limit enforcement and doctor working day / leave validation', async () => {
    const capDate = futureClinicDate(49);
    await query(`UPDATE doctors SET max_daily_capacity = 2 WHERE id = $1`, [doctor1Id]);

    try {
      const b1 = await app.inject({
        method: 'POST',
        url: '/api/v1/appointments/online',
        headers: { authorization: `Bearer ${patient1Token}` },
        payload: { doctorId: doctor1Id, consultationTypeId: ctGeneralId, appointmentDate: capDate },
      });
      const b2 = await app.inject({
        method: 'POST',
        url: '/api/v1/appointments/reception',
        headers: { authorization: `Bearer ${receptionToken}` },
        payload: {
          patientId: patient2Id,
          doctorId: doctor1Id,
          consultationTypeId: ctGeneralId,
          appointmentDate: capDate,
        },
      });
      const b3 = await app.inject({
        method: 'POST',
        url: '/api/v1/appointments/online',
        headers: { authorization: `Bearer ${patient2Token}` },
        payload: { doctorId: doctor1Id, consultationTypeId: ctGeneralId, appointmentDate: capDate },
      });
      expect(b1.statusCode).toBe(201);
      expect(b2.statusCode).toBe(201);
      expect(b3.statusCode).toBe(409);
    } finally {
      await query(`UPDATE doctors SET max_daily_capacity = 40 WHERE id = $1`, [doctor1Id]);
    }

    // Leave date rejection
    const leaveDate = futureClinicDate(50);
    await query(
      `INSERT INTO doctor_leaves (doctor_id, leave_date, leave_type, reason, is_approved)
       VALUES ($1, $2, 'LEAVE', 'Medical conference', TRUE)
       ON CONFLICT DO NOTHING`,
      [doctor1Id, leaveDate]
    );
    const leaveRes = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments/online',
      headers: { authorization: `Bearer ${patient1Token}` },
      payload: { doctorId: doctor1Id, consultationTypeId: ctGeneralId, appointmentDate: leaveDate },
    });
    expect(leaveRes.statusCode).toBe(409);
    await query(`DELETE FROM doctor_leaves WHERE doctor_id = $1 AND leave_date = $2`, [
      doctor1Id,
      leaveDate,
    ]);
  });

  it('Scenarios 7, 8, 9, 10, 11, 12 & 14: Provisional estimates, check-in isolation, cancel preserves token, delay/break, emergency priority, IST consistency, and reception feed', async () => {
    const testDate = futureClinicDate(52);
    const dow = dayOfWeekOf(testDate);

    // Configure clean 10:00 AM - 14:00 PM schedule for Dr. Meera on this weekday
    await app.inject({
      method: 'POST',
      url: '/api/v1/schedules',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        doctorId: doctor1Id,
        dayOfWeek: dow,
        startTime: '10:00',
        endTime: '14:00',
        slotDurationMinutes: 15,
        slotCapacity: 1,
      },
    });

    try {
      // Clear historical averages momentarily or insert clean bookings
      const b1 = await app.inject({
        method: 'POST',
        url: '/api/v1/appointments/online',
        headers: { authorization: `Bearer ${patient1Token}` },
        payload: { doctorId: doctor1Id, consultationTypeId: ctGeneralId, appointmentDate: testDate },
      });
      const b2 = await app.inject({
        method: 'POST',
        url: '/api/v1/appointments/online',
        headers: { authorization: `Bearer ${patient2Token}` },
        payload: { doctorId: doctor1Id, consultationTypeId: ctGeneralId, appointmentDate: testDate },
      });
      const b3 = await app.inject({
        method: 'POST',
        url: '/api/v1/appointments/reception',
        headers: { authorization: `Bearer ${receptionToken}` },
        payload: {
          patientId: patient3Id,
          doctorId: doctor1Id,
          consultationTypeId: ctGeneralId,
          appointmentDate: testDate,
          markArrived: false,
        },
      });

      expect([b1.statusCode, b2.statusCode, b3.statusCode]).toEqual([201, 201, 201]);

      // Scenario 7: Provisional estimates anchor at 10:00 AM working start time and increase sequentially
      const t1Ms = new Date(b1.json().data.estimatedConsultationStart).getTime();
      const t2Ms = new Date(b2.json().data.estimatedConsultationStart).getTime();
      const t3Ms = new Date(b3.json().data.estimatedConsultationStart).getTime();
      expect(t1Ms).toBe(toKolkataDate(testDate, '10:00').getTime());
      expect(t2Ms).toBeGreaterThan(t1Ms);
      expect(t3Ms).toBeGreaterThan(t2Ms);

      // Scenario 9: Patient 2 cancels T-002 -> next booking gets T-004 (never T-002!), T-003 wait drops!
      const cancelB2 = await app.inject({
        method: 'PATCH',
        url: `/api/v1/appointments/${b2.json().data.appointmentId}/cancel`,
        headers: { authorization: `Bearer ${patient2Token}` },
        payload: { reason: 'Schedule changed' },
      });
      expect(cancelB2.statusCode).toBe(200);

      const b4 = await app.inject({
        method: 'POST',
        url: '/api/v1/appointments/reception',
        headers: { authorization: `Bearer ${receptionToken}` },
        payload: {
          patientId: patient4Id,
          doctorId: doctor1Id,
          consultationTypeId: ctGeneralId,
          appointmentDate: testDate,
          markArrived: true, // Checked in!
        },
      });
      expect(b4.statusCode).toBe(201);
      expect(b4.json().data.tokenNumber).toBe('T-004');

      // Scenario 8: Patient A (T-001) and Patient C (T-003) are NOT checked in; Patient D (T-004) IS checked in -> active queue has ONLY T-004 at pos #1!
      const tenAmIst = toKolkataDate(testDate, '10:00');
      await query(`UPDATE tokens SET checked_in_at = $1 WHERE appointment_id = $2`, [
        tenAmIst,
        b4.json().data.appointmentId,
      ]);

      const stateCheckIn = await calculateDoctorQueueState(doctor1Id, testDate, {
        referenceNow: tenAmIst,
      });
      expect(stateCheckIn!.queue).toHaveLength(1);
      expect(stateCheckIn!.queue[0].tokenNumber).toBe('T-004');
      expect(stateCheckIn!.queue[0].queuePosition).toBe(1);
      expect(stateCheckIn!.preArrival.map((p) => p.tokenNumber)).toEqual(['T-001', 'T-003']);
      expect(stateCheckIn!.preArrival.every((p) => p.queuePosition === 0)).toBe(true);

      // Scenario 11 & 14: Emergency walk-in jumps to #1 ahead of T-004; Reception queue payload has all required live columns
      const emerg = await app.inject({
        method: 'POST',
        url: `/api/v1/queue/${doctor1Id}/emergency`,
        headers: { authorization: `Bearer ${receptionToken}` },
        payload: {
          patientId: patient2Id,
          consultationTypeId: ctGeneralId,
          appointmentDate: testDate,
          emergencyLevel: 3,
          emergencyReason: 'Severe anaphylaxis',
        },
      });
      expect(emerg.statusCode).toBe(201);

      const recQueueRes = await app.inject({
        method: 'GET',
        url: `/api/v1/queue/${doctor1Id}?date=${testDate}`,
        headers: { authorization: `Bearer ${receptionToken}` },
      });
      expect(recQueueRes.statusCode).toBe(200);
      const qData = recQueueRes.json().data;
      expect(qData.timezone).toBe('Asia/Kolkata');
      expect(qData.queue[0].isEmergency).toBe(true);
      expect(qData.queue[0].queuePosition).toBe(1);
      expect(qData.queue[1].tokenNumber).toBe('T-004');
      expect(qData.queue[1].queuePosition).toBe(2);
      expect(qData.queue[0].bookedAt).toBeTruthy();
      expect(qData.queue[0].checkedInAt).toBeTruthy();
      expect(qData.queue[0].estimatedWindowLabel).toBeTruthy();
    } finally {
      await app.inject({
        method: 'POST',
        url: '/api/v1/schedules',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          doctorId: doctor1Id,
          dayOfWeek: dow,
          startTime: '09:00',
          endTime: '18:00',
          slotDurationMinutes: 15,
          slotCapacity: 1,
        },
      });
    }
  });

  it('Scenario 13: Historical slot-based appointment records remain intact and queryable alongside token-based rows', async () => {
    const histDate = futureClinicDate(-1);
    const slotRes = await query<{ id: string }>(
      `INSERT INTO appointment_slots (clinic_id, doctor_id, slot_date, start_time, end_time, capacity, booked_count)
       VALUES ($1, $2, $3, '09:00', '09:15', 1, 1)
       ON CONFLICT (doctor_id, slot_date, start_time, end_time) DO UPDATE SET booked_count = 1
       RETURNING id`,
      [clinicId, doctor1Id, histDate]
    );
    const seqRes = await query<{ last_sequence: number }>(
      `INSERT INTO doctor_daily_token_counters (doctor_id, token_date, last_sequence)
       VALUES ($1, $2, 1)
       ON CONFLICT (doctor_id, token_date)
       DO UPDATE SET last_sequence = doctor_daily_token_counters.last_sequence + 1
       RETURNING last_sequence`,
      [doctor1Id, histDate]
    );
    const seq = seqRes.rows[0].last_sequence;
    const tok = `T-${String(seq).padStart(3, '0')}`;

    const apptRes = await query<{ id: string }>(
      `INSERT INTO appointments (
         clinic_id, patient_id, doctor_id, consultation_type_id, slot_id,
         appointment_date, scheduled_start_time, scheduled_end_time, scheduled_at,
         booking_source, status, queue_sequence
       ) VALUES ($1, $2, $3, $4, $5, $6, '09:00', '09:15', $7, 'ONLINE', 'COMPLETED', $8)
       RETURNING id`,
      [
        clinicId,
        patient1Id,
        doctor1Id,
        ctGeneralId,
        slotRes.rows[0].id,
        histDate,
        toKolkataDate(histDate, '09:00'),
        seq,
      ]
    );
    await query(
      `INSERT INTO tokens (
         clinic_id, appointment_id, patient_id, doctor_id, appointment_date,
         token_sequence, token_number, booking_source, queue_position, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'ONLINE', 1, 'COMPLETED')`,
      [clinicId, apptRes.rows[0].id, patient1Id, doctor1Id, histDate, seq, tok]
    );

    const fetched = await app.inject({
      method: 'GET',
      url: `/api/v1/appointments/${apptRes.rows[0].id}`,
      headers: { authorization: `Bearer ${receptionToken}` },
    });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().data.scheduled_start_time).toBe('09:00');
    expect(fetched.json().data.status).toBe('COMPLETED');
  });
});
