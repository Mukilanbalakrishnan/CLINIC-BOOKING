import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '../../config/database';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { recordAuditLog } from '../../utils/audit';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { recalculateAndBroadcastDoctorQueue } from '../queue/queue.service';

const medicationItemSchema = z.object({
  medicineName: z.string().trim().max(200),
  dosage: z.string().trim().max(120).optional().default(''),
  frequency: z.string().trim().max(120).optional().default(''),
  duration: z.string().trim().max(120).optional().default(''),
  instructions: z.string().trim().max(300).optional().default(''),
});

const prescriptionSchema = z.object({
  diagnosis: z.string().max(500).optional().default(''),
  complaints: z.string().max(1000).optional().default(''),
  vitalsOrSkinExam: z.string().max(1000).optional().default(''),
  medications: z.array(medicationItemSchema).max(30).optional().default([]),
  careInstructions: z.string().max(2000).optional().default(''),
  followUpAfter: z.string().max(200).optional().default(''),
});

const completeConsultationSchema = z.object({
  clinicalNotes: z.string().max(4000).optional(),
  prescription: prescriptionSchema.optional(),
  overrideDurationMinutes: z.number().min(1).max(300).optional(),
});

export async function consultationsRoutes(fastify: FastifyInstance) {
  fastify.post(
    '/:appointmentId/start',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'DOCTOR', 'RECEPTIONIST')] },
    async (request, reply) => {
      const { appointmentId } = request.params as { appointmentId: string };

      const started = await withTransaction(async (client) => {
        const apptRes = await query<{
          id: string;
          clinic_id: string;
          patient_id: string;
          doctor_id: string;
          consultation_type_id: string;
          appointment_date: string;
          status: string;
          token_id: string;
          token_number: string;
          token_status: string;
        }>(
          `SELECT a.id, a.clinic_id, a.patient_id, a.doctor_id, a.consultation_type_id,
                  to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
                  a.status, t.id AS token_id, t.token_number, t.status AS token_status
           FROM appointments a
           JOIN tokens t ON t.appointment_id = a.id
           WHERE a.id = $1
           FOR UPDATE OF a, t`,
          [appointmentId],
          client
        );
        const appt = apptRes.rows[0];
        if (!appt) throw new NotFoundError('Appointment not found');

        if (request.user!.role === 'DOCTOR' && request.user!.doctorId !== appt.doctor_id) {
          throw new ForbiddenError('Doctors can only start consultations for their own patients');
        }

        if (['COMPLETED', 'CANCELLED', 'NO_SHOW', 'RESCHEDULED'].includes(appt.status)) {
          throw new ConflictError(`Cannot start consultation when appointment status is ${appt.status}`);
        }

        // Lock doctor row to prevent concurrent consultation start races
        await query(`SELECT id FROM doctors WHERE id = $1 FOR UPDATE`, [appt.doctor_id], client);

        const activeRes = await query<{ id: string; appointment_id: string }>(
          `SELECT id, appointment_id FROM consultation_sessions
           WHERE doctor_id = $1 AND completed_at IS NULL LIMIT 1`,
          [appt.doctor_id],
          client
        );
        if (activeRes.rows[0]) {
          throw new ConflictError(
            'Doctor already has an active consultation in progress. Complete it before starting another.'
          );
        }

        const now = new Date();

        // If patient wasn't checked in yet, log arrival transition cleanly
        if (['BOOKED', 'CONFIRMED'].includes(appt.token_status)) {
          await query(
            `INSERT INTO queue_status_history (
               token_id, appointment_id, previous_status, new_status, changed_by_user_id, reason
             ) VALUES ($1, $2, $3, 'ARRIVED', $4, 'Checked in upon consultation start')`,
            [appt.token_id, appt.id, appt.token_status, request.user!.id],
            client
          );
        }

        await query(
          `INSERT INTO queue_status_history (
             token_id, appointment_id, previous_status, new_status, changed_by_user_id, reason
           ) VALUES ($1, $2, $3, 'IN_CONSULTATION', $4, 'Consultation started')`,
          [appt.token_id, appt.id, appt.token_status, request.user!.id],
          client
        );

        await query(
          `UPDATE appointments SET status = 'IN_CONSULTATION', updated_at = NOW() WHERE id = $1`,
          [appt.id],
          client
        );

        await query(
          `UPDATE tokens
           SET status = 'IN_CONSULTATION',
               queue_position = 0,
               checked_in_at = COALESCE(checked_in_at, $1),
               called_at = COALESCE(called_at, $1),
               consultation_started_at = $1,
               updated_at = NOW()
           WHERE id = $2`,
          [now, appt.token_id],
          client
        );

        const sessionRes = await query(
          `INSERT INTO consultation_sessions (
             clinic_id, appointment_id, token_id, doctor_id, patient_id,
             consultation_type_id, started_at, recorded_by_user_id
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING *`,
          [
            appt.clinic_id,
            appt.id,
            appt.token_id,
            appt.doctor_id,
            appt.patient_id,
            appt.consultation_type_id,
            now,
            request.user!.id,
          ],
          client
        );

        await recordAuditLog(
          {
            clinicId: appt.clinic_id,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            action: 'CONSULTATION_STARTED',
            entityType: 'consultation_session',
            entityId: sessionRes.rows[0].id as string,
            details: { appointmentId: appt.id, tokenNumber: appt.token_number },
            ipAddress: request.ip,
          },
          client
        );

        return {
          session: sessionRes.rows[0],
          doctorId: appt.doctor_id,
          appointmentDate: appt.appointment_date,
          tokenNumber: appt.token_number,
        };
      });

      const queueState = await recalculateAndBroadcastDoctorQueue(
        started.doctorId,
        started.appointmentDate
      );

      return reply.status(200).send({
        success: true,
        data: {
          session: started.session,
          tokenNumber: started.tokenNumber,
          queueState,
        },
      });
    }
  );

  fastify.post(
    '/:appointmentId/complete',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'DOCTOR', 'RECEPTIONIST')] },
    async (request, reply) => {
      const { appointmentId } = request.params as { appointmentId: string };
      const body = completeConsultationSchema.parse(request.body || {});

      const completed = await withTransaction(async (client) => {
        const sessionRes = await query<{
          id: string;
          clinic_id: string;
          appointment_id: string;
          token_id: string;
          doctor_id: string;
          started_at: Date;
          completed_at: Date | null;
          appointment_date: string;
          token_number: string;
        }>(
          `SELECT cs.id, cs.clinic_id, cs.appointment_id, cs.token_id, cs.doctor_id,
                  cs.started_at, cs.completed_at,
                  to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
                  t.token_number
           FROM consultation_sessions cs
           JOIN appointments a ON a.id = cs.appointment_id
           JOIN tokens t ON t.id = cs.token_id
           WHERE cs.appointment_id = $1
           FOR UPDATE OF cs`,
          [appointmentId],
          client
        );

        const session = sessionRes.rows[0];
        if (!session) throw new NotFoundError('Active consultation session not found for this appointment');
        if (session.completed_at) {
          throw new ConflictError('Consultation session has already been completed');
        }

        if (request.user!.role === 'DOCTOR' && request.user!.doctorId !== session.doctor_id) {
          throw new ForbiddenError('Doctors can only complete their own consultations');
        }

        const now = new Date();
        const elapsedMinutes = Math.max(
          1,
          Number(((now.getTime() - new Date(session.started_at).getTime()) / 60000).toFixed(2))
        );
        const actualDurationMinutes = body.overrideDurationMinutes ?? elapsedMinutes;

        const updatedSession = await query(
          `UPDATE consultation_sessions
           SET completed_at = $1,
               actual_duration_minutes = $2,
               clinical_notes = COALESCE($3, clinical_notes),
               prescription = COALESCE($4::jsonb, prescription),
               recorded_by_user_id = $5,
               updated_at = NOW()
           WHERE id = $6
           RETURNING *`,
          [
            now,
            actualDurationMinutes,
            body.clinicalNotes ?? null,
            body.prescription ? JSON.stringify(body.prescription) : null,
            request.user!.id,
            session.id,
          ],
          client
        );

        await query(
          `UPDATE appointments SET status = 'COMPLETED', updated_at = NOW() WHERE id = $1`,
          [session.appointment_id],
          client
        );

        await query(
          `UPDATE tokens
           SET status = 'COMPLETED', consultation_completed_at = $1, updated_at = NOW()
           WHERE id = $2`,
          [now, session.token_id],
          client
        );

        await query(
          `INSERT INTO queue_status_history (
             token_id, appointment_id, previous_status, new_status, changed_by_user_id, reason, metadata
           ) VALUES ($1, $2, 'IN_CONSULTATION', 'COMPLETED', $3, 'Consultation completed', $4::jsonb)`,
          [
            session.token_id,
            session.appointment_id,
            request.user!.id,
            JSON.stringify({ actualDurationMinutes }),
          ],
          client
        );

        await recordAuditLog(
          {
            clinicId: session.clinic_id,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            action: 'CONSULTATION_COMPLETED',
            entityType: 'consultation_session',
            entityId: session.id,
            details: {
              appointmentId: session.appointment_id,
              tokenNumber: session.token_number,
              actualDurationMinutes,
            },
            ipAddress: request.ip,
          },
          client
        );

        return {
          session: updatedSession.rows[0],
          doctorId: session.doctor_id,
          appointmentDate: session.appointment_date,
          actualDurationMinutes,
        };
      });

      const queueState = await recalculateAndBroadcastDoctorQueue(
        completed.doctorId,
        completed.appointmentDate
      );

      return reply.send({
        success: true,
        data: {
          session: completed.session,
          actualDurationMinutes: completed.actualDurationMinutes,
          queueState,
        },
      });
    }
  );

  // Save or update structured prescription (before or after completing consultation)
  fastify.patch(
    '/:appointmentId/prescription',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'DOCTOR')] },
    async (request, reply) => {
      const { appointmentId } = request.params as { appointmentId: string };
      const body = z
        .object({
          prescription: prescriptionSchema,
          clinicalNotes: z.string().max(4000).optional(),
        })
        .parse(request.body);

      const res = await query<{
        id: string;
        clinic_id: string;
        doctor_id: string;
      }>(`SELECT id, clinic_id, doctor_id FROM consultation_sessions WHERE appointment_id = $1 LIMIT 1`, [
        appointmentId,
      ]);
      const session = res.rows[0];
      if (!session) {
        throw new NotFoundError('Consultation session not found. Start consultation first.');
      }
      if (request.user!.role === 'DOCTOR' && request.user!.doctorId !== session.doctor_id) {
        throw new ForbiddenError('Doctors can only update prescriptions for their own patients');
      }

      const updated = await query(
        `UPDATE consultation_sessions
         SET prescription = $1::jsonb,
             clinical_notes = COALESCE($2, clinical_notes),
             updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [JSON.stringify(body.prescription), body.clinicalNotes ?? null, session.id]
      );

      await recordAuditLog({
        clinicId: session.clinic_id,
        actorUserId: request.user!.id,
        actorRole: request.user!.role,
        module: 'consultations',
        action: 'PRESCRIPTION_SAVED',
        entityType: 'consultation_session',
        entityId: session.id,
        details: {
          appointmentId,
          medicationCount: body.prescription.medications.filter((m) => m.medicineName.trim()).length,
        },
        ipAddress: request.ip,
      });

      return reply.send({ success: true, data: updated.rows[0] });
    }
  );

  fastify.get(
    '/history',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'DOCTOR', 'RECEPTIONIST')] },
    async (request, reply) => {
      const q = request.query as {
        doctorId?: string;
        from?: string;
        to?: string;
        limit?: string;
      };
      const limit = Math.min(100, Math.max(1, Number(q.limit || 40)));
      const params: unknown[] = [];
      const conditions: string[] = ['cs.completed_at IS NOT NULL'];

      if (request.user!.role === 'DOCTOR' && request.user!.doctorId) {
        params.push(request.user!.doctorId);
        conditions.push(`cs.doctor_id = $${params.length}`);
      } else if (q.doctorId) {
        params.push(q.doctorId);
        conditions.push(`cs.doctor_id = $${params.length}`);
      }

      if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId) {
        params.push(request.user!.clinicId);
        conditions.push(`cs.clinic_id = $${params.length}`);
      }

      if (q.from) {
        params.push(q.from);
        conditions.push(`a.appointment_date >= $${params.length}`);
      }
      if (q.to) {
        params.push(q.to);
        conditions.push(`a.appointment_date <= $${params.length}`);
      }

      params.push(limit);
      const res = await query(
        `SELECT cs.*,
                to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
                to_char(a.scheduled_start_time, 'HH24:MI') AS scheduled_start_time,
                a.booking_source,
                t.token_number,
                c.name AS clinic_name,
                c.address AS clinic_address,
                c.city AS clinic_city,
                c.phone AS clinic_phone,
                p.full_name AS patient_name,
                p.patient_code,
                p.phone AS patient_phone,
                p.gender AS patient_gender,
                d.full_name AS doctor_name,
                d.specialization AS doctor_specialization,
                d.qualification AS doctor_qualification,
                d.medical_registration_number AS doctor_reg_no,
                ct.name AS consultation_type_name,
                ct.estimated_duration_minutes
         FROM consultation_sessions cs
         JOIN clinics c ON c.id = cs.clinic_id
         JOIN appointments a ON a.id = cs.appointment_id
         JOIN tokens t ON t.id = cs.token_id
         JOIN patients p ON p.id = cs.patient_id
         JOIN doctors d ON d.id = cs.doctor_id
         JOIN consultation_types ct ON ct.id = cs.consultation_type_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY cs.completed_at DESC
         LIMIT $${params.length}`,
        params
      );

      return reply.send({ success: true, data: res.rows });
    }
  );
}
