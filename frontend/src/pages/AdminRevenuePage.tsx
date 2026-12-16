import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { IndianRupee, TrendingUp, RotateCcw, Clock, Download, Wallet } from 'lucide-react';
import { api } from '../lib/api';
import { KpiCard, SectionCard } from '../components/ui/DataCard';
import { DateRangeFilter, computePresetDates, type DatePreset } from '../components/ui/DateRangeFilter';
import { HorizontalBarChart } from '../components/ui/AnalyticsChart';

interface RevenueSummary {
  gross_collections: number;
  total_refunds: number;
  refund_count: number;
  net_collections: number;
  total_discount: number;
  total_tax: number;
  transaction_count: number;
  cash_collections: number;
  upi_collections: number;
  card_collections: number;
  online_gateway_collections: number;
  other_collections: number;
  outstanding_amount: number;
  outstanding_count: number;
}

interface RevenueResponse {
  range: { from: string; to: string; preset: string };
  summary: RevenueSummary;
  dailyRevenue: Array<{
    period: string;
    gross_collections: number;
    total_refunds: number;
    net_collections: number;
    transaction_count: number;
  }>;
  weeklyRevenue: Array<{
    week_start: string;
    gross_collections: number;
    transaction_count: number;
  }>;
  monthlyRevenue: Array<{
    month: string;
    gross_collections: number;
    transaction_count: number;
  }>;
  yearlyRevenue: Array<{
    year: string;
    gross_collections: number;
    transaction_count: number;
  }>;
  doctorRevenue: Array<{
    doctor_id: string;
    doctor_name: string;
    specialization: string;
    gross_collections: number;
    total_refunds: number;
    net_collections: number;
    paid_appointments: number;
  }>;
  treatmentRevenue: Array<{
    consultation_type_id: string;
    consultation_type_name: string;
    category: string | null;
    gross_collections: number;
    total_refunds: number;
    net_collections: number;
    payment_count: number;
  }>;
  receptionistRevenue: Array<{
    user_id: string;
    staff_name: string;
    role: string;
    payment_count: number;
    gross_collections: number;
    cash_collections: number;
    upi_collections: number;
  }>;
  paymentMethodBreakdown: Array<{
    payment_method: string;
    transaction_count: number;
    gross_collections: number;
  }>;
  outstandingAppointments: Array<{
    appointment_id: string;
    appointment_date: string;
    token_number: string | null;
    patient_name: string;
    patient_phone: string;
    doctor_name: string;
    consultation_type_name: string;
    billable_fee: number;
    paid_amount: number;
    balance_due: number;
  }>;
}

interface DoctorOption {
  id: string;
  full_name: string;
}

