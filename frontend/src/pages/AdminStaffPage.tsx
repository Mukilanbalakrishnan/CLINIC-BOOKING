import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Edit3, KeyRound, Plus, Shield, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { SectionCard } from '../components/ui/DataCard';
import { TableToolbar } from '../components/ui/DataTable';
import { ErrorState, LoadingState } from '../components/ui/Feedback';
import { Modal } from '../components/ui/Modal';
import { api, getApiErrorMessage } from '../lib/api';
import { formatClinicTime12h } from '../lib/date';
import type { PermissionsMap, RoleName } from '../types';

interface StaffRow {
  id: string;
  clinic_id: string;
  clinic_name: string;
  role: RoleName;
  email: string;
  username: string;
  full_name: string;
  phone: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  employee_code: string | null;
  department: string | null;
  designation: string | null;
  appointments_created_count: number;
  payments_recorded_count: number;
  payments_collected_total: number;
}

interface StaffActivityData {
  staff: StaffRow;
  loginHistory: Array<{ id: string; ip_address: string | null; created_at: string }>;
  recentActivity: Array<{
    id: string;
    module: string;
    action: string;
    entity_type: string;
    created_at: string;
  }>;
  appointmentsCreated: Array<{
    id: string;
    appointment_date: string;
    status: string;
    patient_name: string;
    doctor_name: string;
    token_number: string;
  }>;
  paymentsRecorded: Array<{
    id: string;
    amount_paid: number;
    payment_method: string;
    payment_date: string;
    patient_name: string;
    receipt_number: string;
  }>;
}

const MODULES_LIST = [
  'dashboard',
  'doctors',
  'staff',
  'receptionists',
  'patients',
  'treatments',
  'schedules',
  'appointments',
  'payments',
  'revenue',
  'analytics',
  'exports',
  'notifications',
  'settings',
  'roles',
  'audit_logs',
];
const ACTIONS_LIST = ['view', 'create', 'edit', 'delete', 'export', 'approve', 'manage_payments'];

