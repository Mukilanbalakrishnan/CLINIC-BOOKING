import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api';
import { getTodayDateStr, getDaysAgoDateStr, formatDateTimeIST } from '../lib/date';
import { SectionCard } from '../components/ui/DataCard';

interface ReportDefinition {
  key: string;
  title: string;
  description: string;
  category: 'Clinical & Operations' | 'Financial & Billing' | 'Executive & Staff';
}

const EXCEL_REPORTS: ReportDefinition[] = [
  {
    key: 'patient-report',
    title: 'Patient Report',
    description: 'Patient ID, code, contact details, registration date, visit counts, total paid, and pending balance.',
    category: 'Clinical & Operations',
  },
  {
    key: 'doctor-report',
    title: 'Doctor Report',
    description: 'Doctor directory with medical reg no, fees, working schedule, completed visits, and net revenue.',
    category: 'Clinical & Operations',
  },
  {
    key: 'appointment-report',
    title: 'Appointment Report',
    description: 'Appointments with token numbers, source, status, check-in timestamps, fees, and payment status.',
    category: 'Clinical & Operations',
  },
  {
    key: 'token-report',
    title: 'Token Queue Report',
    description: 'Token sequence, priority, doctor assignment, check-in/call/start/completion timestamps, and wait times.',
    category: 'Clinical & Operations',
  },
  {
    key: 'treatment-report',
    title: 'Treatment Report',
    description: 'Consultation & treatment catalog usage counts, average actual duration, gross and net revenue.',
    category: 'Clinical & Operations',
  },
  {
    key: 'daily-revenue-report',
    title: 'Daily Revenue Report',
    description: 'Day-by-day payment transactions, gross collections, refunds, and net clinic revenue.',
    category: 'Financial & Billing',
  },
  {
    key: 'weekly-revenue-report',
    title: 'Weekly Revenue Report',
    description: 'Weekly aggregated gross collections, refunds, and net collection totals.',
    category: 'Financial & Billing',
  },
  {
    key: 'monthly-revenue-report',
    title: 'Monthly Revenue Report',
    description: 'Monthly revenue performance across verified transactions and completed refunds.',
    category: 'Financial & Billing',
  },
  {
    key: 'payment-report',
    title: 'Payment Transaction Report',
    description: 'Detailed ledger with receipt numbers, modes, references, fee/discount/tax/paid, and collectors.',
    category: 'Financial & Billing',
  },
  {
    key: 'refund-report',
    title: 'Refund Report',
    description: 'Refund audit trail linked to original receipts, patients, reasons, approvers, and refund amounts.',
    category: 'Financial & Billing',
  },
  {
    key: 'staff-report',
    title: 'Staff Report',
    description: 'Staff profiles, employee codes, roles, designations, shift timings, status, and last logins.',
    category: 'Executive & Staff',
  },
  {
    key: 'receptionist-activity-report',
    title: 'Receptionist Activity Report',
    description: 'Front-desk bookings created, payments collected, and cash vs UPI split per receptionist.',
    category: 'Executive & Staff',
  },
  {
    key: 'doctor-performance-report',
    title: 'Doctor Performance Report',
    description: 'Completed vs no-show vs cancelled counts, avg consultation duration, and net collections.',
    category: 'Executive & Staff',
  },
  {
    key: 'clinic-summary-report',
    title: 'Clinic Summary Report',
    description: 'Multi-sheet executive workbook summarizing KPIs, doctors, revenue breakdown, and appointments.',
    category: 'Executive & Staff',
  },
];

interface ExportLogRow {
  id: string;
  report_type: string;
  file_name: string;
  row_count: number;
  exported_by_name: string | null;
  exported_by_role: string;
  created_at: string;
}

interface FilterOption {
  id: string;
  full_name: string;
}