function formatInr(amount: number) {
  return `₹${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function AdminRevenuePage() {
  const navigate = useNavigate();
  const initialRange = computePresetDates('this_month');
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [fromDate, setFromDate] = useState(initialRange.from);
  const [toDate, setToDate] = useState(initialRange.to);
  const [doctorId, setDoctorId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [trendTab, setTrendTab] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');

  const { data: doctors = [] } = useQuery<DoctorOption[]>({
    queryKey: ['admin-doctors-options'],
    queryFn: async () => (await api.get('/doctors?includeInactive=true')).data.data,
  });

  const { data, isLoading } = useQuery<RevenueResponse>({
    queryKey: ['admin-revenue', preset, fromDate, toDate, doctorId, paymentMethod],
    queryFn: async () => {
      const res = await api.get('/analytics/revenue', {
        params: {
          preset,
          from: fromDate,
          to: toDate,
          ...(doctorId ? { doctorId } : {}),
          ...(paymentMethod ? { paymentMethod } : {}),
        },
      });
      return res.data.data;
    },
  });

  const summary = data?.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Revenue & Accounts</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Verified payment transactions, refunds, tax/discounts, collector totals, and pending balances.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/admin/exports')}
          className="inline-flex items-center gap-1.5 px-3 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg"
        >
          <Download className="h-3.5 w-3.5" />
          Export Financial Reports
        </button>
      </div>

      <div className="surface-card p-4 flex flex-wrap items-center justify-between gap-3">
        <DateRangeFilter
          preset={preset}
          fromDate={fromDate}
          toDate={toDate}
          onPresetChange={(next) => {
            setPreset(next);
            if (next !== 'custom') {
              const r = computePresetDates(next);
              setFromDate(r.from);
              setToDate(r.to);
            }
          }}
          onFromChange={(v) => {
            setPreset('custom');
            setFromDate(v);
          }}
          onToChange={(v) => {
            setPreset('custom');
            setToDate(v);
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={doctorId}
            onChange={(e) => setDoctorId(e.target.value)}
            className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-700"
          >
            <option value="">All Doctors</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.full_name}
              </option>
            ))}
          </select>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-700"
          >
            <option value="">All Payment Methods</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
            <option value="ONLINE_GATEWAY">Online Gateway</option>
            <option value="OTHER">Other</option>
          </select>
        </div>
      </div>

      {isLoading || !summary ? (
        <div className="surface-card p-8 text-center text-xs text-slate-500">
          Loading financial analytics...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Gross Collections"
              value={formatInr(summary.gross_collections)}
              subtext={`${summary.transaction_count} verified transactions`}
              icon={<IndianRupee className="h-4 w-4 text-teal-700" />}
            />
            <KpiCard
              label="Net Revenue"
              value={formatInr(summary.net_collections)}
              subtext={`Discount ₹${summary.total_discount.toFixed(2)} • Tax ₹${summary.total_tax.toFixed(2)}`}
              icon={<TrendingUp className="h-4 w-4 text-emerald-700" />}
              tone="emerald"
            />
            <KpiCard
              label="Total Refunds"
              value={formatInr(summary.total_refunds)}
              subtext={`${summary.refund_count} completed refunds`}
              icon={<RotateCcw className="h-4 w-4 text-rose-600" />}
              tone="rose"
            />
            <KpiCard
              label="Outstanding Balance"
              value={formatInr(summary.outstanding_amount)}
              subtext={`${summary.outstanding_count} unpaid/partial appointments`}
              icon={<Clock className="h-4 w-4 text-amber-600" />}
              tone="amber"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SectionCard
              title="Collection Trend"
              subtitle="Verified payment transactions excluding unpaid bookings"
              actions={
                <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
                  {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setTrendTab(tab)}
                      className={`px-2.5 py-1 text-[11px] font-semibold capitalize ${
                        trendTab === tab
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              }
            >
              {trendTab === 'daily' && (
                <HorizontalBarChart
                  valuePrefix="₹"
                  primaryLabel="Gross"
                  secondaryLabel="Net"
                  items={data.dailyRevenue.slice(-14).map((r) => ({
                    label: r.period,
                    value: r.gross_collections,
                    secondaryValue: r.net_collections,
                    hint: `${r.transaction_count} tx`,
                  }))}
                />
              )}
              {trendTab === 'weekly' && (
                <HorizontalBarChart
                  valuePrefix="₹"
                  items={data.weeklyRevenue.map((r) => ({
                    label: `Week of ${r.week_start}`,
                    value: r.gross_collections,
                    hint: `${r.transaction_count} tx`,
                  }))}
                />
              )}
              {trendTab === 'monthly' && (
                <HorizontalBarChart
                  valuePrefix="₹"
                  items={data.monthlyRevenue.map((r) => ({
                    label: r.month,
                    value: r.gross_collections,
                    hint: `${r.transaction_count} tx`,
                  }))}
                />
              )}
              {trendTab === 'yearly' && (
                <HorizontalBarChart
                  valuePrefix="₹"
                  items={data.yearlyRevenue.map((r) => ({
                    label: r.year,
                    value: r.gross_collections,
                    hint: `${r.transaction_count} tx`,
                  }))}
                />
              )}
            </SectionCard>

            <SectionCard
              title="Payment Method Breakdown"
              subtitle="Distribution across Cash, UPI, Card, and Online Gateway"
              actions={<Wallet className="h-4 w-4 text-slate-400" />}
            >
              <HorizontalBarChart
                valuePrefix="₹"
                barColor="bg-sky-600"
                items={data.paymentMethodBreakdown.map((m) => ({
                  label: m.payment_method,
                  value: m.gross_collections,
                  hint: `${m.transaction_count} payments`,
                }))}
              />
              <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-slate-50 rounded-lg p-2">
                  <div className="text-[11px] text-slate-500">Cash</div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    {formatInr(summary.cash_collections)}
                  </div>
                </div>
                <div className="bg-slate-50 rounded-lg p-2">
                  <div className="text-[11px] text-slate-500">UPI</div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    {formatInr(summary.upi_collections)}
                  </div>
                </div>
                <div className="bg-slate-50 rounded-lg p-2">
                  <div className="text-[11px] text-slate-500">Card</div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    {formatInr(summary.card_collections)}
                  </div>
                </div>
                <div className="bg-slate-50 rounded-lg p-2">
                  <div className="text-[11px] text-slate-500">Online</div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    {formatInr(summary.online_gateway_collections)}
                  </div>
                </div>
              </div>
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SectionCard title="Doctor-wise Revenue" subtitle="Gross, refunds, and net earnings">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                      <th className="py-2 pr-3">Doctor</th>
                      <th className="py-2 px-2 text-right">Paid Appts</th>
                      <th className="py-2 px-2 text-right">Gross</th>
                      <th className="py-2 px-2 text-right">Refunds</th>
                      <th className="py-2 pl-2 text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.doctorRevenue.map((row) => (
                      <tr key={row.doctor_id}>
                        <td className="py-2 pr-3">
                          <div className="font-semibold text-slate-900">{row.doctor_name}</div>
                          <div className="text-[11px] text-slate-500">{row.specialization}</div>
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">{row.paid_appointments}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{formatInr(row.gross_collections)}</td>
                        <td className="py-2 px-2 text-right tabular-nums text-rose-600">
                          {formatInr(row.total_refunds)}
                        </td>
                        <td className="py-2 pl-2 text-right font-semibold text-teal-800 tabular-nums">
                          {formatInr(row.net_collections)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>

            <SectionCard title="Treatment-wise Revenue" subtitle="Collections by consultation type">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                      <th className="py-2 pr-3">Treatment</th>
                      <th className="py-2 px-2 text-right">Payments</th>
                      <th className="py-2 px-2 text-right">Gross</th>
                      <th className="py-2 pl-2 text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.treatmentRevenue.map((row) => (
                      <tr key={row.consultation_type_id}>
                        <td className="py-2 pr-3">
                          <div className="font-semibold text-slate-900">{row.consultation_type_name}</div>
                          <div className="text-[11px] text-slate-500">{row.category || 'General'}</div>
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">{row.payment_count}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{formatInr(row.gross_collections)}</td>
                        <td className="py-2 pl-2 text-right font-semibold text-teal-800 tabular-nums">
                          {formatInr(row.net_collections)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SectionCard title="Collector-wise Summary" subtitle="Reception & staff payment collections">
              {data.receptionistRevenue.length === 0 ? (
                <p className="text-xs text-slate-500">No recorded collections in selected range.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                        <th className="py-2 pr-3">Collector</th>
                        <th className="py-2 px-2 text-right">Count</th>
                        <th className="py-2 px-2 text-right">Cash</th>
                        <th className="py-2 px-2 text-right">UPI</th>
                        <th className="py-2 pl-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.receptionistRevenue.map((row) => (
                        <tr key={row.user_id}>
                          <td className="py-2 pr-3">
                            <div className="font-semibold text-slate-900">{row.staff_name}</div>
                            <div className="text-[11px] text-slate-500">{row.role}</div>
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums">{row.payment_count}</td>
                          <td className="py-2 px-2 text-right tabular-nums">{formatInr(row.cash_collections)}</td>
                          <td className="py-2 px-2 text-right tabular-nums">{formatInr(row.upi_collections)}</td>
                          <td className="py-2 pl-2 text-right font-semibold text-teal-800 tabular-nums">
                            {formatInr(row.gross_collections)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>

            <SectionCard
              title="Outstanding Balances"
              subtitle="Appointments with unpaid or partial billable balance"
            >
              {data.outstandingAppointments.length === 0 ? (
                <p className="text-xs text-emerald-700 font-medium">
                  All appointments in range are fully settled.
                </p>
              ) : (
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                        <th className="py-2 pr-2">Token / Date</th>
                        <th className="py-2 px-2">Patient</th>
                        <th className="py-2 px-2 text-right">Balance</th>
                        <th className="py-2 pl-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.outstandingAppointments.map((row) => (
                        <tr key={row.appointment_id}>
                          <td className="py-2 pr-2">
                            <div className="font-mono font-semibold text-slate-900">
                              {row.token_number || '-'}
                            </div>
                            <div className="text-[11px] text-slate-500">{row.appointment_date}</div>
                          </td>
                          <td className="py-2 px-2">
                            <div className="font-medium text-slate-900">{row.patient_name}</div>
                            <div className="text-[11px] text-slate-500">{row.doctor_name}</div>
                          </td>
                          <td className="py-2 px-2 text-right">
                            <div className="font-semibold text-rose-700 tabular-nums">
                              {formatInr(row.balance_due)}
                            </div>
                            <div className="text-[10px] text-slate-500 tabular-nums">
                              Paid {formatInr(row.paid_amount)} / {formatInr(row.billable_fee)}
                            </div>
                          </td>
                          <td className="py-2 pl-2 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/admin/payments?appointmentId=${row.appointment_id}`)
                              }
                              className="px-2 py-1 text-[11px] font-semibold bg-teal-50 text-teal-800 border border-teal-200 rounded hover:bg-teal-100"
                            >
                              Collect
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          </div>
        </>
      )}
    </div>
  );
}
