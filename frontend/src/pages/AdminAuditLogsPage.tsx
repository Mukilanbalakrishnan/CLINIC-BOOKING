import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldAlert, Eye } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTimeIST } from '../lib/date';
import { SectionCard } from '../components/ui/DataCard';
import { PaginationBar, TableToolbar } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';

interface AuditLogRow {
  id: string;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  actor_role: string | null;
  module: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

interface AuditLogsResponse {
  data: AuditLogRow[];
  meta: { page: number; limit: number; total: number };
}

export function AdminAuditLogsPage() {
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditLogRow | null>(null);

  const { data, isLoading } = useQuery<AuditLogsResponse>({
    queryKey: ['admin-audit-logs', search, moduleFilter, roleFilter, fromDate, toDate, page],
    queryFn: async () => {
      const res = await api.get('/audit-logs', {
        params: {
          page,
          limit: 25,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(moduleFilter ? { module: moduleFilter } : {}),
          ...(roleFilter ? { actorRole: roleFilter } : {}),
          ...(fromDate ? { from: fromDate } : {}),
          ...(toDate ? { to: toDate } : {}),
        },
      });
      return { data: res.data.data, meta: res.data.meta };
    },
  });

  const rows = data?.data || [];
  const meta = data?.meta || { page: 1, limit: 25, total: 0 };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Immutable Audit Logs</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Chronological security and operational ledger capturing old/new state diffs across clinic modules.
        </p>
      </div>

      <SectionCard
        title="System Activity Trail"
        subtitle="Read-only audit records (cannot be modified or deleted)"
        actions={<ShieldAlert className="h-4 w-4 text-slate-400" />}
      >
        <TableToolbar
          search={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search action, entity, or actor..."
        >
          <select
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-slate-700"
          >
            <option value="">All Modules</option>
            <option value="appointments">Appointments</option>
            <option value="tokens">Tokens</option>
            <option value="payments">Payments</option>
            <option value="doctors">Doctors</option>
            <option value="staff">Staff</option>
            <option value="patients">Patients</option>
            <option value="treatments">Treatments</option>
            <option value="schedules">Schedules</option>
            <option value="roles">Roles</option>
            <option value="exports">Exports</option>
            <option value="settings">Settings</option>
          </select>
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-slate-700"
          >
            <option value="">All Roles</option>
            <option value="SUPER_ADMIN">Super Admin</option>
            <option value="CLINIC_ADMIN">Clinic Admin</option>
            <option value="RECEPTIONIST">Receptionist</option>
            <option value="DOCTOR">Doctor</option>
            <option value="PATIENT">Patient</option>
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg"
            title="From date"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg"
            title="To date"
          />
        </TableToolbar>

        {isLoading ? (
          <p className="text-xs text-slate-500 py-8 text-center">Loading audit records...</p>
        ) : rows.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">No audit logs matched the filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Timestamp (IST)</th>
                  <th className="py-2.5 px-2">Actor</th>
                  <th className="py-2.5 px-2">Module</th>
                  <th className="py-2.5 px-2">Action</th>
                  <th className="py-2.5 px-2">Entity</th>
                  <th className="py-2.5 px-2">IP</th>
                  <th className="py-2.5 pl-2 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 whitespace-nowrap text-slate-600 tabular-nums">
                      {formatDateTimeIST(row.created_at)}
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="font-semibold text-slate-900">
                        {row.actor_name || 'System / Public'}
                      </div>
                      <div className="text-[11px] text-slate-500">{row.actor_role || 'SYSTEM'}</div>
                    </td>
                    <td className="py-2.5 px-2">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                        {row.module || 'general'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 font-mono font-semibold text-slate-800">
                      {row.action}
                    </td>
                    <td className="py-2.5 px-2 text-slate-600">{row.entity_type}</td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-500">
                      {row.ip_address || '-'}
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => setSelected(row)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                      >
                        <Eye className="h-3 w-3" />
                        Diff
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar page={meta.page} limit={meta.limit} total={meta.total} onPageChange={setPage} />
      </SectionCard>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.action} (${selected.entity_type})` : 'Audit Diff'}
        subtitle={
          selected
            ? `${selected.actor_name || 'System'} • ${formatDateTimeIST(selected.created_at)}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {selected && (
          <div className="space-y-4 text-xs">
            {selected.details && (
              <div>
                <div className="font-semibold text-slate-700 mb-1">Details</div>
                <pre className="p-3 bg-slate-50 border border-slate-200 rounded-lg overflow-x-auto text-[11px]">
                  {JSON.stringify(selected.details, null, 2)}
                </pre>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <div className="font-semibold text-rose-700 mb-1">Old Values</div>
                <pre className="p-3 bg-rose-50/40 border border-rose-200 rounded-lg overflow-x-auto text-[11px] min-h-[80px]">
                  {selected.old_values ? JSON.stringify(selected.old_values, null, 2) : 'N/A'}
                </pre>
              </div>
              <div>
                <div className="font-semibold text-emerald-700 mb-1">New Values</div>
                <pre className="p-3 bg-emerald-50/40 border border-emerald-200 rounded-lg overflow-x-auto text-[11px] min-h-[80px]">
                  {selected.new_values ? JSON.stringify(selected.new_values, null, 2) : 'N/A'}
                </pre>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