export function AdminExportsPage() {
  const queryClient = useQueryClient();
  const [startDate, setStartDate] = useState(getDaysAgoDateStr(30));
  const [endDate, setEndDate] = useState(getTodayDateStr());
  const [doctorId, setDoctorId] = useState('');
  const [receptionistId, setReceptionistId] = useState('');
  const [bookingSource, setBookingSource] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [status, setStatus] = useState('');
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data: doctors = [] } = useQuery<FilterOption[]>({
    queryKey: ['export-doctors'],
    queryFn: async () => (await api.get('/doctors?includeInactive=true')).data.data,
  });

  const { data: receptionists = [] } = useQuery<FilterOption[]>({
    queryKey: ['export-receptionists'],
    queryFn: async () => (await api.get('/users?role=RECEPTIONIST')).data.data,
  });

  const { data: logs = [] } = useQuery<ExportLogRow[]>({
    queryKey: ['export-logs'],
    queryFn: async () => (await api.get('/exports/logs')).data.data,
  });

  const handleDownload = async (report: ReportDefinition) => {
    setFeedback(null);
    setDownloadingKey(report.key);
    try {
      const response = await api.get(`/exports/${report.key}`, {
        responseType: 'blob',
        params: {
          startDate,
          endDate,
          ...(doctorId ? { doctorId } : {}),
          ...(receptionistId ? { receptionistId } : {}),
          ...(bookingSource ? { bookingSource } : {}),
          ...(paymentMethod ? { paymentMethod } : {}),
          ...(status ? { status } : {}),
        },
      });
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const disposition = response.headers['content-disposition'] as string | undefined;
      const match = disposition?.match(/filename="?([^"]+)"?/i);
      const fileName = match?.[1] || `${report.key}-${endDate}.xlsx`;
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setFeedback({ type: 'ok', text: `Downloaded ${fileName}` });
      queryClient.invalidateQueries({ queryKey: ['export-logs'] });
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || 'Failed to generate Excel workbook.';
      setFeedback({ type: 'err', text: msg });
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Excel Exports Center</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Download structured `.xlsx` workbooks directly from live PostgreSQL records with filters applied.
        </p>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <SectionCard
        title="Export Filters"
        subtitle="Applied across generated Excel workbooks where relevant"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Doctor</label>
            <select
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Doctors</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Receptionist</label>
            <select
              value={receptionistId}
              onChange={(e) => setReceptionistId(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Receptionists</option>
              {receptionists.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Booking Source</label>
            <select
              value={bookingSource}
              onChange={(e) => setBookingSource(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Sources</option>
              <option value="ONLINE">Online</option>
              <option value="RECEPTION">Reception</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Payment Mode</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Modes</option>
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="CARD">Card</option>
              <option value="ONLINE_GATEWAY">Online Gateway</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Statuses</option>
              <option value="BOOKED">Booked</option>
              <option value="CHECKED_IN">Checked In</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="NO_SHOW">No Show</option>
            </select>
          </div>
        </div>
      </SectionCard>

      {(['Clinical & Operations', 'Financial & Billing', 'Executive & Staff'] as const).map((cat) => (
        <SectionCard key={cat} title={cat} subtitle="Formatted Excel workbooks with totals and headers">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {EXCEL_REPORTS.filter((r) => r.category === cat).map((report) => {
              const busy = downloadingKey === report.key;
              return (
                <div
                  key={report.key}
                  className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between bg-slate-50/40 hover:bg-white transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">{report.title}</h3>
                      <FileSpreadsheet className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                      {report.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDownload(report)}
                    className="mt-4 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {busy ? 'Generating .xlsx...' : 'Download .xlsx'}
                  </button>
                </div>
              );
            })}
          </div>
        </SectionCard>
      ))}

      <SectionCard title="Recent Export History" subtitle="Last 50 Excel workbooks generated by staff">
        {logs.length === 0 ? (
          <p className="text-xs text-slate-500">No Excel exports generated yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2 pr-3">Report Type</th>
                  <th className="py-2 px-2">File Name</th>
                  <th className="py-2 px-2 text-right">Rows</th>
                  <th className="py-2 px-2">Exported By</th>
                  <th className="py-2 pl-2">Exported At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 font-medium text-slate-900">{log.report_type}</td>
                    <td className="py-2 px-2 font-mono text-[11px] text-slate-700">{log.file_name}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{log.row_count}</td>
                    <td className="py-2 px-2">
                      {log.exported_by_name || 'Staff'}{' '}
                      <span className="text-[11px] text-slate-500">({log.exported_by_role})</span>
                    </td>
                    <td className="py-2 pl-2 text-slate-600">{formatDateTimeIST(log.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
