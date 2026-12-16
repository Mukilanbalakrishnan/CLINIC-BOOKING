import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Eye, KeyRound, Plus } from 'lucide-react';
import { useState } from 'react';
import { StatusBadge } from '../components/ui/Badge';
import { SectionCard } from '../components/ui/DataCard';
import { PaginationBar, TableToolbar } from '../components/ui/DataTable';
import { ErrorState, LoadingState } from '../components/ui/Feedback';
import { Modal } from '../components/ui/Modal';
import { api, getApiErrorMessage } from '../lib/api';
import { formatClinicTime12h } from '../lib/date';
import type { Patient } from '../types';

interface PatientCrmRow extends Patient {
  patient_code?: string;
  address?: string | null;
  account_is_active?: boolean;
  has_login_account?: boolean;
  total_appointments?: number;
  total_billed?: number;
  total_paid?: number;
  total_refunded?: number;
}

interface PatientSummaryData {
  patient: PatientCrmRow;
  appointments: Array<{
    id: string;
    appointment_date: string;
    status: string;
    booking_source: string;
    fee_amount: number;
    doctor_name: string;
    consultation_type_name: string;
    token_number: string;
    paid_amount: number;
  }>;
  tokens: Array<{
    id: string;
    token_number: string;
    appointment_date: string;
    status: string;
    doctor_name: string;
    checked_in_at: string | null;
  }>;
  payments: Array<{
    id: string;
    amount_paid: number;
    payment_method: string;
    payment_status: string;
    payment_date: string;
    receipt_number: string;
  }>;
  financialSummary: {
    totalBilled: number;
    totalPaid: number;
    totalRefunded: number;
    netPaid: number;
    outstandingBalance: number;
  };
}

