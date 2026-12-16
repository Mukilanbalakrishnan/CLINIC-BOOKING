import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '../../config/database';
import { authenticate } from '../../middleware/auth';
import { authorizePermission, hasUserPermission } from '../../middleware/permissions';
import { recordAuditLog } from '../../utils/audit';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors';
import { getClinicDateStr } from '../../utils/timezone';

const paymentMethodEnum = z.enum(['CASH', 'UPI', 'CARD', 'ONLINE_GATEWAY', 'OTHER']);

const recordPaymentSchema = z.object({
  appointmentId: z.string().uuid(),
  consultationFee: z.number().min(0).optional(),
  discountAmount: z.number().min(0).default(0),
  taxAmount: z.number().min(0).default(0),
  amountPaid: z.number().positive(),
  paymentMethod: paymentMethodEnum,
  transactionReference: z.string().trim().max(120).optional().or(z.literal('')),
  idempotencyKey: z.string().trim().max(120).optional().or(z.literal('')),
  notes: z.string().max(500).optional(),
});

const updatePaymentSchema = z.object({
  paymentMethod: paymentMethodEnum.optional(),
  transactionReference: z.string().trim().max(120).optional().or(z.literal('')),
  notes: z.string().max(500).optional(),
});

const refundSchema = z.object({
  refundAmount: z.number().positive(),
  refundMethod: paymentMethodEnum,
  refundReference: z.string().trim().max(120).optional().or(z.literal('')),
  reason: z.string().trim().min(3).max(500),
});

