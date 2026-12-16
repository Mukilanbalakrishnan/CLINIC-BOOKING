import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Plus } from 'lucide-react';
import { useState } from 'react';
import { SectionCard } from '../components/ui/DataCard';
import { ErrorState, LoadingState } from '../components/ui/Feedback';
import { Modal } from '../components/ui/Modal';
import { api, getApiErrorMessage } from '../lib/api';
import type { ConsultationType, Doctor } from '../types';

interface ConsultationTypeExt extends ConsultationType {
  treatment_code?: string;
  category?: string;
  is_follow_up_eligible?: boolean;
  applicable_doctors: Array<{
    doctorId: string;
    doctorName: string;
    specialization: string;
    customDurationMinutes: number | null;
    customCapacity: number | null;
    customFeeAmount?: number | null;
  }>;
}

export function AdminTreatmentsPage() {
  const queryClient = useQueryClient();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [editingCt, setEditingCt] = useState<ConsultationTypeExt | null>(null);
  const [showModal, setShowModal] = useState(false);

  const [form, setForm] = useState({
    name: '',
    category: 'CONSULTATION',
    description: '',
    estimatedDurationMinutes: 15,
    defaultCapacity: 1,
    feeAmount: 800,
    isFollowUpEligible: true,
    doctorOverrides: [] as Array<{
      doctorId: string;
      customDurationMinutes: number | null;
      customFeeAmount: number | null;
    }>,
  });

  const typesQuery = useQuery({
    queryKey: ['admin-consultation-types'],
    queryFn: async () =>
      (await api.get<{ data: ConsultationTypeExt[] }>('/consultation-types?includeInactive=true'))
        .data.data,
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors'],
    queryFn: async () => (await api.get<{ data: Doctor[] }>('/doctors')).data.data,
  });

  const openCreate = () => {
    setEditingCt(null);
    setForm({
      name: '',
      category: 'CONSULTATION',
      description: '',
      estimatedDurationMinutes: 15,
      defaultCapacity: 1,
      feeAmount: 800,
      isFollowUpEligible: true,
      doctorOverrides: [],
    });
    setShowModal(true);
  };

  const openEdit = (ct: ConsultationTypeExt) => {
    setEditingCt(ct);
    setForm({
      name: ct.name,
      category: ct.category || 'CONSULTATION',
      description: ct.description || '',
      estimatedDurationMinutes: ct.estimated_duration_minutes,
      defaultCapacity: ct.default_capacity,
      feeAmount: Number(ct.fee_amount),
      isFollowUpEligible: ct.is_follow_up_eligible ?? true,
      doctorOverrides: (ct.applicable_doctors || []).map((ad) => ({
        doctorId: ad.doctorId,
        customDurationMinutes: ad.customDurationMinutes,
        customFeeAmount: ad.customFeeAmount ?? null,
      })),
    });
    setShowModal(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editingCt) {
        await api.patch(`/consultation-types/${editingCt.id}`, {
          ...form,
          feeAmount: Number(form.feeAmount),
          estimatedDurationMinutes: Number(form.estimatedDurationMinutes),
          defaultCapacity: Number(form.defaultCapacity),
        });
      } else {
        await api.post('/consultation-types', {
          ...form,
          feeAmount: Number(form.feeAmount),
          estimatedDurationMinutes: Number(form.estimatedDurationMinutes),
          defaultCapacity: Number(form.defaultCapacity),
        });
      }
    },
    onSuccess: () => {
      setErr(null);
      setMsg(editingCt ? 'Consultation / treatment updated.' : 'Treatment created cleanly.');
      setShowModal(false);
      queryClient.invalidateQueries({ queryKey: ['admin-consultation-types'] });
      queryClient.invalidateQueries({ queryKey: ['consultation-types'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async (ct: ConsultationTypeExt) => {
      await api.patch(`/consultation-types/${ct.id}`, { isActive: !ct.is_active });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-consultation-types'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const toggleDoctorOverride = (doc: Doctor) => {
    const exists = form.doctorOverrides.some((d) => d.doctorId === doc.id);
    if (exists) {
      setForm({
        ...form,
        doctorOverrides: form.doctorOverrides.filter((d) => d.doctorId !== doc.id),
      });
    } else {
      setForm({
        ...form,
        doctorOverrides: [
          ...form.doctorOverrides,
          { doctorId: doc.id, customDurationMinutes: null, customFeeAmount: null },
        ],
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Consultation & Treatment Management
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure dermatology consultations & procedures, categories, base fees, per-doctor fee
            overrides, and dynamic queue duration defaults.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" /> Add Consultation / Treatment
        </button>
      </div>

      {msg && (
        <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          {msg}
        </div>
      )}
      {err && <ErrorState message={err} />}

      <SectionCard title="Configured Services & Procedures">
        {typesQuery.isLoading ? (
          <LoadingState label="Loading consultation types..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-3 font-medium">Code</th>
                  <th className="py-2 pr-3 font-medium">Treatment Name & Category</th>
                  <th className="py-2 pr-3 font-medium">Base Fee</th>
                  <th className="py-2 pr-3 font-medium">Default Duration</th>
                  <th className="py-2 pr-3 font-medium">Applicable Doctors & Overrides</th>
                  <th className="py-2 pr-3 font-medium">Follow-Up</th>
                  <th className="py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(typesQuery.data || []).map((ct) => (
                  <tr key={ct.id} className={!ct.is_active ? 'opacity-60 bg-slate-50' : ''}>
                    <td className="py-3 pr-3 font-mono font-semibold text-teal-800">
                      {ct.treatment_code || 'TRT'}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-900">{ct.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {ct.category || 'CONSULTATION'} {ct.description ? `· ${ct.description}` : ''}
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono font-semibold tabular-nums">
                      ₹{Number(ct.fee_amount)}
                    </td>
                    <td className="py-3 pr-3 font-mono tabular-nums">
                      {ct.estimated_duration_minutes}m
                    </td>
                    <td className="py-3 pr-3">
                      <div className="flex flex-wrap gap-1">
                        {ct.applicable_doctors.map((d) => (
                          <span
                            key={d.doctorId}
                            className="px-2 py-0.5 text-[10px] rounded bg-slate-100 text-slate-700 border border-slate-200"
                          >
                            {d.doctorName}
                            {d.customFeeAmount != null ? ` (₹${d.customFeeAmount})` : ''}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      {ct.is_follow_up_eligible ? (
                        <span className="text-emerald-700 font-medium">Eligible</span>
                      ) : (
                        <span className="text-slate-400">Standard</span>
                      )}
                    </td>
                    <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(ct)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-teal-200 text-teal-800 rounded hover:bg-teal-50"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleActiveMutation.mutate(ct)}
                        className="px-2 py-1 text-[11px] border border-slate-300 rounded hover:bg-slate-50"
                      >
                        {ct.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={editingCt ? `Edit Treatment: ${editingCt.name}` : 'Create Consultation / Treatment'}
        maxWidth="max-w-2xl"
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
              <label className="block font-medium text-slate-700 mb-1">Treatment Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Category *</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="CONSULTATION">Consultation</option>
                <option value="PROCEDURE">Procedure / Laser / Peel</option>
                <option value="FOLLOW_UP">Follow-Up</option>
                <option value="TRICHOLOGY">Trichology / Hair</option>
                <option value="DIAGNOSTICS">Skin Screening / Diagnostics</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Base Fee (INR) *</label>
              <input
                type="number"
                min={0}
                required
                value={form.feeAmount}
                onChange={(e) => setForm({ ...form, feeAmount: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Default Duration (minutes) *
              </label>
              <input
                type="number"
                min={5}
                max={240}
                required
                value={form.estimatedDurationMinutes}
                onChange={(e) =>
                  setForm({ ...form, estimatedDurationMinutes: Number(e.target.value) })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={form.isFollowUpEligible}
              onChange={(e) => setForm({ ...form, isFollowUpEligible: e.target.checked })}
            />
            <span>Eligible for follow-up pricing rules</span>
          </label>

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">
              Applicable Doctors & Optional Fee/Duration Overrides
            </label>
            <div className="space-y-2 max-h-48 overflow-y-auto border border-slate-200 rounded-lg p-3">
              {(doctorsQuery.data || []).map((doc) => {
                const ov = form.doctorOverrides.find((d) => d.doctorId === doc.id);
                return (
                  <div
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0"
                  >
                    <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={Boolean(ov)}
                        onChange={() => toggleDoctorOverride(doc)}
                      />
                      <span>{doc.full_name}</span>
                    </label>
                    {ov && (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          placeholder="Custom ₹"
                          value={ov.customFeeAmount ?? ''}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              doctorOverrides: form.doctorOverrides.map((x) =>
                                x.doctorId === doc.id
                                  ? {
                                      ...x,
                                      customFeeAmount: e.target.value
                                        ? Number(e.target.value)
                                        : null,
                                    }
                                  : x
                              ),
                            })
                          }
                          className="w-24 px-2 py-1 border border-slate-300 rounded text-[11px]"
                        />
                        <input
                          type="number"
                          placeholder="Dur (m)"
                          value={ov.customDurationMinutes ?? ''}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              doctorOverrides: form.doctorOverrides.map((x) =>
                                x.doctorId === doc.id
                                  ? {
                                      ...x,
                                      customDurationMinutes: e.target.value
                                        ? Number(e.target.value)
                                        : null,
                                    }
                                  : x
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
              onClick={() => setShowModal(false)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="px-4 py-1.5 font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Save Service
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