export function AdminPatientsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [accountStatus, setAccountStatus] = useState('');
  const [page, setPage] = useState(1);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);

  const [showFormModal, setShowFormModal] = useState(false);
  const [editingPatient, setEditingPatient] = useState<PatientCrmRow | null>(null);
  const [summaryPatientId, setSummaryPatientId] = useState<string | null>(null);
  const [credTarget, setCredTarget] = useState<PatientCrmRow | null>(null);
  const [credForm, setCredForm] = useState({ email: '', newPassword: '', isActive: true });

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    address: '',
    dateOfBirth: '',
    gender: '' as '' | 'FEMALE' | 'MALE' | 'OTHER' | 'PREFER_NOT_TO_SAY',
    emergencyContact: '',
    createLoginAccount: false,
    password: '',
  });

  const patientsQuery = useQuery({
    queryKey: ['admin-patients', search, accountStatus, page],
    queryFn: async () =>
      (
        await api.get<{
          data: PatientCrmRow[];
          meta: { page: number; limit: number; total: number };
        }>('/patients', {
          params: {
            search: search || undefined,
            accountStatus: accountStatus || undefined,
            page,
            limit: 20,
          },
        })
      ).data,
  });

  const summaryQuery = useQuery({
    queryKey: ['patient-summary', summaryPatientId],
    enabled: Boolean(summaryPatientId),
    queryFn: async () =>
      (await api.get<{ data: PatientSummaryData }>(`/patients/${summaryPatientId}/summary`)).data
        .data,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        fullName: form.fullName,
        phone: form.phone,
        email: form.email || undefined,
        address: form.address || undefined,
        dateOfBirth: form.dateOfBirth || undefined,
        gender: form.gender || undefined,
        emergencyContact: form.emergencyContact || undefined,
        createLoginAccount: !editingPatient && form.createLoginAccount,
        password: !editingPatient && form.createLoginAccount ? form.password : undefined,
      };
      if (editingPatient) {
        await api.patch(`/patients/${editingPatient.id}`, payload);
      } else {
        await api.post('/patients', payload);
      }
    },
    onSuccess: () => {
      setErr(null);
      setFormErr(null);
      setMsg(editingPatient ? 'Patient record updated.' : 'Patient registered in CRM.');
      setShowFormModal(false);
      queryClient.invalidateQueries({ queryKey: ['admin-patients'] });
    },
    onError: (e) => {
      const m = getApiErrorMessage(e);
      setFormErr(m);
      setErr(m);
    },
  });

  const credMutation = useMutation({
    mutationFn: async () => {
      if (!credTarget) return;
      await api.post(`/patients/${credTarget.id}/credentials`, {
        email: credForm.email || undefined,
        newPassword: credForm.newPassword || undefined,
        isActive: credForm.isActive,
      });
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Patient portal credentials updated cleanly.');
      setCredTarget(null);
      queryClient.invalidateQueries({ queryKey: ['admin-patients'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const openCreate = () => {
    setFormErr(null);
    setEditingPatient(null);
    setForm({
      fullName: '',
      phone: '',
      email: '',
      address: '',
      dateOfBirth: '',
      gender: '',
      emergencyContact: '',
      createLoginAccount: false,
      password: '',
    });
    setShowFormModal(true);
  };

  const openEdit = (p: PatientCrmRow) => {
    setFormErr(null);
    setEditingPatient(p);
    setForm({
      fullName: p.full_name,
      phone: p.phone,
      email: p.email || '',
      address: p.address || '',
      dateOfBirth: p.date_of_birth ? String(p.date_of_birth).slice(0, 10) : '',
      gender: (p.gender || '') as '' | 'FEMALE' | 'MALE' | 'OTHER' | 'PREFER_NOT_TO_SAY',
      emergencyContact: p.emergency_contact || '',
      createLoginAccount: false,
      password: '',
    });
    setShowFormModal(true);
  };

  const openCredentials = (p: PatientCrmRow) => {
    setCredTarget(p);
    setCredForm({
      email: p.email || '',
      newPassword: '',
      isActive: p.account_is_active ?? true,
    });
  };

  const rows = patientsQuery.data?.data || [];
  const meta = patientsQuery.data?.meta || { page: 1, limit: 20, total: 0 };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Patient CRM & Profiles</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Centralized online + walk-in patient registry, visit/token/payment history, outstanding
            balances, and portal credentials.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" /> Add Patient
        </button>
      </div>

      {msg && (
        <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          {msg}
        </div>
      )}
      {err && <ErrorState message={err} />}

      <SectionCard title="Registered Patients">
        <TableToolbar
          search={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search by patient ID, name, phone, or email..."
        >
          <select
            value={accountStatus}
            onChange={(e) => {
              setAccountStatus(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Accounts</option>
            <option value="ACTIVE">Active Login</option>
            <option value="INACTIVE">Deactivated Login</option>
            <option value="WALK_IN">Walk-in Only (No Login)</option>
          </select>
        </TableToolbar>

        {patientsQuery.isLoading ? (
          <LoadingState label="Loading patient records..." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-3 font-medium">Patient ID</th>
                    <th className="py-2 pr-3 font-medium">Name & Contact</th>
                    <th className="py-2 pr-3 font-medium">Demographics</th>
                    <th className="py-2 pr-3 font-medium">Portal Login</th>
                    <th className="py-2 pr-3 font-medium text-right">Visits</th>
                    <th className="py-2 pr-3 font-medium text-right">Billed / Net Paid / Due</th>
                    <th className="py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((p) => {
                    const netPaid = Number(p.total_paid ?? 0) - Number(p.total_refunded ?? 0);
                    const due = Math.max(0, Number(p.total_billed ?? 0) - netPaid);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-3 font-mono font-semibold text-teal-800">
                          {p.patient_code || 'PAT'}
                        </td>
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-slate-900">{p.full_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {p.phone} {p.email ? `· ${p.email}` : ''}
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-[11px] text-slate-600">
                          <div>{p.gender || '—'}</div>
                          <div>{p.address || 'No address recorded'}</div>
                        </td>
                        <td className="py-3 pr-3">
                          {!p.has_login_account ? (
                            <span className="px-2 py-0.5 text-[10px] rounded bg-slate-100 text-slate-600">
                              Walk-In Only
                            </span>
                          ) : p.account_is_active ? (
                            <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-100 text-emerald-800">
                              Active
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-rose-100 text-rose-800">
                              Deactivated
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums">
                          {p.total_appointments ?? 0}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums">
                          ₹{Number(p.total_billed ?? 0)} / ₹{netPaid} /{' '}
                          <span className={due > 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'}>
                            ₹{due}
                          </span>
                        </td>
                        <td className="py-3 text-right space-x-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSummaryPatientId(p.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-slate-300 rounded hover:bg-slate-50"
                          >
                            <Eye className="h-3 w-3" /> 360 View
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-teal-200 text-teal-800 rounded hover:bg-teal-50"
                          >
                            <Edit3 className="h-3 w-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => openCredentials(p)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-amber-200 text-amber-800 rounded hover:bg-amber-50"
                          >
                            <KeyRound className="h-3 w-3" /> Login
                          </button>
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

      {/* Add / Edit Patient Modal */}
      <Modal
        open={showFormModal}
        onClose={() => {
          setShowFormModal(false);
          setFormErr(null);
        }}
        title={editingPatient ? `Edit Patient: ${editingPatient.full_name}` : 'Register New Patient'}
        maxWidth="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-3 text-xs"
        >
          {formErr && <ErrorState message={formErr} />}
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
              <label className="block font-medium text-slate-700 mb-1">Phone Number *</label>
              <input
                type="text"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Date of Birth</label>
              <input
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Gender</label>
              <select
                value={form.gender}
                onChange={(e) =>
                  setForm({
                    ...form,
                    gender: e.target.value as '' | 'FEMALE' | 'MALE' | 'OTHER' | 'PREFER_NOT_TO_SAY',
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select gender</option>
                <option value="FEMALE">Female</option>
                <option value="MALE">Male</option>
                <option value="OTHER">Other</option>
                <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Emergency Contact</label>
              <input
                type="text"
                value={form.emergencyContact}
                onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            {!editingPatient && (
              <div className="sm:col-span-2 space-y-2 border-t border-slate-100 pt-2">
                <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.createLoginAccount}
                    onChange={(e) => setForm({ ...form, createLoginAccount: e.target.checked })}
                  />
                  <span>Create Portal Login Account for Patient</span>
                </label>
                {form.createLoginAccount && (
                  <input
                    type="password"
                    required
                    minLength={8}
                    placeholder="Initial password (min 8 chars)"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                )}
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
              Save Patient
            </button>
          </div>
        </form>
      </Modal>

      {/* Portal Credentials Modal */}
      <Modal
        open={Boolean(credTarget)}
        onClose={() => setCredTarget(null)}
        title={`Portal Login Account: ${credTarget?.full_name || ''}`}
        maxWidth="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            credMutation.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">Portal Email</label>
            <input
              type="email"
              value={credForm.email}
              onChange={(e) => setCredForm({ ...credForm, email: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              {credTarget?.has_login_account ? 'New Password (optional)' : 'Initial Password *'}
            </label>
            <input
              type="password"
              required={!credTarget?.has_login_account}
              minLength={8}
              value={credForm.newPassword}
              onChange={(e) => setCredForm({ ...credForm, newPassword: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <label className="inline-flex items-center gap-2 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={credForm.isActive}
              onChange={(e) => setCredForm({ ...credForm, isActive: e.target.checked })}
            />
            <span>Account Active</span>
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCredTarget(null)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={credMutation.isPending}
              className="px-4 py-1.5 font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Update Account
            </button>
          </div>
        </form>
      </Modal>

      {/* Patient 360 Summary Modal */}
      <Modal
        open={Boolean(summaryPatientId)}
        onClose={() => setSummaryPatientId(null)}
        title="Patient 360 Profile, History & Financial Summary"
        maxWidth="max-w-4xl"
      >
        {summaryQuery.isLoading ? (
          <LoadingState label="Loading patient history..." />
        ) : summaryQuery.data ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] uppercase text-slate-500">Total Billed</div>
                <div className="text-lg font-bold font-mono">
                  ₹{summaryQuery.data.financialSummary.totalBilled}
                </div>
              </div>
              <div className="bg-teal-50 border border-teal-200 rounded-lg p-3">
                <div className="text-[10px] uppercase text-teal-700">Net Paid</div>
                <div className="text-lg font-bold font-mono text-teal-800">
                  ₹{summaryQuery.data.financialSummary.netPaid}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] uppercase text-slate-500">Refunded</div>
                <div className="text-lg font-bold font-mono text-rose-700">
                  ₹{summaryQuery.data.financialSummary.totalRefunded}
                </div>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                <div className="text-[10px] uppercase text-amber-800">Outstanding Due</div>
                <div className="text-lg font-bold font-mono text-amber-900">
                  ₹{summaryQuery.data.financialSummary.outstandingBalance}
                </div>
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-slate-900 mb-1.5">
                Appointment & Token History ({summaryQuery.data.appointments.length})
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Token</th>
                      <th className="px-3 py-2">Doctor</th>
                      <th className="px-3 py-2">Treatment</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Fee / Paid</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summaryQuery.data.appointments.map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-mono">{a.appointment_date}</td>
                        <td className="px-3 py-2 font-mono font-semibold text-teal-800">
                          {a.token_number}
                        </td>
                        <td className="px-3 py-2">{a.doctor_name}</td>
                        <td className="px-3 py-2">{a.consultation_type_name}</td>
                        <td className="px-3 py-2">
                          <StatusBadge status={a.status} />
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          ₹{a.fee_amount} / ₹{a.paid_amount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-slate-900 mb-1.5">
                Payment Transactions ({summaryQuery.data.payments.length})
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-48 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Receipt</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Method</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summaryQuery.data.payments.map((pt) => (
                      <tr key={pt.id}>
                        <td className="px-3 py-2 font-mono font-semibold text-teal-800">
                          {pt.receipt_number}
                        </td>
                        <td className="px-3 py-2 font-mono">{formatClinicTime12h(pt.payment_date)}</td>
                        <td className="px-3 py-2">{pt.payment_method}</td>
                        <td className="px-3 py-2">{pt.payment_status}</td>
                        <td className="px-3 py-2 text-right font-mono">₹{pt.amount_paid}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
