import { FastifyInstance } from 'fastify';
import { query } from '../../config/database';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { authorizePermission } from '../../middleware/permissions';
import { getClinicDateStr, resolveDatePresetRange } from '../../utils/timezone';

export async function analyticsRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/dashboard',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')] },
    async (request, reply) => {
      const q = request.query as {
        preset?: string;
        from?: string;
        to?: string;
        clinicId?: string;
        doctorId?: string;
      };
      const { from: fromDate, to: toDate, preset } = resolveDatePresetRange(q);

      const clinicId =
        request.user!.role === 'SUPER_ADMIN'
          ? q.clinicId || null
          : request.user!.clinicId;

      const params: unknown[] = [fromDate, toDate];
      const conditions: string[] = [`a.appointment_date BETWEEN $1 AND $2`];

      if (clinicId) {
        params.push(clinicId);
        conditions.push(`a.clinic_id = $${params.length}`);
      }
      if (q.doctorId) {
        params.push(q.doctorId);
        conditions.push(`a.doctor_id = $${params.length}`);
      }

      const where = conditions.join(' AND ');

      const summaryRes = await query(
        `SELECT
           COUNT(*)::int AS total_appointments,
           COUNT(*) FILTER (WHERE a.booking_source = 'ONLINE')::int AS online_bookings,
           COUNT(*) FILTER (WHERE a.booking_source = 'RECEPTION')::int AS reception_bookings,
           COUNT(*) FILTER (WHERE a.status IN ('ARRIVED', 'WAITING', 'CALLED'))::int AS currently_waiting,
           COUNT(*) FILTER (WHERE a.status = 'IN_CONSULTATION')::int AS currently_consulting,
           COUNT(*) FILTER (WHERE a.status = 'COMPLETED')::int AS completed_consultations,
           COUNT(*) FILTER (WHERE a.status = 'CANCELLED')::int AS cancelled_appointments,
           COUNT(*) FILTER (WHERE a.status = 'NO_SHOW')::int AS no_show_patients,
           COUNT(*) FILTER (WHERE a.is_emergency = TRUE)::int AS emergency_cases
         FROM appointments a
         WHERE ${where}`,
        params
      );

      const patientCountParams: unknown[] = [fromDate, toDate];
      const clinicFilterPat = clinicId ? `AND clinic_id = $3` : '';
      if (clinicId) patientCountParams.push(clinicId);

      const patientKpiRes = await query(
        `SELECT
           COUNT(*)::int AS total_patients,
           COUNT(*) FILTER (WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date)::int AS new_patient_registrations
         FROM patients
         WHERE TRUE ${clinicFilterPat}`,
        patientCountParams
      );

      // Financial KPIs computed strictly from recorded payment transactions & refunds
      const finParams: unknown[] = [fromDate, toDate];
      const finCondClinic = clinicId ? `AND pt.clinic_id = $3` : '';
      const finCondClinicRef = clinicId ? `AND pr.clinic_id = $3` : '';
      if (clinicId) finParams.push(clinicId);
      const docIdx = finParams.length + 1;
      const finCondDoc = q.doctorId ? `AND pt.doctor_id = $${docIdx}` : '';
      if (q.doctorId) finParams.push(q.doctorId);

      const collectionsRes = await query(
        `SELECT
           COALESCE((
             SELECT SUM(pt.amount_paid)
             FROM payment_transactions pt
             WHERE (pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date
               ${finCondClinic} ${finCondDoc}
           ), 0)::float AS gross_collections,
           COALESCE((
             SELECT SUM(pr.refund_amount)
             FROM payment_refunds pr
             JOIN payment_transactions pt ON pt.id = pr.payment_transaction_id
             WHERE pr.status = 'COMPLETED'
               AND (pr.refunded_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date
               ${finCondClinicRef} ${finCondDoc}
           ), 0)::float AS total_refunds`,
        finParams
      );

      const grossCollections = Number(collectionsRes.rows[0]?.gross_collections ?? 0);
      const totalRefunds = Number(collectionsRes.rows[0]?.total_refunds ?? 0);
      const netCollections = Number((grossCollections - totalRefunds).toFixed(2));

      const pendingRes = await query(
        `SELECT
           COUNT(*) FILTER (WHERE a.fee_amount > paid_sum)::int AS pending_payments_count,
           COALESCE(SUM(GREATEST(0, a.fee_amount - paid_sum)), 0)::float AS pending_payments_amount
         FROM (
           SELECT a.id, a.fee_amount,
                  COALESCE((SELECT SUM(pt.amount_paid) FROM payment_transactions pt WHERE pt.appointment_id = a.id), 0) AS paid_sum
           FROM appointments a
           WHERE ${where}
             AND a.status NOT IN ('CANCELLED', 'RESCHEDULED')
         ) a`,
        params
      );

      const durationRes = await query(
        `SELECT
           COALESCE(ROUND(AVG(cs.actual_duration_minutes)::numeric, 1), 0)::float AS avg_consultation_duration,
           COALESCE(ROUND(AVG(
             GREATEST(0, EXTRACT(EPOCH FROM (t.consultation_started_at - t.checked_in_at)) / 60.0)
           ) FILTER (WHERE t.checked_in_at IS NOT NULL AND t.consultation_started_at IS NOT NULL)::numeric, 1), 0)::float AS avg_waiting_time
         FROM appointments a
         LEFT JOIN consultation_sessions cs ON cs.appointment_id = a.id AND cs.completed_at IS NOT NULL
         LEFT JOIN tokens t ON t.appointment_id = a.id
         WHERE ${where}`,
        params
      );

      const doctorPerfRes = await query(
        `SELECT
           d.id AS doctor_id,
           d.full_name AS doctor_name,
           d.specialization,
           d.availability_status,
           COUNT(a.id)::int AS total_appointments,
           COUNT(a.id) FILTER (WHERE a.status = 'COMPLETED')::int AS completed_count,
           COUNT(a.id) FILTER (WHERE a.status IN ('ARRIVED', 'WAITING', 'CALLED'))::int AS waiting_count,
           COUNT(a.id) FILTER (WHERE a.status = 'IN_CONSULTATION')::int AS active_count,
           COUNT(a.id) FILTER (WHERE a.status = 'NO_SHOW')::int AS no_show_count,
           COALESCE(ROUND(AVG(cs.actual_duration_minutes)::numeric, 1), d.default_consultation_duration_minutes)::float AS avg_duration_minutes,
           COALESCE((
             SELECT SUM(pt.amount_paid) FROM payment_transactions pt
             WHERE pt.doctor_id = d.id
               AND (pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date
           ), 0)::float AS gross_revenue
         FROM doctors d
         LEFT JOIN appointments a ON a.doctor_id = d.id AND a.appointment_date BETWEEN $1 AND $2
         LEFT JOIN consultation_sessions cs ON cs.appointment_id = a.id AND cs.completed_at IS NOT NULL
         WHERE d.is_active = TRUE ${clinicId ? 'AND d.clinic_id = $3' : ''}
         GROUP BY d.id
         ORDER BY d.full_name ASC`,
        clinicId ? [fromDate, toDate, clinicId] : [fromDate, toDate]
      );

      const dailyTrendRes = await query(
        `SELECT
           to_char(a.appointment_date, 'YYYY-MM-DD') AS date,
           COUNT(*) FILTER (WHERE a.booking_source = 'ONLINE')::int AS online,
           COUNT(*) FILTER (WHERE a.booking_source = 'RECEPTION')::int AS reception,
           COUNT(*) FILTER (WHERE a.status = 'COMPLETED')::int AS completed
         FROM appointments a
         WHERE ${where}
         GROUP BY a.appointment_date
         ORDER BY a.appointment_date ASC`,
        params
      );

      return reply.send({
        success: true,
        data: {
          range: { from: fromDate, to: toDate, preset },
          summary: {
            ...summaryRes.rows[0],
            ...patientKpiRes.rows[0],
            ...durationRes.rows[0],
            gross_collections: grossCollections,
            total_refunds: totalRefunds,
            net_collections: netCollections,
            pending_payments_count: Number(pendingRes.rows[0]?.pending_payments_count ?? 0),
            pending_payments_amount: Number(pendingRes.rows[0]?.pending_payments_amount ?? 0),
          },
          doctorPerformance: doctorPerfRes.rows,
          dailyTrend: dailyTrendRes.rows,
        },
      });
    }
  );

  fastify.get(
    '/revenue',
    { preHandler: [authenticate, authorizePermission('revenue', 'view')] },
    async (request, reply) => {
      const q = request.query as {
        preset?: string;
        from?: string;
        to?: string;
        clinicId?: string;
        doctorId?: string;
        paymentMethod?: string;
      };
      const { from: fromDate, to: toDate, preset } = resolveDatePresetRange(q);
      const clinicId =
        request.user!.role === 'SUPER_ADMIN' ? q.clinicId || null : request.user!.clinicId;

      const txParams: unknown[] = [fromDate, toDate];
      const txConds = [
        `(pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date`,
      ];
      if (clinicId) {
        txParams.push(clinicId);
        txConds.push(`pt.clinic_id = $${txParams.length}`);
      }
      if (q.doctorId) {
        txParams.push(q.doctorId);
        txConds.push(`pt.doctor_id = $${txParams.length}`);
      }
      if (q.paymentMethod) {
        txParams.push(q.paymentMethod);
        txConds.push(`pt.payment_method = $${txParams.length}`);
      }
      const txWhere = txConds.join(' AND ');

      const refParams: unknown[] = [fromDate, toDate];
      const refConds = [
        `pr.status = 'COMPLETED'`,
        `(pr.refunded_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date`,
      ];
      if (clinicId) {
        refParams.push(clinicId);
        refConds.push(`pr.clinic_id = $${refParams.length}`);
      }
      if (q.doctorId) {
        refParams.push(q.doctorId);
        refConds.push(`pt.doctor_id = $${refParams.length}`);
      }
      const refWhere = refConds.join(' AND ');

      const [
        summaryTxRes,
        summaryRefRes,
        dailyRes,
        weeklyRes,
        monthlyRes,
        yearlyRes,
        doctorRevRes,
        treatmentRevRes,
        receptionistRevRes,
        methodRevRes,
        outstandingRes,
      ] = await Promise.all([
        query(
          `SELECT
             COALESCE(SUM(pt.amount_paid), 0)::float AS gross_collections,
             COALESCE(SUM(pt.discount_amount), 0)::float AS total_discount,
             COALESCE(SUM(pt.tax_amount), 0)::float AS total_tax,
             COUNT(*)::int AS transaction_count,
             COALESCE(SUM(pt.amount_paid) FILTER (WHERE pt.payment_method = 'CASH'), 0)::float AS cash_collections,
             COALESCE(SUM(pt.amount_paid) FILTER (WHERE pt.payment_method = 'UPI'), 0)::float AS upi_collections,
             COALESCE(SUM(pt.amount_paid) FILTER (WHERE pt.payment_method = 'CARD'), 0)::float AS card_collections,
             COALESCE(SUM(pt.amount_paid) FILTER (WHERE pt.payment_method = 'ONLINE_GATEWAY'), 0)::float AS online_gateway_collections,
             COALESCE(SUM(pt.amount_paid) FILTER (WHERE pt.payment_method = 'OTHER'), 0)::float AS other_collections
           FROM payment_transactions pt
           WHERE ${txWhere}`,
          txParams
        ),
        query(
          `SELECT COALESCE(SUM(pr.refund_amount), 0)::float AS total_refunds,
                  COUNT(*)::int AS refund_count
           FROM payment_refunds pr
           JOIN payment_transactions pt ON pt.id = pr.payment_transaction_id
           WHERE ${refWhere}`,
          refParams
        ),
        query(
          `WITH tx_daily AS (
             SELECT to_char((pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS period,
                    SUM(pt.amount_paid)::float AS gross,
                    COUNT(*)::int AS tx_count
             FROM payment_transactions pt
             WHERE ${txWhere}
             GROUP BY 1
           ),
           ref_daily AS (
             SELECT to_char((pr.refunded_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS period,
                    SUM(pr.refund_amount)::float AS refunds
             FROM payment_refunds pr
             JOIN payment_transactions pt ON pt.id = pr.payment_transaction_id
             WHERE ${refWhere}
             GROUP BY 1
           )
           SELECT COALESCE(t.period, r.period) AS period,
                  COALESCE(t.gross, 0)::float AS gross_collections,
                  COALESCE(r.refunds, 0)::float AS total_refunds,
                  ROUND((COALESCE(t.gross, 0) - COALESCE(r.refunds, 0))::numeric, 2)::float AS net_collections,
                  COALESCE(t.tx_count, 0)::int AS transaction_count
           FROM tx_daily t FULL OUTER JOIN ref_daily r ON t.period = r.period
           ORDER BY period ASC`,
          txParams
        ),
        query(
          `SELECT to_char(DATE_TRUNC('week', pt.payment_date AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD') AS week_start,
                  SUM(pt.amount_paid)::float AS gross_collections,
                  COUNT(*)::int AS transaction_count
           FROM payment_transactions pt
           WHERE ${txWhere}
           GROUP BY 1 ORDER BY 1 ASC`,
          txParams
        ),
        query(
          `SELECT to_char(DATE_TRUNC('month', pt.payment_date AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM') AS month,
                  SUM(pt.amount_paid)::float AS gross_collections,
                  COUNT(*)::int AS transaction_count
           FROM payment_transactions pt
           WHERE ${txWhere}
           GROUP BY 1 ORDER BY 1 ASC`,
          txParams
        ),
        query(
          `SELECT to_char(DATE_TRUNC('year', pt.payment_date AT TIME ZONE 'Asia/Kolkata'), 'YYYY') AS year,
                  SUM(pt.amount_paid)::float AS gross_collections,
                  COUNT(*)::int AS transaction_count
           FROM payment_transactions pt
           WHERE ${txWhere}
           GROUP BY 1 ORDER BY 1 ASC`,
          txParams
        ),
        query(
          `SELECT d.id AS doctor_id, d.full_name AS doctor_name, d.specialization,
                  COALESCE(SUM(pt.amount_paid), 0)::float AS gross_collections,
                  COALESCE(SUM(ref.ref_amt), 0)::float AS total_refunds,
                  ROUND((COALESCE(SUM(pt.amount_paid), 0) - COALESCE(SUM(ref.ref_amt), 0))::numeric, 2)::float AS net_collections,
                  COUNT(DISTINCT pt.appointment_id)::int AS paid_appointments
           FROM doctors d
           LEFT JOIN payment_transactions pt ON pt.doctor_id = d.id AND (pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date
           LEFT JOIN (
             SELECT payment_transaction_id, SUM(refund_amount) AS ref_amt
             FROM payment_refunds WHERE status = 'COMPLETED'
             GROUP BY payment_transaction_id
           ) ref ON ref.payment_transaction_id = pt.id
           WHERE d.is_active = TRUE ${clinicId ? 'AND d.clinic_id = $3' : ''}
           GROUP BY d.id
           ORDER BY net_collections DESC`,
          clinicId ? [fromDate, toDate, clinicId] : [fromDate, toDate]
        ),
        query(
          `SELECT ct.id AS consultation_type_id, ct.name AS consultation_type_name, ct.category,
                  COALESCE(SUM(pt.amount_paid), 0)::float AS gross_collections,
                  COALESCE(SUM(ref.ref_amt), 0)::float AS total_refunds,
                  ROUND((COALESCE(SUM(pt.amount_paid), 0) - COALESCE(SUM(ref.ref_amt), 0))::numeric, 2)::float AS net_collections,
                  COUNT(pt.id)::int AS payment_count
           FROM consultation_types ct
           LEFT JOIN payment_transactions pt ON pt.consultation_type_id = ct.id AND (pt.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date
           LEFT JOIN (
             SELECT payment_transaction_id, SUM(refund_amount) AS ref_amt
             FROM payment_refunds WHERE status = 'COMPLETED'
             GROUP BY payment_transaction_id
           ) ref ON ref.payment_transaction_id = pt.id
           WHERE ct.is_active = TRUE ${clinicId ? 'AND ct.clinic_id = $3' : ''}
           GROUP BY ct.id
           ORDER BY net_collections DESC`,
          clinicId ? [fromDate, toDate, clinicId] : [fromDate, toDate]
        ),
        query(
          `SELECT u.id AS user_id, u.full_name AS staff_name, r.name AS role,
                  COUNT(pt.id)::int AS payment_count,
                  COALESCE(SUM(pt.amount_paid), 0)::float AS gross_collections,
                  COALESCE(SUM(pt.amount_paid) FILTER (WHERE pt.payment_method = 'CASH'), 0)::float AS cash_collections,
                  COALESCE(SUM(pt.amount_paid) FILTER (WHERE pt.payment_method = 'UPI'), 0)::float AS upi_collections
           FROM payment_transactions pt
           JOIN users u ON u.id = pt.recorded_by_user_id
           JOIN roles r ON r.id = u.role_id
           WHERE ${txWhere}
           GROUP BY u.id, u.full_name, r.name
           ORDER BY gross_collections DESC`,
          txParams
        ),
        query(
          `SELECT pt.payment_method,
                  COUNT(*)::int AS transaction_count,
                  COALESCE(SUM(pt.amount_paid), 0)::float AS gross_collections
           FROM payment_transactions pt
           WHERE ${txWhere}
           GROUP BY pt.payment_method
           ORDER BY gross_collections DESC`,
          txParams
        ),
        query(
          `SELECT a.id AS appointment_id, to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
                  t.token_number, p.full_name AS patient_name, p.phone AS patient_phone,
                  d.full_name AS doctor_name, ct.name AS consultation_type_name,
                  a.fee_amount::float AS billable_fee,
                  COALESCE(SUM(pt.amount_paid), 0)::float AS paid_amount,
                  GREATEST(0, a.fee_amount - COALESCE(SUM(pt.amount_paid), 0))::float AS balance_due
           FROM appointments a
           JOIN patients p ON p.id = a.patient_id
           JOIN doctors d ON d.id = a.doctor_id
           JOIN consultation_types ct ON ct.id = a.consultation_type_id
           LEFT JOIN tokens t ON t.appointment_id = a.id
           LEFT JOIN payment_transactions pt ON pt.appointment_id = a.id
           WHERE a.appointment_date BETWEEN $1 AND $2
             AND a.status NOT IN ('CANCELLED', 'RESCHEDULED')
             ${clinicId ? 'AND a.clinic_id = $3' : ''}
           GROUP BY a.id, t.token_number, p.full_name, p.phone, d.full_name, ct.name
           HAVING a.fee_amount > COALESCE(SUM(pt.amount_paid), 0)
           ORDER BY a.appointment_date DESC
           LIMIT 50`,
          clinicId ? [fromDate, toDate, clinicId] : [fromDate, toDate]
        ),
      ]);

      const gross = Number(summaryTxRes.rows[0]?.gross_collections ?? 0);
      const refunds = Number(summaryRefRes.rows[0]?.total_refunds ?? 0);
      const outstandingTotal = outstandingRes.rows.reduce(
        (sum, row) => sum + Number(row.balance_due || 0),
        0
      );

      return reply.send({
        success: true,
        data: {
          range: { from: fromDate, to: toDate, preset },
          summary: {
            ...summaryTxRes.rows[0],
            total_refunds: refunds,
            refund_count: Number(summaryRefRes.rows[0]?.refund_count ?? 0),
            net_collections: Number((gross - refunds).toFixed(2)),
            outstanding_amount: Number(outstandingTotal.toFixed(2)),
            outstanding_count: outstandingRes.rows.length,
          },
          dailyRevenue: dailyRes.rows,
          weeklyRevenue: weeklyRes.rows,
          monthlyRevenue: monthlyRes.rows,
          yearlyRevenue: yearlyRes.rows,
          doctorRevenue: doctorRevRes.rows,
          treatmentRevenue: treatmentRevRes.rows,
          receptionistRevenue: receptionistRevRes.rows,
          paymentMethodBreakdown: methodRevRes.rows,
          outstandingAppointments: outstandingRes.rows,
        },
      });
    }
  );

  fastify.get(
    '/patients',
    { preHandler: [authenticate, authorizePermission('analytics', 'view')] },
    async (request, reply) => {
      const q = request.query as { preset?: string; from?: string; to?: string; clinicId?: string };
      const { from: fromDate, to: toDate, preset } = resolveDatePresetRange(q);
      const clinicId =
        request.user!.role === 'SUPER_ADMIN' ? q.clinicId || null : request.user!.clinicId;

      const cParams: unknown[] = [fromDate, toDate];
      const cFilter = clinicId ? `AND clinic_id = $3` : '';
      const aClinicFilter = clinicId ? `AND a.clinic_id = $3` : '';
      if (clinicId) cParams.push(clinicId);

      const [
        summaryRes,
        dailyNewRes,
        weeklyNewRes,
        monthlyNewRes,
        doctorPatientRes,
        treatmentPatientRes,
      ] = await Promise.all([
        query(
          `SELECT
             (SELECT COUNT(*)::int FROM patients WHERE TRUE ${cFilter.replace('$3', clinicId ? '$3' : '')}) AS total_registered_patients,
             (SELECT COUNT(*)::int FROM patients WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date ${cFilter}) AS new_patients_in_range,
             (SELECT COUNT(DISTINCT a.patient_id)::int FROM appointments a
              WHERE a.appointment_date BETWEEN $1 AND $2 ${aClinicFilter}
                AND (SELECT COUNT(*) FROM appointments a2 WHERE a2.patient_id = a.patient_id) > 1) AS returning_patients,
             (SELECT COUNT(DISTINCT a.patient_id)::int FROM appointments a
              WHERE a.appointment_date BETWEEN $1 AND $2 ${aClinicFilter} AND a.booking_source = 'ONLINE') AS online_patient_count,
             (SELECT COUNT(DISTINCT a.patient_id)::int FROM appointments a
              WHERE a.appointment_date BETWEEN $1 AND $2 ${aClinicFilter} AND a.booking_source = 'RECEPTION') AS reception_patient_count,
             (SELECT COALESCE(ROUND((COUNT(*) FILTER (WHERE a.status = 'CANCELLED')::numeric * 100.0) / NULLIF(COUNT(*), 0), 2), 0)::float
              FROM appointments a WHERE a.appointment_date BETWEEN $1 AND $2 ${aClinicFilter}) AS cancellation_rate,
             (SELECT COALESCE(ROUND((COUNT(*) FILTER (WHERE a.status = 'NO_SHOW')::numeric * 100.0) / NULLIF(COUNT(*), 0), 2), 0)::float
              FROM appointments a WHERE a.appointment_date BETWEEN $1 AND $2 ${aClinicFilter}) AS no_show_rate`,
          cParams
        ),
        query(
          `SELECT to_char((created_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS date,
                  COUNT(*)::int AS new_patients
           FROM patients
           WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date ${cFilter}
           GROUP BY 1 ORDER BY 1 ASC`,
          cParams
        ),
        query(
          `SELECT to_char(DATE_TRUNC('week', created_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD') AS week_start,
                  COUNT(*)::int AS new_patients
           FROM patients
           WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date ${cFilter}
           GROUP BY 1 ORDER BY 1 ASC`,
          cParams
        ),
        query(
          `SELECT to_char(DATE_TRUNC('month', created_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM') AS month,
                  COUNT(*)::int AS new_patients
           FROM patients
           WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date ${cFilter}
           GROUP BY 1 ORDER BY 1 ASC`,
          cParams
        ),
        query(
          `SELECT d.id AS doctor_id, d.full_name AS doctor_name, d.specialization,
                  COUNT(DISTINCT a.patient_id)::int AS unique_patients,
                  COUNT(a.id)::int AS total_visits
           FROM doctors d
           LEFT JOIN appointments a ON a.doctor_id = d.id AND a.appointment_date BETWEEN $1 AND $2
           WHERE d.is_active = TRUE ${clinicId ? 'AND d.clinic_id = $3' : ''}
           GROUP BY d.id ORDER BY unique_patients DESC`,
          cParams
        ),
        query(
          `SELECT ct.id AS consultation_type_id, ct.name AS consultation_type_name,
                  COUNT(DISTINCT a.patient_id)::int AS unique_patients,
                  COUNT(a.id)::int AS total_visits
           FROM consultation_types ct
           LEFT JOIN appointments a ON a.consultation_type_id = ct.id AND a.appointment_date BETWEEN $1 AND $2
           WHERE ct.is_active = TRUE ${clinicId ? 'AND ct.clinic_id = $3' : ''}
           GROUP BY ct.id ORDER BY unique_patients DESC`,
          cParams
        ),
      ]);

      return reply.send({
        success: true,
        data: {
          range: { from: fromDate, to: toDate, preset },
          summary: summaryRes.rows[0],
          newPatientsDaily: dailyNewRes.rows,
          newPatientsWeekly: weeklyNewRes.rows,
          newPatientsMonthly: monthlyNewRes.rows,
          doctorWisePatientCount: doctorPatientRes.rows,
          treatmentWisePatientCount: treatmentPatientRes.rows,
        },
      });
    }
  );

  fastify.get(
    '/consultations',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'DOCTOR')] },
    async (request, reply) => {
      const q = request.query as { from?: string; to?: string; clinicId?: string };
      const toDate = q.to || getClinicDateStr();
      const fromDate =
        q.from || getClinicDateStr(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
      const clinicId =
        request.user!.role === 'SUPER_ADMIN' ? q.clinicId || null : request.user!.clinicId;

      const params: unknown[] = [fromDate, toDate];
      const clinicFilter = clinicId ? `AND cs.clinic_id = $3` : '';
      if (clinicId) params.push(clinicId);

      const byTypeRes = await query(
        `SELECT ct.id AS consultation_type_id,
                ct.name AS consultation_type_name,
                ct.estimated_duration_minutes AS configured_duration,
                COUNT(cs.id)::int AS sample_count,
                COALESCE(ROUND(AVG(cs.actual_duration_minutes)::numeric, 1), ct.estimated_duration_minutes)::float AS avg_actual_duration,
                COALESCE(ROUND(MIN(cs.actual_duration_minutes)::numeric, 1), 0)::float AS min_duration,
                COALESCE(ROUND(MAX(cs.actual_duration_minutes)::numeric, 1), 0)::float AS max_duration
         FROM consultation_types ct
         LEFT JOIN consultation_sessions cs
           ON cs.consultation_type_id = ct.id
          AND cs.completed_at IS NOT NULL
          AND cs.completed_at::date BETWEEN $1 AND $2
          ${clinicFilter}
         WHERE ct.is_active = TRUE
         GROUP BY ct.id
         ORDER BY ct.name ASC`,
        params
      );

      return reply.send({
        success: true,
        data: {
          range: { from: fromDate, to: toDate },
          byConsultationType: byTypeRes.rows,
        },
      });
    }
  );

  fastify.get(
    '/waiting-times',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST')] },
    async (request, reply) => {
      const q = request.query as { from?: string; to?: string; clinicId?: string };
      const toDate = q.to || getClinicDateStr();
      const fromDate =
        q.from || getClinicDateStr(new Date(Date.now() - 14 * 24 * 60 * 60 * 1000));
      const clinicId =
        request.user!.role === 'SUPER_ADMIN' ? q.clinicId || null : request.user!.clinicId;

      const params: unknown[] = [fromDate, toDate];
      const clinicFilter = clinicId ? `AND t.clinic_id = $3` : '';
      if (clinicId) params.push(clinicId);

      const res = await query(
        `SELECT to_char(t.appointment_date, 'YYYY-MM-DD') AS date,
                COUNT(*)::int AS seen_count,
                COALESCE(ROUND(AVG(GREATEST(0, EXTRACT(EPOCH FROM (t.consultation_started_at - t.checked_in_at)) / 60.0))::numeric, 1), 0)::float AS avg_wait_minutes,
                COALESCE(ROUND(MAX(GREATEST(0, EXTRACT(EPOCH FROM (t.consultation_started_at - t.checked_in_at)) / 60.0))::numeric, 1), 0)::float AS max_wait_minutes
         FROM tokens t
         WHERE t.appointment_date BETWEEN $1 AND $2
           AND t.checked_in_at IS NOT NULL
           AND t.consultation_started_at IS NOT NULL
           ${clinicFilter}
         GROUP BY t.appointment_date
         ORDER BY t.appointment_date ASC`,
        params
      );

      return reply.send({
        success: true,
        data: {
          range: { from: fromDate, to: toDate },
          dailyWaitingTimes: res.rows,
        },
      });
    }
  );
}
