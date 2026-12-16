import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Receipt, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SectionCard } from '../components/ui/DataCard';
import { PaginationBar, TableToolbar } from '../components/ui/DataTable';
import { ErrorState, LoadingState } from '../components/ui/Feedback';
import { Modal } from '../components/ui/Modal';
import { ReceiptModal } from '../components/ui/ReceiptModal';
import { api, getApiErrorMessage } from '../lib/api';
import { formatClinicTime12h, getTodayDateStr } from '../lib/date';
import type { Appointment } from '../types';

interface PaymentTxRow {
  id: string;
  appointment_id: string;
  patient_id: string;
  patient_name: string;
  patient_code: string;
  doctor_name: string;
  consultation_type_name: string;
  appointment_date: string;
  token_number: string | null;
  consultation_fee: number;
  discount_amount: number;
  tax_amount: number;
  final_amount: number;
  amount_paid: number;
  balance_amount: number;
  refunded_amount: number;
  payment_method: string;
  payment_status: string;
  transaction_reference: string | null;
  payment_date: string;
  recorded_by_name: string | null;
  receipt_id: string;
  receipt_number: string;
}

export function AdminPaymentsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const preselectedApptId = searchParams.get('appointmentId') || '';

  const [search, setSearch] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [page, setPage] = useState(1);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [showRecordModal, setShowRecordModal] = useState(Boolean(preselectedApptId));
  const [selectedApptId, setSelectedApptId] = useState(preselectedApptId);
  const [payForm, setPayForm] = useState({
    consultationFee: 0,
    discountAmount: 0,
    taxAmount: 0,
    amountPaid: 0,
    paymentMethod: 'UPI' as 'CASH' | 'UPI' | 'CARD' | 'ONLINE_GATEWAY' | 'OTHER',
    transactionReference: '',
    notes: '',
  });

  const [refundTarget, setRefundTarget] = useState<PaymentTxRow | null>(null);
  const [refundForm, setRefundForm] = useState({
    refundAmount: 0,
    refundMethod: 'CASH' as 'CASH' | 'UPI' | 'CARD' | 'ONLINE_GATEWAY' | 'OTHER',
    refundReference: '',
    reason: '',
  });

  const [activeReceiptId, setActiveReceiptId] = useState<string | null>(null);

  const paymentsQuery = useQuery({
    queryKey: ['admin-payments', search, paymentMethod, paymentStatus, page],
    queryFn: async () =>
      (
        await api.get<{
          data: PaymentTxRow[];
          meta: { page: number; limit: number; total: number };
        }>('/payments', {
          params: {
            search: search || undefined,
            paymentMethod: paymentMethod || undefined,
            paymentStatus: paymentStatus || undefined,
            page,
            limit: 20,
          },
        })
      ).data,
  });

  const recentApptsQuery = useQuery({
    queryKey: ['recent-payable-appointments'],
    enabled: showRecordModal,
    queryFn: async () =>
      (
        await api.get<{ data: Array<Appointment & { fee_amount?: number; amount_paid_total?: number }> }>(
          '/appointments',
          { params: { limit: 40 } }
        )
      ).data.data,
  });

  const apptPaymentSummaryQuery = useQuery({
    queryKey: ['appointment-payment-summary', selectedApptId],
    enabled: Boolean(showRecordModal && selectedApptId),
    queryFn: async () =>
      (
        await api.get<{
          data: {
            summary: {
              consultationFee: number;
              balanceAmount: number;
              finalAmount: number;
            };
          };
        }>(`/payments/appointment/${selectedApptId}`)
      ).data.data,
  });

  useEffect(() => {
    if (apptPaymentSummaryQuery.data) {
      const s = apptPaymentSummaryQuery.data.summary;
      setPayForm((prev) => ({
        ...prev,
        consultationFee: s.consultationFee,
        amountPaid: s.balanceAmount > 0 ? s.balanceAmount : s.consultationFee,
      }));
    }
  }, [apptPaymentSummaryQuery.data]);

  const recordMutation = useMutation({
    mutationFn: async () => {
      if (!selectedApptId) throw new Error('Select an appointment');
      const res = await api.post<{ data: { receipt: { id: string; receipt_number: string } } }>(
        '/payments',
        {
          appointmentId: selectedApptId,
          consultationFee: Number(payForm.consultationFee),
          discountAmount: Number(payForm.discountAmount),
          taxAmount: Number(payForm.taxAmount),
          amountPaid: Number(payForm.amountPaid),
          paymentMethod: payForm.paymentMethod,
          transactionReference: payForm.transactionReference || undefined,
          idempotencyKey: `PAY-${selectedApptId}-${Date.now()}`,
          notes: payForm.notes || undefined,
        }
      );
      return res.data.data;
    },
    onSuccess: (data) => {
      setErr(null);
      setMsg(`Payment recorded & Receipt ${data.receipt.receipt_number} generated.`);
      setShowRecordModal(false);
      if (preselectedApptId) setSearchParams({});
      setActiveReceiptId(data.receipt.id);
      queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
      queryClient.invalidateQueries({ queryKey: ['appointment-payment-summary'] });
      queryClient.invalidateQueries({ queryKey: ['admin-analytics'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const refundMutation = useMutation({
    mutationFn: async () => {
      if (!refundTarget) return;
      await api.post(`/payments/${refundTarget.id}/refund`, {
        refundAmount: Number(refundForm.refundAmount),
        refundMethod: refundForm.refundMethod,
        refundReference: refundForm.refundReference || undefined,
        reason: refundForm.reason,
      });
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Refund processed and logged cleanly to audit trail.');
      setRefundTarget(null);
      queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
      queryClient.invalidateQueries({ queryKey: ['admin-analytics'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const rows = paymentsQuery.data?.data || [];
  const meta = paymentsQuery.data?.meta || { page: 1, limit: 20, total: 0 };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Payment & Receipt Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Record consultation collections, prevent duplicate transactions, issue sequential clinic
            receipts, and process audited refunds.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowRecordModal(true);
            if (!selectedApptId && recentApptsQuery.data?.[0]) {
              setSelectedApptId(recentApptsQuery.data[0].id);
            }
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" /> Record Payment
        </button>
      </div>

      {msg && (
        <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          {msg}
        </div>
      )}
      {err && <ErrorState message={err} />}

      <SectionCard title="Financial Transactions Ledger" subtitle={`Today (IST): ${getTodayDateStr()}`}>
        <TableToolbar
          search={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search by patient name, phone, token, receipt #, or reference..."
        >
          <select
            value={paymentMethod}
            onChange={(e) => {
              setPaymentMethod(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Methods</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
            <option value="ONLINE_GATEWAY">Online Gateway</option>
            <option value="OTHER">Other</option>
          </select>
          <select
            value={paymentStatus}
            onChange={(e) => {
              setPaymentStatus(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Statuses</option>
            <option value="PAID">PAID</option>
            <option value="PARTIALLY_PAID">PARTIALLY_PAID</option>
            <option value="REFUNDED">REFUNDED</option>
            <option value="PARTIALLY_REFUNDED">PARTIALLY_REFUNDED</option>
          </select>
        </TableToolbar>

        {paymentsQuery.isLoading ? (
          <LoadingState label="Loading payment transactions..." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-3 font-medium">Receipt # & Date</th>
                    <th className="py-2 pr-3 font-medium">Patient & Token</th>
                    <th className="py-2 pr-3 font-medium">Doctor & Treatment</th>
                    <th className="py-2 pr-3 font-medium">Method / Ref</th>
                    <th className="py-2 pr-3 font-medium text-right">Paid / Refunded</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Recorded By</th>
                    <th className="py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((tx) => {
                    const maxRefundable = Number(tx.amount_paid) - Number(tx.refunded_amount);
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3">
                          <div className="font-mono font-semibold text-teal-800">
                            {tx.receipt_number}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {formatClinicTime12h(tx.payment_date)}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">{tx.patient_name}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {tx.token_number || '—'} · {tx.appointment_date}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-800">{tx.doctor_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {tx.consultation_type_name}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="font-semibold text-slate-800">{tx.payment_method}</span>
                          {tx.transaction_reference && (
                            <div className="text-[11px] font-mono text-slate-500">
                              {tx.transaction_reference}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          <div className="font-semibold text-emerald-700">
                            ₹{Number(tx.amount_paid).toFixed(2)}
                          </div>
                          {Number(tx.refunded_amount) > 0 && (
                            <div className="text-[11px] text-rose-700">
                              -₹{Number(tx.refunded_amount).toFixed(2)} ref
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-800 border border-slate-200">
                            {tx.payment_status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">{tx.recorded_by_name || '—'}</td>
                        <td className="py-2.5 text-right space-x-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setActiveReceiptId(tx.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-slate-300 rounded hover:bg-slate-50"
                          >
                            <Receipt className="h-3 w-3" /> Receipt
                          </button>
                          {maxRefundable > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefundTarget(tx);
                                setRefundForm({
                                  refundAmount: maxRefundable,
                                  refundMethod: tx.payment_method as
                                    | 'CASH'
                                    | 'UPI'
                                    | 'CARD'
                                    | 'ONLINE_GATEWAY'
                                    | 'OTHER',
                                  refundReference: '',
                                  reason: '',
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-rose-200 text-rose-700 rounded hover:bg-rose-50"
                            >
                              <RotateCcw className="h-3 w-3" /> Refund
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={meta.page}
              limit={meta.limit}
              total={meta.total}
              onPageChange={setPage}
            />
          </>
        )}
      </SectionCard>

      {/* Record Payment Modal */}
      <Modal
        open={showRecordModal}
        onClose={() => setShowRecordModal(false)}
        title="Record Appointment Payment"
        subtitle="Uses snapshotted consultation fee to preserve historical billing accuracy"
        maxWidth="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            recordMutation.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">Select Appointment *</label>
            <select
              required
              value={selectedApptId}
              onChange={(e) => setSelectedApptId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Choose patient token / appointment...</option>
              {(recentApptsQuery.data || [])
                .filter((a) => !['CANCELLED', 'RESCHEDULED'].includes(a.status))
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.appointment_date} · {a.token_number} — {a.patient_name} ({a.doctor_name},
                    Fee ₹{Number(a.fee_amount ?? 0)}, Paid ₹{Number(a.amount_paid_total ?? 0)})
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Consultation Fee (₹)</label>
              <input
                type="number"
                min={0}
                value={payForm.consultationFee}
                onChange={(e) =>
                  setPayForm({ ...payForm, consultationFee: Number(e.target.value) })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Discount (₹)</label>
              <input
                type="number"
                min={0}
                value={payForm.discountAmount}
                onChange={(e) =>
                  setPayForm({ ...payForm, discountAmount: Number(e.target.value) })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tax (₹)</label>
              <input
                type="number"
                min={0}
                value={payForm.taxAmount}
                onChange={(e) => setPayForm({ ...payForm, taxAmount: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Amount Paid Now (₹) *</label>
              <input
                type="number"
                min={1}
                step="0.01"
                required
                value={payForm.amountPaid}
                onChange={(e) => setPayForm({ ...payForm, amountPaid: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Payment Method *</label>
              <select
                value={payForm.paymentMethod}
                onChange={(e) =>
                  setPayForm({
                    ...payForm,
                    paymentMethod: e.target.value as
                      | 'CASH'
                      | 'UPI'
                      | 'CARD'
                      | 'ONLINE_GATEWAY'
                      | 'OTHER',
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Debit / Credit Card</option>
                <option value="ONLINE_GATEWAY">Online Payment Gateway</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Transaction Reference
              </label>
              <input
                type="text"
                placeholder="UPI ID / Card auth #"
                value={payForm.transactionReference}
                onChange={(e) =>
                  setPayForm({ ...payForm, transactionReference: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowRecordModal(false)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={recordMutation.isPending}
              className="px-4 py-1.5 font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              {recordMutation.isPending ? 'Recording...' : 'Record Payment & Receipt'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Refund Modal */}
      <Modal
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title={`Process Refund: ${refundTarget?.receipt_number || ''}`}
        maxWidth="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            refundMutation.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Refund Amount (₹) *</label>
              <input
                type="number"
                step="0.01"
                required
                value={refundForm.refundAmount}
                onChange={(e) =>
                  setRefundForm({ ...refundForm, refundAmount: Number(e.target.value) })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Refund Method *</label>
              <select
                value={refundForm.refundMethod}
                onChange={(e) =>
                  setRefundForm({
                    ...refundForm,
                    refundMethod: e.target.value as
                      | 'CASH'
                      | 'UPI'
                      | 'CARD'
                      | 'ONLINE_GATEWAY'
                      | 'OTHER',
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
                <option value="ONLINE_GATEWAY">Online Gateway</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Reason for Refund *</label>
            <input
              type="text"
              required
              minLength={3}
              value={refundForm.reason}
              onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setRefundTarget(null)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={refundMutation.isPending}
              className="px-4 py-1.5 font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700"
            >
              Confirm Refund
            </button>
          </div>
        </form>
      </Modal>

      <ReceiptModal receiptOrTxId={activeReceiptId} onClose={() => setActiveReceiptId(null)} />
    </div>
  );
}
