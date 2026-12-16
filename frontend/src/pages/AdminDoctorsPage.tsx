import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Eye, Plus, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { AvailabilityBadge } from '../components/ui/Badge';
import { SectionCard } from '../components/ui/DataCard';
import { TableToolbar } from '../components/ui/DataTable';
import { ErrorState, LoadingState } from '../components/ui/Feedback';
import { Modal } from '../components/ui/Modal';
import { api, getApiErrorMessage } from '../lib/api';
import type { ConsultationType, Doctor } from '../types';

interface DoctorExt extends Doctor {
  doctor_code?: string;
  medical_registration_number?: string | null;
  consultation_fee?: number | string;
  follow_up_fee?: number | string;
}

interface DoctorProfileData {
  doctor: DoctorExt;
  performance: {
    total_appointments: number;
    completed_count: number;
    cancelled_count: number;
    no_show_count: number;
    active_queue_count: number;
    avg_duration_minutes: number;
  };
  revenue: {
    grossCollections: number;
    totalRefunds: number;
    netRevenue: number;
  };
  recentAppointments: Array<{
    id: string;
    appointment_date: string;
    status: string;
    booking_source: string;
    fee_amount: number;
    patient_name: string;
    patient_phone: string;
    consultation_type_name: string;
    token_number: string;
    paid_amount: number;
  }>;
}

