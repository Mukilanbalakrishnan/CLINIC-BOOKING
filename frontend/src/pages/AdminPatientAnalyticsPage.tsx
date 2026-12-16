import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users, UserPlus, Repeat, Globe, Building2, AlertCircle } from 'lucide-react';
import { api } from '../lib/api';
import { KpiCard, SectionCard } from '../components/ui/DataCard';
import { DateRangeFilter, computePresetDates, type DatePreset } from '../components/ui/DateRangeFilter';
import { HorizontalBarChart } from '../components/ui/AnalyticsChart';

interface PatientAnalyticsResponse {
  range: { from: string; to: string; preset: string };
  summary: {
    total_registered_patients: number;
    new_patients_in_range: number;
    returning_patients: number;
    online_patient_count: number;
    reception_patient_count: number;
    cancellation_rate: number;
    no_show_rate: number;
  };
  newPatientsDaily: Array<{ date: string; new_patients: number }>;
  newPatientsWeekly: Array<{ week_start: string; new_patients: number }>;
  newPatientsMonthly: Array<{ month: string; new_patients: number }>;
  doctorWisePatientCount: Array<{
    doctor_id: string;
    doctor_name: string;
    specialization: string;
    unique_patients: number;
    total_visits: number;
  }>;
  treatmentWisePatientCount: Array<{
    consultation_type_id: string;
    consultation_type_name: string;
    unique_patients: number;
    total_visits: number;
  }>;
}

export function AdminPatientAnalyticsPage() {
  const initial = computePresetDates('this_month');
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [fromDate, setFromDate] = useState(initial.from);
  const [toDate, setToDate] = useState(initial.to);
  const [growthTab, setGrowthTab] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const { data, isLoading } = useQuery<PatientAnalyticsResponse>({
    queryKey: ['admin-patient-analytics', preset, fromDate, toDate],
    queryFn: async () => {
      const res = await api.get('/analytics/patients', {
        params: { preset, from: fromDate, to: toDate },
      });
      return res.data.data;
    },
  });

  const summary = data?.summary;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Reports & Patient Analytics</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Patient acquisition, retention, booking channels, doctor load, and treatment demand.
        </p>
      </div>

      <div className="surface-card p-4">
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
      </div>

      {isLoading || !summary ? (
        <div className="surface-card p-8 text-center text-xs text-slate-500">
          Loading patient and clinical analytics...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            <KpiCard
              label="Total Registered"
              value={summary.total_registered_patients}
              subtext="All-time patients"
              icon={<Users className="h-4 w-4 text-teal-700" />}
            />
            <KpiCard
              label="New Patients"
              value={summary.new_patients_in_range}
              subtext="In selected range"
              icon={<UserPlus className="h-4 w-4 text-emerald-600" />}
              tone="emerald"
            />
            <KpiCard
              label="Returning Patients"
              value={summary.returning_patients}
              subtext="Repeat visits"
              icon={<Repeat className="h-4 w-4 text-sky-600" />}
            />
            <KpiCard
              label="Online Patients"
              value={summary.online_patient_count}
              subtext="Portal bookings"
              icon={<Globe className="h-4 w-4 text-indigo-600" />}
            />
            <KpiCard
              label="Reception Patients"
              value={summary.reception_patient_count}
              subtext="Desk & walk-in"
              icon={<Building2 className="h-4 w-4 text-amber-600" />}
              tone="amber"
            />
            <KpiCard
              label="Cancel / No-Show"
              value={`${summary.cancellation_rate}% / ${summary.no_show_rate}%`}
              subtext="Rate of bookings"
              icon={<AlertCircle className="h-4 w-4 text-rose-600" />}
              tone="rose"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SectionCard
              title="New Patient Registrations"
              subtitle="Growth across daily, weekly, and monthly intervals"
              actions={
                <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
                  {(['daily', 'weekly', 'monthly'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setGrowthTab(tab)}
                      className={`px-2.5 py-1 text-[11px] font-semibold capitalize ${
                        growthTab === tab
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
              {growthTab === 'daily' && (
                <HorizontalBarChart
                  items={data.newPatientsDaily.slice(-14).map((r) => ({
                    label: r.date,
                    value: r.new_patients,
                  }))}
                />
              )}
              {growthTab === 'weekly' && (
                <HorizontalBarChart
                  items={data.newPatientsWeekly.map((r) => ({
                    label: `Week of ${r.week_start}`,
                    value: r.new_patients,
                  }))}
                />
              )}
              {growthTab === 'monthly' && (
                <HorizontalBarChart
                  items={data.newPatientsMonthly.map((r) => ({
                    label: r.month,
                    value: r.new_patients,
                  }))}
                />
              )}
            </SectionCard>

            <SectionCard
              title="Booking Source Mix"
              subtitle="Online portal vs Reception desk utilization"
            >
              <HorizontalBarChart
                barColor="bg-indigo-600"
                items={[
                  { label: 'Online Bookings (Unique Patients)', value: summary.online_patient_count },
                  { label: 'Reception Bookings (Unique Patients)', value: summary.reception_patient_count },
                  { label: 'Returning Patients', value: summary.returning_patients },
                  { label: 'New Registrations', value: summary.new_patients_in_range },
                ]}
              />
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SectionCard
              title="Doctor-wise Patient Distribution"
              subtitle="Unique patients & total visits handled"
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                      <th className="py-2 pr-3">Doctor</th>
                      <th className="py-2 px-2 text-right">Unique Patients</th>
                      <th className="py-2 pl-2 text-right">Total Visits</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.doctorWisePatientCount.map((row) => (
                      <tr key={row.doctor_id}>
                        <td className="py-2 pr-3">
                          <div className="font-semibold text-slate-900">{row.doctor_name}</div>
                          <div className="text-[11px] text-slate-500">{row.specialization}</div>
                        </td>
                        <td className="py-2 px-2 text-right font-semibold text-teal-800 tabular-nums">
                          {row.unique_patients}
                        </td>
                        <td className="py-2 pl-2 text-right tabular-nums">{row.total_visits}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>

            <SectionCard
              title="Treatment-wise Patient Demand"
              subtitle="Patient visits grouped by dermatology treatment"
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                      <th className="py-2 pr-3">Consultation / Treatment</th>
                      <th className="py-2 px-2 text-right">Unique Patients</th>
                      <th className="py-2 pl-2 text-right">Total Visits</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.treatmentWisePatientCount.map((row) => (
                      <tr key={row.consultation_type_id}>
                        <td className="py-2 pr-3 font-medium text-slate-900">
                          {row.consultation_type_name}
                        </td>
                        <td className="py-2 px-2 text-right font-semibold text-teal-800 tabular-nums">
                          {row.unique_patients}
                        </td>
                        <td className="py-2 pl-2 text-right tabular-nums">{row.total_visits}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          </div>
        </>
      )}
    </div>
  );
}
