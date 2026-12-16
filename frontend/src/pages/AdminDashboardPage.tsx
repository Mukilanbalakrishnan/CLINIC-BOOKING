import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BadgeIndianRupee,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  Stethoscope,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardCard } from '../components/dashboard/DashboardCard';
import {
  DashboardChart,
  DashboardVerticalTrendChart,
} from '../components/dashboard/DashboardChart';
import { DashboardDataTable } from '../components/dashboard/DashboardDataTable';
import { DashboardQuickActions } from '../components/dashboard/DashboardQuickActions';
import { DashboardSkeleton } from '../components/dashboard/DashboardSkeleton';
import { DashboardStatCard } from '../components/dashboard/DashboardStatCard';
import {
  DashboardAvailabilityBadge,
  DashboardStatusBadge,
} from '../components/dashboard/DashboardStatusBadge';
import { DashboardWelcomeBanner } from '../components/dashboard/DashboardWelcomeBanner';
import {
  computePresetDates,
  type DatePreset,
  DateRangeFilter,
} from '../components/ui/DateRangeFilter';
import { ErrorState } from '../components/ui/Feedback';
import { useAuth } from '../contexts/AuthContext';
import { api, getApiErrorMessage } from '../lib/api';
import type { Doctor } from '../types';

interface DashboardAnalytics {
  range: { from: string; to: string; preset?: string };
  summary: {
    total_patients: number;
    new_patient_registrations: number;
    total_appointments: number;
    online_bookings: number;
    reception_bookings: number;
    currently_waiting: number;
    currently_consulting: number;
    completed_consultations: number;
    cancelled_appointments: number;
    no_show_patients: number;
    emergency_cases: number;
    avg_consultation_duration: number;
    avg_waiting_time: number;
    gross_collections: number;
    total_refunds: number;
    net_collections: number;
    pending_payments_count: number;
    pending_payments_amount: number;
  };
  doctorPerformance: Array<{
    doctor_id: string;
    doctor_name: string;
    specialization: string;
    availability_status: string;
    total_appointments: number;
    completed_count: number;
    waiting_count: number;
    active_count: number;
    no_show_count: number;
    avg_duration_minutes: number;
    gross_revenue?: number;
  }>;
  dailyTrend: Array<{
    date: string;
    online: number;
    reception: number;
    completed: number;
  }>;
}

interface RevenueAnalyticsResponse {
  summary: {
    gross_collections: number;
    total_refunds: number;
    net_collections: number;
    cash_collections: number;
    upi_collections: number;
    card_collections: number;
    online_gateway_collections: number;
    transaction_count: number;
  };
  daily: Array<{
    period: string;
    gross_collections: number;
    net_collections: number;
    transaction_count: number;
  }>;
  weekly: Array<{
    week_start: string;
    gross_collections: number;
    transaction_count: number;
  }>;
  monthly: Array<{
    month: string;
    gross_collections: number;
    transaction_count: number;
  }>;
}

interface StaffSummaryRow {
  id: string;
  full_name: string;
  role: string;
  email: string;
  is_active: boolean;
  appointments_created_count?: number;
}