export function AdminDoctorsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [showFormModal, setShowFormModal] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<DoctorExt | null>(null);
  const [profileDoctorId, setProfileDoctorId] = useState<string | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    specialization: '',
    qualification: '',
    medicalRegistrationNumber: '',
    contactPhone: '',
    email: '',
    profileImageUrl: '',
    bio: '',
    consultationFee: 800,
    followUpFee: 500,
    defaultConsultationDurationMinutes: 15,
    maxDailyCapacity: 40,
    password: '',
    consultationTypes: [] as Array<{
      consultationTypeId: string;
      customDurationMinutes: number | null;
      customFeeAmount: number | null;
    }>,
  });

  const doctorsQuery = useQuery({
    queryKey: ['admin-doctors', search],
    queryFn: async () =>
      (
        await api.get<{ data: DoctorExt[] }>('/doctors', {
          params: { includeInactive: 'true', search: search || undefined },
        })
      ).data.data,
  });

  const typesQuery = useQuery({
    queryKey: ['consultation-types'],
    queryFn: async () =>
      (await api.get<{ data: ConsultationType[] }>('/consultation-types')).data.data,
  });

  const profileQuery = useQuery({
    queryKey: ['doctor-profile', profileDoctorId],
    enabled: Boolean(profileDoctorId),
    queryFn: async () =>
      (await api.get<{ data: DoctorProfileData }>(`/doctors/${profileDoctorId}/profile`)).data
        .data,
  });

  const openCreateModal = () => {
    setEditingDoctor(null);
    setForm({
      fullName: '',
      specialization: '',
      qualification: '',
      medicalRegistrationNumber: '',
      contactPhone: '',
      email: '',
      profileImageUrl: '',
      bio: '',
      consultationFee: 800,
      followUpFee: 500,
      defaultConsultationDurationMinutes: 15,
      maxDailyCapacity: 40,
      password: '',
      consultationTypes: [],
    });
    setShowFormModal(true);
  };

  const openEditModal = (doc: DoctorExt) => {
    setEditingDoctor(doc);
    setForm({
      fullName: doc.full_name,
      specialization: doc.specialization,
      qualification: doc.qualification,
      medicalRegistrationNumber: doc.medical_registration_number || '',
      contactPhone: doc.contact_phone,
      email: doc.email,
      profileImageUrl: doc.profile_image_url || '',
      bio: doc.bio || '',
      consultationFee: Number(doc.consultation_fee ?? 800),
      followUpFee: Number(doc.follow_up_fee ?? 500),
      defaultConsultationDurationMinutes: doc.default_consultation_duration_minutes,
      maxDailyCapacity: doc.max_daily_capacity,
      password: '',
      consultationTypes: (doc.consultation_types || []).map((ct) => ({
        consultationTypeId: ct.id,
        customDurationMinutes: ct.estimatedDurationMinutes ?? null,
        customFeeAmount:
          (ct as unknown as { customFeeAmount?: number | null }).customFeeAmount ?? null,
      })),
    });
    setShowFormModal(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editingDoctor) {
        await api.patch(`/doctors/${editingDoctor.id}`, {
          fullName: form.fullName,
          specialization: form.specialization,
          qualification: form.qualification,
          medicalRegistrationNumber: form.medicalRegistrationNumber,
          contactPhone: form.contactPhone,
          email: form.email,
          profileImageUrl: form.profileImageUrl,
          bio: form.bio,
          consultationFee: Number(form.consultationFee),
          followUpFee: Number(form.followUpFee),
          defaultConsultationDurationMinutes: Number(form.defaultConsultationDurationMinutes),
          maxDailyCapacity: Number(form.maxDailyCapacity),
          consultationTypes: form.consultationTypes,
        });
      } else {
        await api.post('/doctors', {
          ...form,
          consultationFee: Number(form.consultationFee),
          followUpFee: Number(form.followUpFee),
          defaultConsultationDurationMinutes: Number(form.defaultConsultationDurationMinutes),
          maxDailyCapacity: Number(form.maxDailyCapacity),
          password: form.password || undefined,
        });
      }
    },
    onSuccess: () => {
      setErr(null);
      setMsg(editingDoctor ? 'Doctor profile & fees updated.' : 'Doctor registered successfully.');
      setShowFormModal(false);
      queryClient.invalidateQueries({ queryKey: ['admin-doctors'] });
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async (doc: DoctorExt) => {
      await api.patch(`/doctors/${doc.id}`, { isActive: !doc.is_active });
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Doctor status updated.');
      queryClient.invalidateQueries({ queryKey: ['admin-doctors'] });
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const toggleAvailabilityMutation = useMutation({
    mutationFn: async ({ docId, status }: { docId: string; status: string }) => {
      await api.patch(`/doctors/${docId}/availability-status`, { availabilityStatus: status });
    },
    onSuccess: () => {
      setErr(null);
      queryClient.invalidateQueries({ queryKey: ['admin-doctors'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const toggleCtAssignment = (ct: ConsultationType) => {
    const exists = form.consultationTypes.some((c) => c.consultationTypeId === ct.id);
    if (exists) {
      setForm({
        ...form,
        consultationTypes: form.consultationTypes.filter((c) => c.consultationTypeId !== ct.id),
      });
    } else {
      setForm({
        ...form,
        consultationTypes: [
          ...form.consultationTypes,
          {
            consultationTypeId: ct.id,
            customDurationMinutes: ct.estimated_duration_minutes,
            customFeeAmount: null,
          },
        ],
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Doctor Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Register specialists, manage registration credentials, consultation & follow-up fees,
            per-treatment fee overrides, revenue, and performance.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" />
          Add New Doctor
        </button>
      </div>

      {msg && (
        <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          {msg}
        </div>
      )}
      {err && <ErrorState message={err} />}

      <SectionCard title="Clinic Doctors Directory">
        <TableToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by doctor name, ID, email, or specialization..."
        />

        {doctorsQuery.isLoading ? (
          <LoadingState label="Loading doctors..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-3 font-medium">Doctor ID</th>
                  <th className="py-2 pr-3 font-medium">Specialist</th>
                  <th className="py-2 pr-3 font-medium">Reg # / Contact</th>
                  <th className="py-2 pr-3 font-medium">Fees (Consult / Follow-up)</th>
                  <th className="py-2 pr-3 font-medium">Capacity / Dur</th>
                  <th className="py-2 pr-3 font-medium">Availability</th>
                  <th className="py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(doctorsQuery.data || []).map((doc) => (
                  <tr key={doc.id} className={!doc.is_active ? 'opacity-60 bg-slate-50' : ''}>
                    <td className="py-3 pr-3 font-mono font-semibold text-teal-800">
                      {doc.doctor_code || 'DOC'}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2.5">
                        {doc.profile_image_url ? (
                          <img
                            src={doc.profile_image_url}
                            alt={doc.full_name}
                            className="h-8 w-8 rounded-full object-cover border border-slate-200"
                          />
                        ) : (
                          <div className="h-8 w-8 rounded-full bg-teal-50 text-teal-700 font-semibold flex items-center justify-center border border-teal-200">
                            {doc.full_name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-slate-900">{doc.full_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {doc.specialization} · {doc.qualification}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-mono text-[11px] text-slate-700">
                        {doc.medical_registration_number || '—'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {doc.contact_phone} · {doc.email}
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono tabular-nums text-slate-800">
                      ₹{Number(doc.consultation_fee ?? 0)} / ₹{Number(doc.follow_up_fee ?? 0)}
                    </td>
                    <td className="py-3 pr-3 tabular-nums text-slate-700">
                      {doc.max_daily_capacity}/day · {doc.default_consultation_duration_minutes}m
                    </td>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-1.5">
                        <AvailabilityBadge status={doc.availability_status} />
                        <select
                          value={doc.availability_status}
                          onChange={(e) =>
                            toggleAvailabilityMutation.mutate({
                              docId: doc.id,
                              status: e.target.value,
                            })
                          }
                          className="text-[11px] border border-slate-200 rounded px-1 py-0.5 bg-white"
                        >
                          <option value="AVAILABLE">Available</option>
                          <option value="PAUSED">Paused</option>
                          <option value="ON_BREAK">On Break</option>
                          <option value="OFFLINE">Offline</option>
                        </select>
                      </div>
                    </td>
                    <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setProfileDoctorId(doc.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-slate-300 rounded hover:bg-slate-50"
                      >
                        <Eye className="h-3 w-3" /> Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(doc)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-teal-200 text-teal-800 rounded hover:bg-teal-50"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStatusMutation.mutate(doc)}
                        className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border ${
                          doc.is_active
                            ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                            : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {doc.is_active ? (
                          <>
                            <UserX className="h-3 w-3" /> Deactivate
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3 w-3" /> Activate
                          </>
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

      {/* Add / Edit Doctor Modal */}
      <Modal
        open={showFormModal}
        onClose={() => setShowFormModal(false)}
        title={editingDoctor ? `Edit Doctor: ${editingDoctor.full_name}` : 'Register New Doctor'}
        maxWidth="max-w-3xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4 text-xs"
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
              <label className="block font-medium text-slate-700 mb-1">Specialization *</label>
              <input
                type="text"
                required
                value={form.specialization}
                onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Qualification *</label>
              <input
                type="text"
                required
                value={form.qualification}
                onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Medical Registration Number
              </label>
              <input
                type="text"
                value={form.medicalRegistrationNumber}
                onChange={(e) =>
                  setForm({ ...form, medicalRegistrationNumber: e.target.value })
                }
                placeholder="e.g. KMC-88412"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone Number *</label>
              <input
                type="text"
                required
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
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
              <label className="block font-medium text-slate-700 mb-1">
                Consultation Fee (INR)
              </label>
              <input
                type="number"
                min={0}
                value={form.consultationFee}
                onChange={(e) => setForm({ ...form, consultationFee: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Follow-Up Fee (INR)
              </label>
              <input
                type="number"
                min={0}
                value={form.followUpFee}
                onChange={(e) => setForm({ ...form, followUpFee: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Default Consultation Duration (min)
              </label>
              <input
                type="number"
                min={5}
                max={240}
                value={form.defaultConsultationDurationMinutes}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultConsultationDurationMinutes: Number(e.target.value),
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Max Daily Patient Capacity
              </label>
              <input
                type="number"
                min={1}
                max={300}
                value={form.maxDailyCapacity}
                onChange={(e) => setForm({ ...form, maxDailyCapacity: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">
                Profile Photo URL (Optional)
              </label>
              <input
                type="url"
                value={form.profileImageUrl}
                onChange={(e) => setForm({ ...form, profileImageUrl: e.target.value })}
                placeholder="https://..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            {!editingDoctor && (
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Portal Login Password (Optional, min 8 chars)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">
              Consultation Types & Doctor-Specific Fee / Duration Overrides
            </label>
            <div className="space-y-2 max-h-48 overflow-y-auto border border-slate-200 rounded-lg p-3">
              {(typesQuery.data || []).map((ct) => {
                const mapping = form.consultationTypes.find(
                  (c) => c.consultationTypeId === ct.id
                );
                return (
                  <div
                    key={ct.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0"
                  >
                    <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={Boolean(mapping)}
                        onChange={() => toggleCtAssignment(ct)}
                      />
                      <span>
                        {ct.name} (Default: ₹{Number(ct.fee_amount)}, {ct.estimated_duration_minutes}m)
                      </span>
                    </label>
                    {mapping && (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          placeholder="Custom ₹"
                          value={mapping.customFeeAmount ?? ''}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              consultationTypes: form.consultationTypes.map((m) =>
                                m.consultationTypeId === ct.id
                                  ? {
                                      ...m,
                                      customFeeAmount: e.target.value
                                        ? Number(e.target.value)
                                        : null,
                                    }
                                  : m
                              ),
                            })
                          }
                          className="w-24 px-2 py-1 border border-slate-300 rounded text-[11px]"
                        />
                        <input
                          type="number"
                          placeholder="Dur (m)"
                          value={mapping.customDurationMinutes ?? ''}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              consultationTypes: form.consultationTypes.map((m) =>
                                m.consultationTypeId === ct.id
                                  ? {
                                      ...m,
                                      customDurationMinutes: e.target.value
                                        ? Number(e.target.value)
                                        : null,
                                    }
                                  : m
                              ),
                            })
                          }
                          className="w-20 px-2 py-1 border border-slate-300 rounded text-[11px]"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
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
              className="px-4 py-1.5 font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
            >
              {saveMutation.isPending ? 'Saving...' : 'Save Doctor'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Doctor 360 Profile Modal */}
      <Modal
        open={Boolean(profileDoctorId)}
        onClose={() => setProfileDoctorId(null)}
        title="Doctor Profile, Revenue & Appointment History"
        maxWidth="max-w-4xl"
      >
        {profileQuery.isLoading ? (
          <LoadingState label="Loading doctor profile & financials..." />
        ) : profileQuery.isError ? (
          <ErrorState message={getApiErrorMessage(profileQuery.error)} />
        ) : profileQuery.data ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] uppercase text-slate-500">Total Appointments</div>
                <div className="text-lg font-bold text-slate-900 font-mono">
                  {profileQuery.data.performance.total_appointments}
                </div>
                <div className="text-[11px] text-slate-500">
                  {profileQuery.data.performance.completed_count} completed ·{' '}
                  {profileQuery.data.performance.no_show_count} no-show
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] uppercase text-slate-500">Avg Duration</div>
                <div className="text-lg font-bold text-slate-900 font-mono">
                  {profileQuery.data.performance.avg_duration_minutes} min
                </div>
              </div>
              <div className="bg-teal-50 border border-teal-200 rounded-lg p-3">
                <div className="text-[10px] uppercase text-teal-700">Net Revenue</div>
                <div className="text-lg font-bold text-teal-800 font-mono">
                  ₹{profileQuery.data.revenue.netRevenue.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-teal-700">
                  Gross ₹{profileQuery.data.revenue.grossCollections}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] uppercase text-slate-500">Refunds Issued</div>
                <div className="text-lg font-bold text-rose-700 font-mono">
                  ₹{profileQuery.data.revenue.totalRefunds.toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            <div>
              <h3 className="font-semibold text-slate-800 mb-2">Recent Appointments</h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Token</th>
                      <th className="px-3 py-2">Patient</th>
                      <th className="px-3 py-2">Treatment</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Fee / Paid</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {profileQuery.data.recentAppointments.map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-mono">{a.appointment_date}</td>
                        <td className="px-3 py-2 font-mono font-semibold text-teal-800">
                          {a.token_number}
                        </td>
                        <td className="px-3 py-2">{a.patient_name}</td>
                        <td className="px-3 py-2">{a.consultation_type_name}</td>
                        <td className="px-3 py-2">{a.status}</td>
                        <td className="px-3 py-2 text-right font-mono">
                          ₹{a.fee_amount} / ₹{a.paid_amount}
                        </td>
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
