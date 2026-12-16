import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell, Mail, Smartphone, MessageSquare } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTimeIST } from '../lib/date';
import { SectionCard } from '../components/ui/DataCard';
import { TableToolbar } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';

interface NotificationRow {
  id: string;
  appointment_id: string | null;
  patient_id: string | null;
  patient_name: string | null;
  notification_type: string;
  channel: string;
  recipient: string;
  subject: string | null;
  message: string;
  status: string;
  sent_at: string | null;
  created_at: string;
}

export function AdminNotificationsPage() {
  const [search, setSearch] = useState('');
  const [channel, setChannel] = useState('');
  const [selected, setSelected] = useState<NotificationRow | null>(null);

  const { data: rows = [], isLoading } = useQuery<NotificationRow[]>({
    queryKey: ['admin-notifications'],
    queryFn: async () => (await api.get('/notifications?limit=100')).data.data,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (channel && r.channel !== channel) return false;
      if (!q) return true;
      return (
        (r.patient_name || '').toLowerCase().includes(q) ||
        r.recipient.toLowerCase().includes(q) ||
        r.notification_type.toLowerCase().includes(q) ||
        (r.subject || '').toLowerCase().includes(q) ||
        r.message.toLowerCase().includes(q)
      );
    });
  }, [rows, search, channel]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Notifications Log</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Real-time automated booking confirmations, token alerts, reschedule notices, and delivery logs.
        </p>
      </div>

      <SectionCard
        title="Sent & Queued Notifications"
        subtitle={`${filtered.length} records shown`}
        actions={<Bell className="h-4 w-4 text-slate-400" />}
      >
        <TableToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search patient, recipient, type, or message..."
        >
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="text-xs px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-slate-700"
          >
            <option value="">All Channels</option>
            <option value="IN_APP">In-App</option>
            <option value="SMS">SMS</option>
            <option value="EMAIL">Email</option>
            <option value="WHATSAPP">WhatsApp</option>
          </select>
        </TableToolbar>

        {isLoading ? (
          <p className="text-xs text-slate-500 py-6 text-center">Loading notifications...</p>
        ) : filtered.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No matching notifications found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Channel</th>
                  <th className="py-2.5 px-2">Type</th>
                  <th className="py-2.5 px-2">Patient / Recipient</th>
                  <th className="py-2.5 px-2">Subject / Message</th>
                  <th className="py-2.5 px-2">Status</th>
                  <th className="py-2.5 pl-2">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setSelected(row)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-2.5 pr-3">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                        {row.channel === 'EMAIL' ? (
                          <Mail className="h-3 w-3" />
                        ) : row.channel === 'SMS' ? (
                          <Smartphone className="h-3 w-3" />
                        ) : (
                          <MessageSquare className="h-3 w-3" />
                        )}
                        {row.channel}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 font-medium text-slate-800">
                      {row.notification_type}
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="font-semibold text-slate-900">{row.patient_name || 'Patient'}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{row.recipient}</div>
                    </td>
                    <td className="py-2.5 px-2 max-w-md">
                      {row.subject && (
                        <div className="font-medium text-slate-900 truncate">{row.subject}</div>
                      )}
                      <div className="text-slate-600 truncate">{row.message}</div>
                    </td>
                    <td className="py-2.5 px-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          row.status === 'SENT'
                            ? 'bg-emerald-50 text-emerald-700'
                            : row.status === 'FAILED'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-slate-600 whitespace-nowrap">
                      {formatDateTimeIST(row.sent_at || row.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.subject || selected?.notification_type || 'Notification Details'}
        subtitle={selected ? `${selected.channel} • ${selected.recipient}` : undefined}
      >
        {selected && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg">
              <div>
                <div className="text-slate-500">Patient</div>
                <div className="font-semibold text-slate-900">{selected.patient_name || 'N/A'}</div>
              </div>
              <div>
                <div className="text-slate-500">Status & Time</div>
                <div className="font-semibold text-slate-900">
                  {selected.status} • {formatDateTimeIST(selected.sent_at || selected.created_at)}
                </div>
              </div>
            </div>
            <div>
              <div className="text-slate-500 mb-1 font-medium">Message Payload</div>
              <p className="p-3 bg-white border border-slate-200 rounded-lg text-slate-800 whitespace-pre-wrap leading-relaxed">
                {selected.message}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