export function AdminDashboardPage() {
  const { user } = useAuth();
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [fromDate, setFromDate] = useState(() => computePresetDates('this_month').from);
  const [toDate, setToDate] = useState(() => computePresetDates('this_month').to);
  const [revPeriod, setRevPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const canViewRevenue =
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'CLINIC_ADMIN' ||
    Boolean(user?.permissions?.revenue?.view);
  const canViewStaff =
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'CLINIC_ADMIN' ||
    Boolean(user?.permissions?.staff?.view);

  const handlePresetChange = (nextPreset: DatePreset) => {
    setPreset(nextPreset);
    if (nextPreset !== 'custom') {
      const next = computePresetDates(nextPreset);
      setFromDate(next.from);
      setToDate(next.to);
    }
  };

  const dashQuery = useQuery({
    queryKey: ['admin-analytics', fromDate, toDate],
    queryFn: async () =>
      (
        await api.get<{ data: DashboardAnalytics }>('/analytics/dashboard', {
          params: { preset: 'custom', from: fromDate, to: toDate },
        })
      ).data.data,
  });

  const revenueQuery = useQuery({
    queryKey: ['admin-revenue-overview', fromDate, toDate],
    enabled: canViewRevenue,
    queryFn: async () =>
      (
        await api.get<{ data: RevenueAnalyticsResponse }>('/analytics/revenue', {
          params: { preset: 'custom', from: fromDate, to: toDate },
        })
      ).data.data,
  });

  const consultQuery = useQuery({
    queryKey: ['admin-consultations-analytics', fromDate, toDate],
    queryFn: async () =>
      (
        await api.get<{
          data: {
            byConsultationType: Array<{
              consultation_type_id: string;
              consultation_type_name: string;
              configured_duration: number;
              sample_count: number;
              avg_actual_duration: number;
            }>;
          };
        }>('/analytics/consultations', { params: { from: fromDate, to: toDate } })
      ).data.data,
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors'],
    queryFn: async () => (await api.get<{ data: Doctor[] }>('/doctors')).data.data,
  });

  const staffQuery = useQuery({
    queryKey: ['admin-staff-summary'],
    enabled: canViewStaff,
    queryFn: async () => (await api.get<{ data: StaffSummaryRow[] }>('/users')).data.data,
  });

  const data = dashQuery.data;
  const s = data?.summary;
  const doctors = doctorsQuery.data || [];
  const staffList = staffQuery.data || [];
  const availableDoctorsCount = doctors.filter((d) => d.availability_status === 'AVAILABLE').length;
  const doctorById = new Map(doctors.map((d) => [d.id, d]));

  const maxDailyTotal = Math.max(
    1,
    ...(data?.dailyTrend || []).map((d) => d.online + d.reception)
  );

  const rev = revenueQuery.data;
  const revTrendItems =
    revPeriod === 'daily'
      ? (rev?.daily || []).slice(-10).map((d) => ({
          label: d.period.slice(5),
          value: d.net_collections,
          subLabel: `${d.transaction_count} tx`,
        }))
      : revPeriod === 'weekly'
        ? (rev?.weekly || []).slice(-8).map((w) => ({
            label: w.week_start.slice(5),
            value: w.gross_collections,
            subLabel: `${w.transaction_count} tx`,
          }))
        : (rev?.monthly || []).slice(-8).map((m) => ({
            label: m.month,
            value: m.gross_collections,
            subLabel: `${m.transaction_count} tx`,
          }));

  if (dashQuery.isLoading) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-5 dashboard-fade-up">
      {/* 1. Admin Photographic Welcome Banner */}
      <DashboardWelcomeBanner
        variant="admin"
        eyebrow="Clinic Administration Suite"
        title="Manage Better. Deliver Exceptional Care."
        description="Real-time clinic revenue, specialist capacity, unified queue monitoring, and operations analytics."
        highlights={[
          `${availableDoctorsCount}/${doctors.length} Active Specialists Available`,
          `${s?.currently_waiting ?? 0} Patients Waiting · ${s?.currently_consulting ?? 0} In Room`,
          `Range: ${fromDate} → ${toDate}`,
        ]}
        rightBadge={
          <div className="bg-white/95 text-[#292333] rounded-2xl p-3 border border-[#CDB7E8]/70 shadow-md">
            <DateRangeFilter
              preset={preset}
              fromDate={fromDate}
              toDate={toDate}
              onPresetChange={handlePresetChange}
              onFromChange={setFromDate}
              onToChange={setToDate}
            />
          </div>
        }
      />

      {dashQuery.isError ? (
        <ErrorState message={getApiErrorMessage(dashQuery.error)} />
      ) : s && data ? (
        <>
          {/* 2. Top 4 Executive KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            <DashboardStatCard
              label="Total Revenue (Net)"
              value={`₹${s.net_collections.toLocaleString('en-IN')}`}
              subtext={`Gross ₹${s.gross_collections.toLocaleString('en-IN')} · Refunds ₹${s.total_refunds.toLocaleString('en-IN')}`}
              icon={<BadgeIndianRupee className="h-4 w-4" />}
              tone="mint"
            />
            <DashboardStatCard
              label="Total Appointments"
              value={s.total_appointments}
              subtext={`${s.online_bookings} online · ${s.reception_bookings} walk-in/reception`}
              icon={<Calendar className="h-4 w-4" />}
              tone="lavender"
            />
            <DashboardStatCard
              label="Active Doctors"
              value={doctors.filter((d) => d.is_active).length}
              subtext={`${availableDoctorsCount} currently available on duty`}
              icon={<Stethoscope className="h-4 w-4" />}
              tone="plum"
            />
            <DashboardStatCard
              label="Registered Patients"
              value={s.total_patients}
              subtext={`${s.new_patient_registrations} new registrations in period`}
              icon={<Users className="h-4 w-4" />}
              tone="lavender"
            />
          </div>

          {/* 3. Live Clinic Monitoring Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <DashboardStatCard
              label="Waiting Now"
              value={s.currently_waiting}
              subtext={`${s.currently_consulting} currently consulting`}
              icon={<Clock className="h-4 w-4" />}
              tone="amber"
            />
            <DashboardStatCard
              label="Completed"
              value={s.completed_consultations}
              subtext={`${s.emergency_cases} priority emergencies`}
              icon={<CheckCircle2 className="h-4 w-4" />}
              tone="mint"
            />
            <DashboardStatCard
              label="Avg Wait / Consult"
              value={`${s.avg_waiting_time}m / ${s.avg_consultation_duration}m`}
              subtext="Verified clinic timing"
              icon={<Activity className="h-4 w-4" />}
              tone="plum"
            />
            <DashboardStatCard
              label="Cancelled / No-Show"
              value={`${s.cancelled_appointments} / ${s.no_show_patients}`}
              subtext="Drop-off metrics"
              icon={<ClipboardList className="h-4 w-4" />}
              tone="rose"
            />
            <DashboardStatCard
              label="Pending Balances"
              value={`₹${s.pending_payments_amount.toLocaleString('en-IN')}`}
              subtext={`${s.pending_payments_count} unpaid appointments`}
              icon={<Wallet className="h-4 w-4" />}
              tone="amber"
            />
          </div>

          {/* 4. Main Analytics & Quick Actions Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Revenue Analytics (7/12) */}
            <div className="lg:col-span-7 min-w-0 space-y-5">
              <DashboardCard
                title="Revenue Analytics"
                subtitle="Verified collections from payment transactions & completed refunds"
                icon={<BadgeIndianRupee className="h-4 w-4" />}
                actions={
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F3EEF9] border border-[#E5DDED]">
                    {(['daily', 'weekly', 'monthly'] as const).map((period) => (
                      <button
                        key={period}
                        type="button"
                        onClick={() => setRevPeriod(period)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize transition-colors ${
                          revPeriod === period
                            ? 'bg-[#7952A3] text-white'
                            : 'text-[#51475E] hover:bg-white'
                        }`}
                      >
                        {period}
                      </button>
                    ))}
                  </div>
                }
              >
                <DashboardVerticalTrendChart items={revTrendItems} />

                {rev?.summary && (
                  <div className="mt-4 pt-3.5 border-t border-[#EFE9F6] grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#FAF7FE] border border-[#E5DDED]">
                      <div className="text-[10px] uppercase text-[#71677D]">UPI</div>
                      <div className="font-mono font-bold text-[#292333] mt-0.5">
                        ₹{rev.summary.upi_collections.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF7FE] border border-[#E5DDED]">
                      <div className="text-[10px] uppercase text-[#71677D]">Cash</div>
                      <div className="font-mono font-bold text-[#292333] mt-0.5">
                        ₹{rev.summary.cash_collections.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF7FE] border border-[#E5DDED]">
                      <div className="text-[10px] uppercase text-[#71677D]">Card</div>
                      <div className="font-mono font-bold text-[#292333] mt-0.5">
                        ₹{rev.summary.card_collections.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF7FE] border border-[#E5DDED]">
                      <div className="text-[10px] uppercase text-[#71677D]">Transactions</div>
                      <div className="font-mono font-bold text-[#58377C] mt-0.5">
                        {rev.summary.transaction_count}
                      </div>
                    </div>
                  </div>
                )}
              </DashboardCard>

              {/* Appointment Volume Breakdown */}
              <DashboardCard
                title="Appointment Analytics — Online vs Walk-In"
                subtitle="Daily intake mix across web booking and reception queue"
                icon={<BarChart3 className="h-4 w-4" />}
              >
                <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-[#51475E]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 bg-[#7952A3] rounded-xs" />
                    Online ({s.online_bookings})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 bg-[#CDB7E8] rounded-xs" />
                    Reception ({s.reception_bookings})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 bg-[#279D83] rounded-xs" />
                    Completed ({s.completed_consultations})
                  </span>
                </div>

                {data.dailyTrend.length === 0 ? (
                  <p className="text-xs text-[#71677D] py-6">
                    No appointments recorded in the selected range.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {data.dailyTrend.map((row) => {
                      const onlinePct = (row.online / maxDailyTotal) * 100;
                      const recPct = (row.reception / maxDailyTotal) * 100;
                      return (
                        <div
                          key={row.date}
                          className="grid grid-cols-12 items-center gap-2 text-xs"
                        >
                          <span className="col-span-4 sm:col-span-3 font-mono text-[#71677D] tabular-nums truncate">
                            {row.date}
                          </span>
                          <div className="col-span-6 sm:col-span-7 h-5 bg-[#F3EEF9] rounded-lg overflow-hidden flex">
                            <div
                              className="bg-[#7952A3] h-full"
                              style={{ width: `${onlinePct}%` }}
                              title={`Online: ${row.online}`}
                            />
                            <div
                              className="bg-[#CDB7E8] h-full"
                              style={{ width: `${recPct}%` }}
                              title={`Reception: ${row.reception}`}
                            />
                          </div>
                          <span className="col-span-2 text-right font-mono font-bold text-[#292333] tabular-nums">
                            {row.online + row.reception}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </DashboardCard>
            </div>

            {/* Right Column (5/12): Admin Quick Actions + Treatment Benchmarks */}
            <div className="lg:col-span-5 min-w-0 space-y-5">
              <DashboardQuickActions
                title="Admin Quick Actions"
                subtitle="Direct operational shortcuts"
                actions={[
                  {
                    label: 'Add Doctor',
                    description: 'Onboard dermatologist & set fees',
                    icon: <Stethoscope className="h-4 w-4" />,
                    to: '/admin/doctors',
                    accent: 'primary',
                  },
                  {
                    label: 'Create Staff Account',
                    description: 'Provision receptionist & role permissions',
                    icon: <UserPlus className="h-4 w-4" />,
                    to: '/admin/staff',
                  },
                  {
                    label: 'View Appointments',
                    description: 'Filter clinic tokens & booking history',
                    icon: <Calendar className="h-4 w-4" />,
                    to: '/admin/appointments',
                  },
                  {
                    label: 'Monitor Live Queue',
                    description: 'Inspect reception check-ins & active tokens',
                    icon: <ClipboardList className="h-4 w-4" />,
                    to: '/reception',
                  },
                  {
                    label: 'Generate Report & Analytics',
                    description: 'Waiting time & patient registration analytics',
                    icon: <BarChart3 className="h-4 w-4" />,
                    to: '/admin/analytics',
                  },
                  {
                    label: 'Export Excel Reports',
                    description: 'Download CSV/Excel clinic & accounts ledgers',
                    icon: <FileSpreadsheet className="h-4 w-4" />,
                    to: '/admin/exports',
                  },
                ]}
              />

              <DashboardCard
                title="Consultation Duration Benchmarks"
                subtitle="Configured estimate vs historical consultation average"
                icon={<Clock className="h-4 w-4" />}
              >
                <DashboardChart
                  items={(consultQuery.data?.byConsultationType || []).map((c) => ({
                    label: c.consultation_type_name,
                    value: c.avg_actual_duration,
                    secondaryValue: c.configured_duration,
                    hint: `${c.sample_count} completed sessions`,
                  }))}
                  valueSuffix="m"
                  primaryLabel="Actual Avg"
                  secondaryLabel="Configured Est."
                />
              </DashboardCard>
            </div>
          </div>

          {/* 5. Doctor Management Overview */}
          <DashboardCard
            title="Doctor Management Overview"
            subtitle="Consultation fee, live duty status, capacity, completed & pending counts"
            icon={<Stethoscope className="h-4 w-4" />}
            actions={
              <Link
                to="/admin/doctors"
                className="dashboard-btn-secondary text-xs px-3 py-1.5 min-h-[34px]"
              >
                Manage Doctors →
              </Link>
            }
          >
            <DashboardDataTable
              headers={[
                'Doctor',
                'Fee',
                'Duty Status',
                'Daily Cap',
                'Completed',
                'Pending',
                'Avg Dur.',
                'Gross Revenue',
              ]}
              isEmpty={data.doctorPerformance.length === 0}
              emptyTitle="No active doctors found"
            >
              {data.doctorPerformance.map((doc) => {
                const fullDoc = doctorById.get(doc.doctor_id);
                return (
                  <tr key={doc.doctor_id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#292333]">{doc.doctor_name}</div>
                      <div className="text-[11px] text-[#71677D]">{doc.specialization}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#292333] tabular-nums">
                      {fullDoc?.consultation_fee
                        ? `₹${Number(fullDoc.consultation_fee).toLocaleString('en-IN')}`
                        : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <DashboardAvailabilityBadge status={doc.availability_status} />
                    </td>
                    <td className="py-3 px-4 font-mono text-[#51475E] tabular-nums">
                      {fullDoc?.max_daily_capacity ?? '—'}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#279D83] tabular-nums">
                      {doc.completed_count}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#9F681C] tabular-nums">
                      {doc.waiting_count + doc.active_count}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#51475E] tabular-nums">
                      {doc.avg_duration_minutes}m
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-[#58377C] tabular-nums">
                      ₹{Number(doc.gross_revenue || 0).toLocaleString('en-IN')}
                    </td>
                  </tr>
                );
              })}
            </DashboardDataTable>
          </DashboardCard>

          {/* 6. Staff Management Overview */}
          {canViewStaff && (
            <DashboardCard
              title="Staff & Receptionist Management Overview"
              subtitle="Active clinic accounts, role assignments, and front-desk intake volume"
              icon={<UserCheck className="h-4 w-4" />}
              actions={
                <Link
                  to="/admin/staff"
                  className="dashboard-btn-secondary text-xs px-3 py-1.5 min-h-[34px]"
                >
                  Manage Staff →
                </Link>
              }
            >
              <DashboardDataTable
                headers={['Name', 'Email', 'Role', 'Bookings Created', 'Status']}
                isEmpty={staffList.length === 0}
                emptyTitle="No staff accounts found"
              >
                {staffList.slice(0, 8).map((member) => (
                  <tr key={member.id}>
                    <td className="py-3 px-4 font-semibold text-[#292333]">{member.full_name}</td>
                    <td className="py-3 px-4 font-mono text-[#71677D]">{member.email}</td>
                    <td className="py-3 px-4 text-[#58377C] font-semibold">
                      {member.role.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#292333] tabular-nums">
                      {member.appointments_created_count ?? 0}
                    </td>
                    <td className="py-3 px-4">
                      <DashboardStatusBadge status={member.is_active ? 'COMPLETED' : 'CANCELLED'} />
                    </td>
                  </tr>
                ))}
              </DashboardDataTable>
            </DashboardCard>
          )}
        </>
      ) : null}
    </div>
  );
}
