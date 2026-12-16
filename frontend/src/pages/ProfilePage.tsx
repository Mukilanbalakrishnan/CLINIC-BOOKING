import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { SectionCard } from '../components/ui/DataCard';
import { ErrorState, LoadingState } from '../components/ui/Feedback';
import { useAuth } from '../contexts/AuthContext';
import { api, getApiErrorMessage } from '../lib/api';
import type { Patient } from '../types';

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    dateOfBirth: '',
    gender: '',
    skinType: '',
    allergies: '',
    emergencyContact: '',
  });

  const patientQuery = useQuery({
    queryKey: ['patient-profile', user?.patientId],
    enabled: Boolean(user?.patientId),
    queryFn: async () =>
      (await api.get<{ data: Patient }>(`/patients/${user!.patientId}`)).data.data,
  });

  useEffect(() => {
    if (patientQuery.data) {
      const p = patientQuery.data;
      setForm({
        fullName: p.full_name || '',
        phone: p.phone || '',
        email: p.email || '',
        dateOfBirth: p.date_of_birth ? p.date_of_birth.slice(0, 10) : '',
        gender: p.gender || '',
        skinType: p.skin_type || '',
        allergies: p.allergies || '',
        emergencyContact: p.emergency_contact || '',
      });
    }
  }, [patientQuery.data]);

  const updateMutation = useMutation({
    mutationFn: async () => {
      await api.patch(`/patients/${user!.patientId}`, {
        fullName: form.fullName,
        phone: form.phone,
        email: form.email || undefined,
        dateOfBirth: form.dateOfBirth || undefined,
        gender: form.gender || undefined,
        skinType: form.skinType || undefined,
        allergies: form.allergies || undefined,
        emergencyContact: form.emergencyContact || undefined,
      });
    },
    onSuccess: async () => {
      setErrorMsg(null);
      setSavedMsg('Profile updated successfully.');
      queryClient.invalidateQueries({ queryKey: ['patient-profile'] });
      await refreshUser();
    },
    onError: (err) => setErrorMsg(getApiErrorMessage(err)),
  });

  if (patientQuery.isLoading) return <LoadingState label="Loading patient profile..." />;
  if (patientQuery.isError) return <ErrorState message={getApiErrorMessage(patientQuery.error)} />;

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Patient Profile</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Keep your contact and dermatology profile details accurate for appointments.
        </p>
      </div>

      {savedMsg && (
        <div className="p-3.5 text-xs font-medium text-[#1D7F69] bg-[#DDF3EA] border border-[#A7DFC9] rounded-2xl">
          {savedMsg}
        </div>
      )}
      {errorMsg && <ErrorState message={errorMsg} />}

      <SectionCard title="Personal & Clinical Details">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateMutation.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
            <input
              type="date"
              value={form.dateOfBirth}
              onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
            <select
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white"
            >
              <option value="">Select</option>
              <option value="FEMALE">Female</option>
              <option value="MALE">Male</option>
              <option value="OTHER">Other</option>
              <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Skin Type</label>
            <input
              value={form.skinType}
              onChange={(e) => setForm({ ...form, skinType: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Allergies</label>
            <input
              value={form.allergies}
              onChange={(e) => setForm({ ...form, allergies: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Emergency Contact
            </label>
            <input
              value={form.emergencyContact}
              onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
            />
          </div>

          <div className="sm:col-span-2 pt-2">
            <button
              type="submit"
              disabled={updateMutation.isPending}
              className="dashboard-btn-primary text-sm disabled:opacity-50"
            >
              {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </SectionCard>
    </div>
  );
}
