import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CreditCard, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SourceBadge, StatusBadge } from '../components/ui/Badge';
import { SectionCard } from '../components/ui/DataCard';
import { PaginationBar } from '../components/ui/DataTable';
import { ErrorState, LoadingState } from '../components/ui/Feedback';
import { Modal } from '../components/ui/Modal';
import { api, getApiErrorMessage } from '../lib/api';
import { formatClinicTime12h, getTodayDateStr } from '../lib/date';
import type { Appointment, Doctor } from '../types';

interface AppointmentAdminRow extends Appointment {
  fee_amount?: number;
  amount_paid_total?: number;
  refunded_total?: number;
  patient_code?: string;
}

export function AdminAppointmentsPage() {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(getTodayDateStr());
  const [doctorId, setDoctorId] = useState('');
  const [bookingSource, setBookingSource] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentAdminRow | null>(null);
  const [reschedDate, setReschedDate] = useState(getTodayDateStr());

  const doctorsQuery = useQuery({
    queryKey: ['doctors'],
    queryFn: async () => (await api.get<{ data: Doctor[] }>('/doctors')).data.data,
  });

  const apptsQuery = useQuery({
    queryKey: ['admin-appointments', date, doctorId, bookingSource, status, page],
    queryFn: async () =>
      (
        await api.get<{
          data: AppointmentAdminRow[];
          meta: { page: number; limit: number; total: number };
        }>('/appointments', {
          params: {
            date: date || undefined,
            doctorId: doctorId || undefined,
            bookingSource: bookingSource || undefined,
            status: status || undefined,
            page,
            limit: 25,
          },
        })
      ).data,
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.patch(`/appointments/${id}/cancel`, { reason: 'Cancelled by clinic admin' });
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Appointment cancelled and queue recalculated.');
      queryClient.invalidateQueries({ queryKey: ['admin-appointments'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const rescheduleMutation = useMutation({
    mutationFn: async () => {
      if (!rescheduleTarget) return;
      await api.patch(`/appointments/${rescheduleTarget.id}/reschedule`, {
        newDate: reschedDate,
        reason: 'Rescheduled by clinic admin',
      });
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Appointment moved to selected date with a fresh token.');
      setRescheduleTarget(null);
      queryClient.invalidateQueries({ queryKey: ['admin-appointments'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const rows = apptsQuery.data?.data || [];
  const meta = apptsQuery.data?.meta || { page: 1, limit: 25, total: 0 };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Token & Appointment Management
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Centralized online + reception sequential token log, dynamic consultation time
            estimates, fee snapshots, and payment status.
          </p>
        </div>
        <Link
          to="/reception"
          className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
        >
          Open Live Reception Desk →
        </Link>
      </div>

      {msg && (
        <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          {msg}
        </div>
      )}
      {err && <ErrorState message={err} />}

      <SectionCard title="Filter Appointments & Tokens">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-4 text-xs">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Date</label>
            <div className="flex gap-1">
              <input
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
              {date && (
                <button
                  type="button"
                  onClick={() => setDate('')}
                  className="px-2 py-1 text-[11px] border border-slate-300 rounded-lg"
                >
                  All
                </button>
              )}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Doctor</label>
            <select
              value={doctorId}
              onChange={(e) => {
                setDoctorId(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Doctors</option>
              {(doctorsQuery.data || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Source</label>
            <select
              value={bookingSource}
              onChange={(e) => {
                setBookingSource(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Sources</option>
              <option value="ONLINE">Online</option>
              <option value="RECEPTION">Reception</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Statuses</option>
              <option value="CONFIRMED">Confirmed (Pre-Arrival)</option>
              <option value="WAITING">Waiting</option>
              <option value="IN_CONSULTATION">In Consultation</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="NO_SHOW">No-Show</option>
              <option value="RESCHEDULED">Rescheduled</option>
            </select>
          </div>
        </div>

        {apptsQuery.isLoading ? (
          <LoadingState label="Loading appointments..." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-3 font-medium">Token / Pos</th>
                    <th className="py-2 pr-3 font-medium">Date & Booked</th>
                    <th className="py-2 pr-3 font-medium">Patient</th>
                    <th className="py-2 pr-3 font-medium">Doctor & Treatment</th>
                    <th className="py-2 pr-3 font-medium">Source</th>
                    <th className="py-2 pr-3 font-medium">Est. Time</th>
                    <th className="py-2 pr-3 font-medium text-right">Fee / Paid</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((a) => {
                    const canModify = ['CONFIRMED', 'BOOKED', 'ARRIVED', 'WAITING'].includes(
                      a.status
                    );
                    const netPaid = Number(a.amount_paid_total ?? 0) - Number(a.refunded_total ?? 0);
                    return (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3 font-mono font-semibold text-teal-800">
                          {a.token_number}
                          {a.queue_position > 0 && (
                            <span className="ml-1 text-[10px] text-slate-500">
                              (#{a.queue_position})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          <div className="font-mono">{a.appointment_date}</div>
                          <div className="text-[11px] text-slate-500">
                            {a.booked_at ? formatClinicTime12h(a.booked_at) : '—'}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">{a.patient_name}</div>
                          <div className="text-[11px] text-slate-500">{a.patient_phone}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">{a.doctor_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {a.consultation_type_name}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <SourceBadge source={a.booking_source} />
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-700">
                          {a.estimated_consultation_at
                            ? formatClinicTime12h(a.estimated_consultation_at)
                            : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          ₹{Number(a.fee_amount ?? 0)} /{' '}
                          <span className="text-emerald-700">₹{netPaid}</span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge status={a.status} />
                        </td>
                        <td className="py-2.5 text-right space-x-1 whitespace-nowrap">
                          {!['CANCELLED', 'RESCHEDULED'].includes(a.status) && (
                            <Link
                              to={`/admin/payments?appointmentId=${a.id}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-teal-200 text-teal-800 rounded hover:bg-teal-50"
                            >
                              <CreditCard className="h-3 w-3" /> Pay
                            </Link>
                          )}
                          {canModify && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setRescheduleTarget(a);
                                  setReschedDate(a.appointment_date);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-slate-300 rounded hover:bg-slate-50"
                              >
                                <CalendarClock className="h-3 w-3" /> Move
                              </button>
                              <button
                                type="button"
                                onClick={() => cancelMutation.mutate(a.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-rose-200 text-rose-700 rounded hover:bg-rose-50"
                              >
                                <XCircle className="h-3 w-3" /> Cancel
                              </button>
                            </>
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

      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title={`Reschedule Token ${rescheduleTarget?.token_number || ''}`}
        maxWidth="max-w-sm"
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">New Appointment Date</label>
            <input
              type="date"
              min={getTodayDateStr()}
              value={reschedDate}
              onChange={(e) => setReschedDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRescheduleTarget(null)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={rescheduleMutation.isPending}
              onClick={() => rescheduleMutation.mutate()}
              className="px-4 py-1.5 font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Confirm Reschedule
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