export async function paymentsRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/',
    { preHandler: [authenticate, authorizePermission('payments', 'view')] },
    async (request, reply) => {
      const q = request.query as {
        from?: string;
        to?: string;
        doctorId?: string;
        patientId?: string;
        paymentMethod?: string;
        paymentStatus?: string;
        recordedByUserId?: string;
        search?: string;
        page?: string;
        limit?: string;
      };

      const page = Math.max(1, Number(q.page || 1));
      const limit = Math.min(100, Math.max(1, Number(q.limit || 25)));
      const offset = (page - 1) * limit;

      const params: unknown[] = [];
      const conditions: string[] = [];

      if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId) {
        params.push(request.user!.clinicId);
        conditions.push(`pt.clinic_id = $${params.length}`);
      }
      if (q.from) {
        params.push(q.from);
        conditions.push(`(pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date >= $${params.length}::date`);
      }
      if (q.to) {
        params.push(q.to);
        conditions.push(`(pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date <= $${params.length}::date`);
      }
      if (q.doctorId) {
        params.push(q.doctorId);
        conditions.push(`pt.doctor_id = $${params.length}`);
      }
      if (q.patientId) {
        params.push(q.patientId);
        conditions.push(`pt.patient_id = $${params.length}`);
      }
      if (q.paymentMethod) {
        params.push(q.paymentMethod);
        conditions.push(`pt.payment_method = $${params.length}`);
      }
      if (q.paymentStatus) {
        params.push(q.paymentStatus);
        conditions.push(`pt.payment_status = $${params.length}`);
      }
      if (q.recordedByUserId) {
        params.push(q.recordedByUserId);
        conditions.push(`pt.recorded_by_user_id = $${params.length}`);
      }
      if (q.search && q.search.trim()) {
        params.push(`%${q.search.trim()}%`);
        const idx = params.length;
        conditions.push(
          `(p.full_name ILIKE $${idx} OR p.phone ILIKE $${idx} OR COALESCE(r.receipt_number, '') ILIKE $${idx} OR COALESCE(t.token_number, '') ILIKE $${idx} OR COALESCE(pt.transaction_reference, '') ILIKE $${idx})`
        );
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await query<{ total: string }>(
        `SELECT COUNT(*) AS total
         FROM payment_transactions pt
         JOIN patients p ON p.id = pt.patient_id
         LEFT JOIN appointments a ON a.id = pt.appointment_id
         LEFT JOIN tokens t ON t.appointment_id = a.id
         LEFT JOIN receipts r ON r.payment_transaction_id = pt.id
         ${where}`,
        params
      );

      params.push(limit, offset);
      const listRes = await query(
        `SELECT pt.*,
                p.full_name AS patient_name, p.phone AS patient_phone, p.patient_code,
                d.full_name AS doctor_name,
                ct.name AS consultation_type_name,
                to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
                t.token_number,
                u.full_name AS recorded_by_name,
                r.id AS receipt_id, r.receipt_number,
                COALESCE((SELECT SUM(pr.refund_amount) FROM payment_refunds pr WHERE pr.payment_transaction_id = pt.id AND pr.status = 'COMPLETED'), 0)::float AS refunded_amount
         FROM payment_transactions pt
         JOIN patients p ON p.id = pt.patient_id
         JOIN doctors d ON d.id = pt.doctor_id
         JOIN consultation_types ct ON ct.id = pt.consultation_type_id
         JOIN appointments a ON a.id = pt.appointment_id
         LEFT JOIN tokens t ON t.appointment_id = a.id
         LEFT JOIN users u ON u.id = pt.recorded_by_user_id
         LEFT JOIN receipts r ON r.payment_transaction_id = pt.id
         ${where}
         ORDER BY pt.payment_date DESC, pt.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      return reply.send({
        success: true,
        data: listRes.rows,
        meta: {
          page,
          limit,
          total: Number(countRes.rows[0]?.total || 0),
        },
      });
    }
  );

  fastify.get(
    '/refunds',
    { preHandler: [authenticate, authorizePermission('payments', 'view')] },
    async (request, reply) => {
      const q = request.query as { from?: string; to?: string; doctorId?: string };
      const params: unknown[] = [];
      const conditions: string[] = [];

      if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId) {
        params.push(request.user!.clinicId);
        conditions.push(`pr.clinic_id = $${params.length}`);
      }
      if (q.from) {
        params.push(q.from);
        conditions.push(`(pr.refunded_at AT TIME ZONE 'Asia/Kolkata')::date >= $${params.length}::date`);
      }
      if (q.to) {
        params.push(q.to);
        conditions.push(`(pr.refunded_at AT TIME ZONE 'Asia/Kolkata')::date <= $${params.length}::date`);
      }
      if (q.doctorId) {
        params.push(q.doctorId);
        conditions.push(`pt.doctor_id = $${params.length}`);
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const res = await query(
        `SELECT pr.*,
                p.full_name AS patient_name, p.patient_code,
                d.full_name AS doctor_name,
                ct.name AS consultation_type_name,
                t.token_number,
                r.receipt_number,
                u.full_name AS refunded_by_name
         FROM payment_refunds pr
         JOIN payment_transactions pt ON pt.id = pr.payment_transaction_id
         JOIN patients p ON p.id = pr.patient_id
         JOIN doctors d ON d.id = pt.doctor_id
         JOIN consultation_types ct ON ct.id = pt.consultation_type_id
         JOIN appointments a ON a.id = pr.appointment_id
         LEFT JOIN tokens t ON t.appointment_id = a.id
         LEFT JOIN receipts r ON r.payment_transaction_id = pt.id
         LEFT JOIN users u ON u.id = pr.refunded_by_user_id
         ${where}
         ORDER BY pr.refunded_at DESC`,
        params
      );

      return reply.send({ success: true, data: res.rows });
    }
  );

  fastify.get(
    '/appointment/:appointmentId',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { appointmentId } = request.params as { appointmentId: string };
      const apptRes = await query<{
        id: string;
        clinic_id: string;
        patient_id: string;
        doctor_id: string;
        consultation_type_id: string;
        fee_amount: string | number;
        status: string;
        appointment_date: string;
        patient_name: string;
        doctor_name: string;
        consultation_type_name: string;
        token_number: string | null;
      }>(
        `SELECT a.id, a.clinic_id, a.patient_id, a.doctor_id, a.consultation_type_id,
                a.fee_amount, a.status, to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
                p.full_name AS patient_name, d.full_name AS doctor_name,
                ct.name AS consultation_type_name, t.token_number
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN doctors d ON d.id = a.doctor_id
         JOIN consultation_types ct ON ct.id = a.consultation_type_id
         LEFT JOIN tokens t ON t.appointment_id = a.id
         WHERE a.id = $1 LIMIT 1`,
        [appointmentId]
      );
      const appt = apptRes.rows[0];
      if (!appt) throw new NotFoundError('Appointment not found');

      if (request.user!.role === 'PATIENT') {
        if (request.user!.patientId !== appt.patient_id) {
          throw new ForbiddenError('Cannot view payments for another patient');
        }
      } else {
        const canView = await hasUserPermission(request.user!.id, request.user!.role, 'payments', 'view');
        if (!canView) throw new ForbiddenError('Permission denied: requires payments:view');
        if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId !== appt.clinic_id) {
          throw new ForbiddenError('Cannot view appointment outside your clinic');
        }
      }

      const [txRes, refundRes, receiptsRes] = await Promise.all([
        query(
          `SELECT pt.*, u.full_name AS recorded_by_name, r.receipt_number
           FROM payment_transactions pt
           LEFT JOIN users u ON u.id = pt.recorded_by_user_id
           LEFT JOIN receipts r ON r.payment_transaction_id = pt.id
           WHERE pt.appointment_id = $1
           ORDER BY pt.payment_date ASC`,
          [appointmentId]
        ),
        query(
          `SELECT pr.*, u.full_name AS refunded_by_name
           FROM payment_refunds pr
           LEFT JOIN users u ON u.id = pr.refunded_by_user_id
           WHERE pr.appointment_id = $1
           ORDER BY pr.refunded_at ASC`,
          [appointmentId]
        ),
        query(`SELECT * FROM receipts WHERE appointment_id = $1 ORDER BY issued_at ASC`, [
          appointmentId,
        ]),
      ]);

      const firstTx = txRes.rows[0];
      const baseFee = Number(firstTx?.consultation_fee ?? appt.fee_amount ?? 0);
      const totalDiscount = txRes.rows.reduce((s, r) => s + Number(r.discount_amount || 0), 0);
      const totalTax = txRes.rows.reduce((s, r) => s + Number(r.tax_amount || 0), 0);
      const finalBillable = firstTx
        ? Number(firstTx.final_amount)
        : Math.max(0, baseFee - totalDiscount + totalTax);
      const paidTotal = txRes.rows.reduce((s, r) => s + Number(r.amount_paid || 0), 0);
      const refundedTotal = refundRes.rows
        .filter((r) => r.status === 'COMPLETED')
        .reduce((s, r) => s + Number(r.refund_amount || 0), 0);
      const netPaid = Math.max(0, paidTotal - refundedTotal);
      const balanceAmount = Math.max(0, finalBillable - paidTotal);

      let overallStatus = 'PENDING';
      if (refundedTotal >= paidTotal && paidTotal > 0) overallStatus = 'REFUNDED';
      else if (refundedTotal > 0) overallStatus = 'PARTIALLY_REFUNDED';
      else if (paidTotal > 0 && balanceAmount <= 0) overallStatus = 'PAID';
      else if (paidTotal > 0) overallStatus = 'PARTIALLY_PAID';

      return reply.send({
        success: true,
        data: {
          appointment: appt,
          summary: {
            consultationFee: baseFee,
            discountAmount: totalDiscount,
            taxAmount: totalTax,
            finalAmount: finalBillable,
            paidTotal: Number(paidTotal.toFixed(2)),
            refundedTotal: Number(refundedTotal.toFixed(2)),
            netPaid: Number(netPaid.toFixed(2)),
            balanceAmount: Number(balanceAmount.toFixed(2)),
            paymentStatus: overallStatus,
          },
          transactions: txRes.rows,
          refunds: refundRes.rows,
          receipts: receiptsRes.rows,
        },
      });
    }
  );

  fastify.post(
    '/',
    { preHandler: [authenticate, authorizePermission('payments', 'manage_payments')] },
    async (request, reply) => {
      const body = recordPaymentSchema.parse(request.body);

      const created = await withTransaction(async (client) => {
        const apptRes = await query<{
          id: string;
          clinic_id: string;
          patient_id: string;
          doctor_id: string;
          consultation_type_id: string;
          fee_amount: string | number;
          status: string;
          appointment_date: string;
        }>(
          `SELECT id, clinic_id, patient_id, doctor_id, consultation_type_id,
                  fee_amount, status, to_char(appointment_date, 'YYYY-MM-DD') AS appointment_date
           FROM appointments WHERE id = $1 FOR UPDATE`,
          [body.appointmentId],
          client
        );
        const appt = apptRes.rows[0];
        if (!appt) throw new NotFoundError('Appointment not found');

        if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId !== appt.clinic_id) {
          throw new ForbiddenError('Cannot record payment for another clinic');
        }
        if (['CANCELLED', 'RESCHEDULED'].includes(appt.status)) {
          throw new ConflictError(`Cannot record payment for ${appt.status} appointment`);
        }

        if (body.idempotencyKey && body.idempotencyKey.trim()) {
          const dupKey = await query<{ id: string }>(
            `SELECT id FROM payment_transactions WHERE idempotency_key = $1 LIMIT 1`,
            [body.idempotencyKey.trim()],
            client
          );
          if (dupKey.rows[0]) {
            throw new ConflictError('Duplicate payment transaction (idempotency key already used)');
          }
        }

        if (body.transactionReference && body.transactionReference.trim()) {
          const dupRef = await query<{ id: string }>(
            `SELECT id FROM payment_transactions
             WHERE clinic_id = $1 AND transaction_reference = $2 LIMIT 1`,
            [appt.clinic_id, body.transactionReference.trim()],
            client
          );
          if (dupRef.rows[0]) {
            throw new ConflictError('A payment with this transaction reference already exists');
          }
        }

        const prevTxRes = await query<{
          paid_so_far: string;
          existing_final: string | null;
          tx_count: string;
        }>(
          `SELECT COALESCE(SUM(amount_paid), 0)::text AS paid_so_far,
                  MAX(final_amount)::text AS existing_final,
                  COUNT(*)::text AS tx_count
           FROM payment_transactions WHERE appointment_id = $1`,
          [appt.id],
          client
        );

        const paidSoFar = Number(prevTxRes.rows[0]?.paid_so_far ?? 0);
        const isSubsequentTx = Number(prevTxRes.rows[0]?.tx_count ?? 0) > 0;

        const baseFee = Number(body.consultationFee ?? appt.fee_amount ?? 0);
        const discount = isSubsequentTx ? 0 : body.discountAmount;
        const tax = isSubsequentTx ? 0 : body.taxAmount;
        const finalAmount = isSubsequentTx
          ? Number(prevTxRes.rows[0].existing_final)
          : Math.max(0, Number((baseFee - discount + tax).toFixed(2)));

        const remainingBefore = Number(Math.max(0, finalAmount - paidSoFar).toFixed(2));
        if (remainingBefore <= 0 && finalAmount > 0) {
          throw new ConflictError('Appointment is already fully paid');
        }
        if (finalAmount > 0 && body.amountPaid > remainingBefore + 0.01) {
          throw new BadRequestError(
            `Payment amount (${body.amountPaid}) exceeds remaining balance (${remainingBefore})`
          );
        }

        const balanceAfter = Number(Math.max(0, remainingBefore - body.amountPaid).toFixed(2));
        const paymentStatus = balanceAfter <= 0 ? 'PAID' : 'PARTIALLY_PAID';

        const txRes = await query(
          `INSERT INTO payment_transactions (
             clinic_id, appointment_id, patient_id, doctor_id, consultation_type_id,
             consultation_fee, discount_amount, tax_amount, final_amount,
             amount_paid, balance_amount, payment_method, payment_status,
             transaction_reference, idempotency_key, recorded_by_user_id, notes
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
           RETURNING *`,
          [
            appt.clinic_id,
            appt.id,
            appt.patient_id,
            appt.doctor_id,
            appt.consultation_type_id,
            baseFee,
            discount,
            tax,
            finalAmount,
            body.amountPaid,
            balanceAfter,
            body.paymentMethod,
            paymentStatus,
            body.transactionReference?.trim() || null,
            body.idempotencyKey?.trim() || null,
            request.user!.id,
            body.notes ?? null,
          ],
          client
        );
        const tx = txRes.rows[0];

        // Generate sequential clinic receipt
        const dateCompact = getClinicDateStr().replace(/-/g, '');
        const rCountRes = await query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM receipts WHERE clinic_id = $1`,
          [appt.clinic_id],
          client
        );
        const receiptSeq = Number(rCountRes.rows[0]?.cnt ?? 0) + 1;
        const receiptNumber = `RCP-${dateCompact}-${String(receiptSeq).padStart(4, '0')}`;

        const detailsRes = await query(
          `SELECT c.name AS clinic_name, c.address AS clinic_address, c.phone AS clinic_phone,
                  p.full_name AS patient_name, p.phone AS patient_phone, p.patient_code,
                  d.full_name AS doctor_name, d.specialization AS doctor_specialization,
                  ct.name AS consultation_type_name, t.token_number, u.full_name AS staff_name
           FROM clinics c
           JOIN patients p ON p.id = $2
           JOIN doctors d ON d.id = $3
           JOIN consultation_types ct ON ct.id = $4
           LEFT JOIN tokens t ON t.appointment_id = $5
           LEFT JOIN users u ON u.id = $6
           WHERE c.id = $1`,
          [appt.clinic_id, appt.patient_id, appt.doctor_id, appt.consultation_type_id, appt.id, request.user!.id],
          client
        );

        const receiptPayload = {
          ...detailsRes.rows[0],
          receiptNumber,
          appointmentDate: appt.appointment_date,
          consultationFee: baseFee,
          discountAmount: discount,
          taxAmount: tax,
          finalAmount,
          amountPaid: body.amountPaid,
          balanceAmount: balanceAfter,
          paymentMethod: body.paymentMethod,
          paymentStatus,
          transactionReference: body.transactionReference?.trim() || null,
          paidAt: tx.payment_date,
        };

        const receiptRes = await query(
          `INSERT INTO receipts (
             clinic_id, receipt_number, payment_transaction_id, appointment_id,
             patient_id, issued_by_user_id, payload
           ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
           RETURNING *`,
          [
            appt.clinic_id,
            receiptNumber,
            tx.id,
            appt.id,
            appt.patient_id,
            request.user!.id,
            JSON.stringify(receiptPayload),
          ],
          client
        );

        await recordAuditLog(
          {
            clinicId: appt.clinic_id,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: 'payments',
            action: 'PAYMENT_RECORDED',
            entityType: 'payment_transaction',
            entityId: tx.id as string,
            details: {
              appointmentId: appt.id,
              amountPaid: body.amountPaid,
              paymentMethod: body.paymentMethod,
              receiptNumber,
              paymentStatus,
            },
            newValues: tx,
            ipAddress: request.ip,
          },
          client
        );

        return { transaction: tx, receipt: receiptRes.rows[0] };
      });

      return reply.status(201).send({ success: true, data: created });
    }
  );

  fastify.patch(
    '/:id',
    { preHandler: [authenticate, authorizePermission('payments', 'edit')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updatePaymentSchema.parse(request.body);

      const oldRes = await query<Record<string, unknown>>(
        `SELECT * FROM payment_transactions WHERE id = $1 LIMIT 1`,
        [id]
      );
      const oldTx = oldRes.rows[0];
      if (!oldTx) throw new NotFoundError('Payment transaction not found');

      if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId !== oldTx.clinic_id) {
        throw new ForbiddenError('Cannot modify payment outside your clinic');
      }

      const updRes = await query(
        `UPDATE payment_transactions
         SET payment_method = COALESCE($1, payment_method),
             transaction_reference = COALESCE($2, transaction_reference),
             notes = COALESCE($3, notes),
             updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [
          body.paymentMethod ?? null,
          body.transactionReference === undefined ? null : body.transactionReference || null,
          body.notes ?? null,
          id,
        ]
      );

      await recordAuditLog({
        clinicId: oldTx.clinic_id as string,
        actorUserId: request.user!.id,
        actorRole: request.user!.role,
        module: 'payments',
        action: 'PAYMENT_UPDATED',
        entityType: 'payment_transaction',
        entityId: id,
        oldValues: oldTx,
        newValues: updRes.rows[0],
        ipAddress: request.ip,
      });

      return reply.send({ success: true, data: updRes.rows[0] });
    }
  );

  fastify.post(
    '/:id/refund',
    { preHandler: [authenticate, authorizePermission('payments', 'manage_payments')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = refundSchema.parse(request.body);

      const result = await withTransaction(async (client) => {
        const txRes = await query<{
          id: string;
          clinic_id: string;
          appointment_id: string;
          patient_id: string;
          amount_paid: string | number;
          payment_status: string;
        }>(`SELECT * FROM payment_transactions WHERE id = $1 FOR UPDATE`, [id], client);
        const tx = txRes.rows[0];
        if (!tx) throw new NotFoundError('Payment transaction not found');

        if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId !== tx.clinic_id) {
          throw new ForbiddenError('Cannot process refund outside your clinic');
        }

        const sumRes = await query<{ refunded_so_far: string }>(
          `SELECT COALESCE(SUM(refund_amount), 0)::text AS refunded_so_far
           FROM payment_refunds
           WHERE payment_transaction_id = $1 AND status = 'COMPLETED'`,
          [id],
          client
        );
        const refundedSoFar = Number(sumRes.rows[0]?.refunded_so_far ?? 0);
        const maxRefundable = Number((Number(tx.amount_paid) - refundedSoFar).toFixed(2));
        if (maxRefundable <= 0) {
          throw new ConflictError('This payment transaction has already been fully refunded');
        }
        if (body.refundAmount > maxRefundable + 0.01) {
          throw new BadRequestError(
            `Refund amount (${body.refundAmount}) exceeds refundable amount (${maxRefundable})`
          );
        }

        const newTotalRefunded = Number((refundedSoFar + body.refundAmount).toFixed(2));
        const nextStatus =
          newTotalRefunded >= Number(tx.amount_paid) ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

        const refundRes = await query(
          `INSERT INTO payment_refunds (
             clinic_id, payment_transaction_id, appointment_id, patient_id,
             refund_amount, refund_method, refund_reference, reason, refunded_by_user_id
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING *`,
          [
            tx.clinic_id,
            tx.id,
            tx.appointment_id,
            tx.patient_id,
            body.refundAmount,
            body.refundMethod,
            body.refundReference || null,
            body.reason,
            request.user!.id,
          ],
          client
        );

        await query(
          `UPDATE payment_transactions SET payment_status = $1, updated_at = NOW() WHERE id = $2`,
          [nextStatus, tx.id],
          client
        );

        await recordAuditLog(
          {
            clinicId: tx.clinic_id,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: 'payments',
            action: 'PAYMENT_REFUNDED',
            entityType: 'payment_refund',
            entityId: refundRes.rows[0].id as string,
            details: {
              paymentTransactionId: tx.id,
              refundAmount: body.refundAmount,
              refundMethod: body.refundMethod,
              reason: body.reason,
              nextStatus,
            },
            oldValues: { paymentStatus: tx.payment_status, refundedSoFar },
            newValues: { paymentStatus: nextStatus, refund: refundRes.rows[0] },
            ipAddress: request.ip,
          },
          client
        );

        return { refund: refundRes.rows[0], paymentStatus: nextStatus };
      });

      return reply.status(201).send({ success: true, data: result });
    }
  );

  fastify.get('/my', { preHandler: [authenticate] }, async (request, reply) => {
    if (request.user!.role !== 'PATIENT' || !request.user!.patientId) {
      throw new ForbiddenError('Only patients can view personal payment history here');
    }

    const res = await query(
      `SELECT pt.*,
              d.full_name AS doctor_name,
              d.specialization AS doctor_specialization,
              ct.name AS consultation_type_name,
              to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
              t.token_number,
              r.id AS receipt_id,
              r.receipt_number,
              COALESCE((SELECT SUM(pr.refund_amount) FROM payment_refunds pr WHERE pr.payment_transaction_id = pt.id AND pr.status = 'COMPLETED'), 0)::float AS refunded_amount
       FROM payment_transactions pt
       JOIN doctors d ON d.id = pt.doctor_id
       JOIN consultation_types ct ON ct.id = pt.consultation_type_id
       JOIN appointments a ON a.id = pt.appointment_id
       LEFT JOIN tokens t ON t.appointment_id = a.id
       LEFT JOIN receipts r ON r.payment_transaction_id = pt.id
       WHERE pt.patient_id = $1
       ORDER BY pt.payment_date DESC, pt.created_at DESC
       LIMIT 50`,
      [request.user!.patientId]
    );

    return reply.send({ success: true, data: res.rows });
  });

  fastify.get('/receipts/:id', { preHandler: [authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = await query(
      `SELECT r.*, pt.payment_status, pt.amount_paid, pt.payment_method, pt.payment_date
       FROM receipts r
       JOIN payment_transactions pt ON pt.id = r.payment_transaction_id
       WHERE r.id = $1 OR r.payment_transaction_id = $1
       LIMIT 1`,
      [id]
    );
    const receipt = res.rows[0];
    if (!receipt) throw new NotFoundError('Receipt not found');

    if (request.user!.role === 'PATIENT' && request.user!.patientId !== receipt.patient_id) {
      throw new ForbiddenError('Cannot view another patient receipt');
    }

    return reply.send({ success: true, data: receipt });
  });
}