export function AdminStaffPage({ mode = 'ALL' }: { mode?: 'ALL' | 'RECEPTIONIST' }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>(mode === 'RECEPTIONIST' ? 'RECEPTIONIST' : '');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [showFormModal, setShowFormModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffRow | null>(null);
  const [resetTarget, setResetTarget] = useState<StaffRow | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [activityTargetId, setActivityTargetId] = useState<string | null>(null);
  const [permTarget, setPermTarget] = useState<StaffRow | null>(null);
  const [permDraft, setPermDraft] = useState<PermissionsMap>({});

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    username: '',
    phone: '',
    password: '',
    role: (mode === 'RECEPTIONIST' ? 'RECEPTIONIST' : 'RECEPTIONIST') as
      | 'RECEPTIONIST'
      | 'CLINIC_ADMIN'
      | 'DOCTOR',
    department: mode === 'RECEPTIONIST' ? 'Front Desk & Queue' : '',
    designation: mode === 'RECEPTIONIST' ? 'Front-Desk Receptionist' : '',
    notes: '',
  });

  const activeRoleParam = mode === 'RECEPTIONIST' ? 'RECEPTIONIST' : roleFilter || undefined;

  const staffQuery = useQuery({
    queryKey: ['admin-staff', mode, activeRoleParam, search],
    queryFn: async () =>
      (
        await api.get<{ data: StaffRow[] }>('/users', {
          params: { role: activeRoleParam, search: search || undefined },
        })
      ).data.data,
  });

  const activityQuery = useQuery({
    queryKey: ['staff-activity', activityTargetId],
    enabled: Boolean(activityTargetId),
    queryFn: async () =>
      (await api.get<{ data: StaffActivityData }>(`/users/${activityTargetId}/activity`)).data
        .data,
  });

  const openPermModal = async (staff: StaffRow) => {
    setPermTarget(staff);
    try {
      const res = await api.get<{ data: { effective: PermissionsMap } }>(
        `/roles/users/${staff.id}/permissions`
      );
      setPermDraft(res.data.data.effective);
    } catch (e) {
      setErr(getApiErrorMessage(e));
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editingStaff) {
        await api.patch(`/users/${editingStaff.id}`, {
          fullName: form.fullName,
          email: form.email,
          username: form.username || undefined,
          phone: form.phone,
          role: form.role,
          department: form.department || undefined,
          designation: form.designation || undefined,
          notes: form.notes || undefined,
        });
      } else {
        await api.post('/users', {
          ...form,
          username: form.username || undefined,
        });
      }
    },
    onSuccess: () => {
      setErr(null);
      setMsg(editingStaff ? 'Staff account updated.' : 'Staff account created.');
      setShowFormModal(false);
      queryClient.invalidateQueries({ queryKey: ['admin-staff'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async (s: StaffRow) => {
      await api.patch(`/users/${s.id}/status`, { isActive: !s.is_active });
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Account status updated.');
      queryClient.invalidateQueries({ queryKey: ['admin-staff'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const resetPasswordMutation = useMutation({
    mutationFn: async () => {
      if (!resetTarget) return;
      await api.post(`/users/${resetTarget.id}/reset-password`, { newPassword });
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Password reset cleanly and active sessions revoked.');
      setResetTarget(null);
      setNewPassword('');
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const savePermissionsMutation = useMutation({
    mutationFn: async () => {
      if (!permTarget) return;
      const flat: Array<{ module: string; action: string; allowed: boolean }> = [];
      for (const mod of MODULES_LIST) {
        for (const act of ACTIONS_LIST) {
          flat.push({
            module: mod,
            action: act,
            allowed: Boolean(permDraft[mod]?.[act]),
          });
        }
      }
      await api.put(`/roles/users/${permTarget.id}/permissions`, { permissions: flat });
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Staff permissions saved.');
      setPermTarget(null);
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const openCreate = () => {
    setEditingStaff(null);
    setForm({
      fullName: '',
      email: '',
      username: '',
      phone: '',
      password: '',
      role: 'RECEPTIONIST',
      department: mode === 'RECEPTIONIST' ? 'Front Desk & Queue' : 'Clinic Operations',
      designation: mode === 'RECEPTIONIST' ? 'Front-Desk Receptionist' : 'Staff Coordinator',
      notes: '',
    });
    setShowFormModal(true);
  };

  const openEdit = (row: StaffRow) => {
    setEditingStaff(row);
    setForm({
      fullName: row.full_name,
      email: row.email,
      username: row.username || '',
      phone: row.phone || '',
      password: '',
      role: (row.role === 'SUPER_ADMIN' ? 'CLINIC_ADMIN' : row.role) as
        | 'RECEPTIONIST'
        | 'CLINIC_ADMIN'
        | 'DOCTOR',
      department: row.department || '',
      designation: row.designation || '',
      notes: '',
    });
    setShowFormModal(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {mode === 'RECEPTIONIST' ? 'Receptionist Management' : 'Staff & Account Management'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage employee credentials, granular module permissions, password resets, login
            history, appointments created, and collections tracked per receptionist.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" />
          {mode === 'RECEPTIONIST' ? 'Add Receptionist' : 'Add Staff Member'}
        </button>
      </div>

      {msg && (
        <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          {msg}
        </div>
      )}
      {err && <ErrorState message={err} />}

      <SectionCard
        title={mode === 'RECEPTIONIST' ? 'Receptionist Roster & Collections' : 'Clinic Staff Directory'}
      >
        <TableToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by employee ID, name, username, phone, or email..."
        >
          {mode === 'ALL' && (
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Roles</option>
              <option value="RECEPTIONIST">Receptionist</option>
              <option value="DOCTOR">Doctor</option>
              <option value="CLINIC_ADMIN">Clinic Admin</option>
              <option value="SUPER_ADMIN">Super Admin</option>
            </select>
          )}
        </TableToolbar>

        {staffQuery.isLoading ? (
          <LoadingState label="Loading staff directory..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-3 font-medium">Employee ID</th>
                  <th className="py-2 pr-3 font-medium">Staff Member</th>
                  <th className="py-2 pr-3 font-medium">Role & Dept</th>
                  <th className="py-2 pr-3 font-medium">Last Login</th>
                  <th className="py-2 pr-3 font-medium text-right">Appts Booked</th>
                  <th className="py-2 pr-3 font-medium text-right">Payments / Collected</th>
                  <th className="py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(staffQuery.data || []).map((row) => (
                  <tr key={row.id} className={!row.is_active ? 'opacity-60 bg-slate-50' : ''}>
                    <td className="py-3 pr-3 font-mono font-semibold text-teal-800">
                      {row.employee_code || 'EMP'}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-900">{row.full_name}</div>
                      <div className="text-[11px] text-slate-500">
                        @{row.username} · {row.email} {row.phone ? `· ${row.phone}` : ''}
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-800 border border-slate-200">
                        {row.role}
                      </span>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {row.designation || row.department}
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-[11px] text-slate-600">
                      {row.last_login_at ? formatClinicTime12h(row.last_login_at) : 'Never'}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">
                      {row.appointments_created_count}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">
                      {row.payments_recorded_count} / ₹
                      {Number(row.payments_collected_total || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 text-right space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setActivityTargetId(row.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-slate-300 rounded hover:bg-slate-50"
                      >
                        <Activity className="h-3 w-3" /> Activity
                      </button>
                      <button
                        type="button"
                        onClick={() => openPermModal(row)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-indigo-200 text-indigo-800 rounded hover:bg-indigo-50"
                      >
                        <Shield className="h-3 w-3" /> Perms
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(row)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-teal-200 text-teal-800 rounded hover:bg-teal-50"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setResetTarget(row)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-amber-200 text-amber-800 rounded hover:bg-amber-50"
                      >
                        <KeyRound className="h-3 w-3" /> Reset PW
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStatusMutation.mutate(row)}
                        className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] border rounded ${
                          row.is_active
                            ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                            : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {row.is_active ? (
                          <UserX className="h-3 w-3" />
                        ) : (
                          <UserCheck className="h-3 w-3" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Add/Edit Staff Modal */}
      <Modal
        open={showFormModal}
        onClose={() => setShowFormModal(false)}
        title={editingStaff ? `Edit Staff: ${editingStaff.full_name}` : 'Create Staff Account'}
        maxWidth="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Username</label>
              <input
                type="text"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder="Auto-generated if blank"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Email *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Role *</label>
              <select
                value={form.role}
                onChange={(e) =>
                  setForm({ ...form, role: e.target.value as 'RECEPTIONIST' | 'CLINIC_ADMIN' | 'DOCTOR' })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="RECEPTIONIST">Receptionist</option>
                <option value="CLINIC_ADMIN">Clinic Admin</option>
                <option value="DOCTOR">Doctor</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Designation</label>
              <input
                type="text"
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            {!editingStaff && (
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Initial Password * (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowFormModal(false)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="px-4 py-1.5 font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              {saveMutation.isPending ? 'Saving...' : 'Save Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Password: ${resetTarget?.full_name || ''}`}
        maxWidth="max-w-sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            resetPasswordMutation.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              New Password * (min 8 chars)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={resetPasswordMutation.isPending}
              className="px-4 py-1.5 font-medium text-white bg-amber-600 rounded-lg hover:bg-amber-700"
            >
              Reset Password
            </button>
          </div>
        </form>
      </Modal>

      {/* Per-Staff Permission Override Modal */}
      <Modal
        open={Boolean(permTarget)}
        onClose={() => setPermTarget(null)}
        title={`Staff Permissions: ${permTarget?.full_name || ''}`}
        subtitle={`Base role: ${permTarget?.role}`}
        maxWidth="max-w-4xl"
      >
        <div className="space-y-3 text-xs">
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Module</th>
                  {ACTIONS_LIST.map((a) => (
                    <th key={a} className="px-2 py-2 text-center">
                      {a.replace('_', ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {MODULES_LIST.map((mod) => (
                  <tr key={mod}>
                    <td className="px-3 py-2 font-medium text-slate-800 capitalize">
                      {mod.replace('_', ' ')}
                    </td>
                    {ACTIONS_LIST.map((act) => (
                      <td key={act} className="px-2 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(permDraft[mod]?.[act])}
                          onChange={(e) =>
                            setPermDraft({
                              ...permDraft,
                              [mod]: {
                                ...(permDraft[mod] || {}),
                                [act]: e.target.checked,
                              },
                            })
                          }
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPermTarget(null)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savePermissionsMutation.isPending}
              onClick={() => savePermissionsMutation.mutate()}
              className="px-4 py-1.5 font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Save Overrides
            </button>
          </div>
        </div>
      </Modal>

      {/* Activity & Login History Modal */}
      <Modal
        open={Boolean(activityTargetId)}
        onClose={() => setActivityTargetId(null)}
        title="Staff Login History & Activity Logs"
        maxWidth="max-w-4xl"
      >
        {activityQuery.isLoading ? (
          <LoadingState label="Loading staff activity..." />
        ) : activityQuery.data ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-lg p-3">
                <h4 className="font-semibold text-slate-900 mb-2">Recent Logins</h4>
                {activityQuery.data.loginHistory.length === 0 ? (
                  <p className="text-slate-500">No login entries recorded.</p>
                ) : (
                  <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                    {activityQuery.data.loginHistory.map((l) => (
                      <li key={l.id} className="flex justify-between font-mono text-[11px]">
                        <span>{formatClinicTime12h(l.created_at)} IST</span>
                        <span className="text-slate-500">{l.ip_address || 'local'}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border border-slate-200 rounded-lg p-3">
                <h4 className="font-semibold text-slate-900 mb-2">Recent Audit Actions</h4>
                <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                  {activityQuery.data.recentActivity.map((act) => (
                    <li key={act.id} className="flex justify-between gap-2 text-[11px]">
                      <span className="font-medium text-slate-800">{act.action}</span>
                      <span className="font-mono text-slate-500">
                        {formatClinicTime12h(act.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-lg p-3">
                <h4 className="font-semibold text-slate-900 mb-2">
                  Appointments Created ({activityQuery.data.appointmentsCreated.length})
                </h4>
                <ul className="space-y-1.5 max-h-44 overflow-y-auto">
                  {activityQuery.data.appointmentsCreated.map((a) => (
                    <li key={a.id} className="flex justify-between gap-2">
                      <span>
                        <strong className="font-mono text-teal-800">{a.token_number}</strong>{' '}
                        {a.patient_name}
                      </span>
                      <span className="text-slate-500">{a.appointment_date}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border border-slate-200 rounded-lg p-3">
                <h4 className="font-semibold text-slate-900 mb-2">
                  Payments Recorded ({activityQuery.data.paymentsRecorded.length})
                </h4>
                <ul className="space-y-1.5 max-h-44 overflow-y-auto">
                  {activityQuery.data.paymentsRecorded.map((p) => (
                    <li key={p.id} className="flex justify-between gap-2">
                      <span>
                        <strong className="font-mono">{p.receipt_number}</strong> {p.patient_name}
                      </span>
                      <span className="font-mono font-semibold text-emerald-700">
                        ₹{Number(p.amount_paid)} ({p.payment_method})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
