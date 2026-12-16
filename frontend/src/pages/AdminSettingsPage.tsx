import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { SectionCard } from '../components/ui/DataCard';
import { ErrorState, LoadingState } from '../components/ui/Feedback';
import { useAuth } from '../contexts/AuthContext';
import { api, getApiErrorMessage } from '../lib/api';

export function AdminSettingsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [settingsForm, setSettingsForm] = useState({
    historicalLookbackDays: 30,
    checkInEarlyWindowMinutes: 60,
    lateArrivalGraceMinutes: 15,
    allowOnlineCancelHoursBefore: 2,
    emergencyPriorityMode: 'IMMEDIATE_NEXT',
    defaultSlotCapacity: 1,
    notificationsEnabled: true,
    whatsappEnabled: false,
    smsEnabled: false,
  });

  const [staffForm, setStaffForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    role: 'RECEPTIONIST' as 'RECEPTIONIST' | 'CLINIC_ADMIN',
  });

  const settingsQuery = useQuery({
    queryKey: ['clinic-settings'],
    queryFn: async () =>
      (
        await api.get<{
          data: {
            historical_lookback_days: number;
            check_in_early_window_minutes: number;
            late_arrival_grace_minutes: number;
            allow_online_cancel_hours_before: number;
            emergency_priority_mode: string;
            default_slot_capacity: number;
            notifications_enabled: boolean;
            whatsapp_enabled: boolean;
            sms_enabled: boolean;
          };
        }>('/settings')
      ).data.data,
  });

  useEffect(() => {
    if (settingsQuery.data) {
      const s = settingsQuery.data;
      setSettingsForm({
        historicalLookbackDays: s.historical_lookback_days,
        checkInEarlyWindowMinutes: s.check_in_early_window_minutes,
        lateArrivalGraceMinutes: s.late_arrival_grace_minutes,
        allowOnlineCancelHoursBefore: s.allow_online_cancel_hours_before,
        emergencyPriorityMode: s.emergency_priority_mode,
        defaultSlotCapacity: s.default_slot_capacity,
        notificationsEnabled: s.notifications_enabled,
        whatsappEnabled: s.whatsapp_enabled,
        smsEnabled: s.sms_enabled,
      });
    }
  }, [settingsQuery.data]);

  const usersQuery = useQuery({
    queryKey: ['staff-users'],
    queryFn: async () =>
      (
        await api.get<{
          data: Array<{
            id: string;
            full_name: string;
            email: string;
            role: string;
            is_active: boolean;
          }>;
        }>('/users')
      ).data.data,
  });

  const notificationsQuery = useQuery({
    queryKey: ['notification-logs'],
    queryFn: async () =>
      (
        await api.get<{
          data: Array<{
            id: string;
            patient_name: string | null;
            notification_type: string;
            channel: string;
            recipient: string;
            status: string;
            error_message: string | null;
            created_at: string;
          }>;
        }>('/notifications', { params: { limit: 20 } })
      ).data.data,
  });

  const saveSettingsMutation = useMutation({
    mutationFn: async () => {
      await api.patch('/settings', settingsForm);
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Clinic policies & settings saved.');
      queryClient.invalidateQueries({ queryKey: ['clinic-settings'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const createStaffMutation = useMutation({
    mutationFn: async () => {
      await api.post('/users', staffForm);
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Staff account created.');
      setStaffForm({
        fullName: '',
        email: '',
        phone: '',
        password: '',
        role: 'RECEPTIONIST',
      });
      queryClient.invalidateQueries({ queryKey: ['staff-users'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">
          Clinic Policies, Staff & Notifications
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage queue wait-time parameters, emergency priority rules, staff accounts, and delivery logs.
        </p>
      </div>

      {msg && (
        <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded">
          {msg}
        </div>
      )}
      {err && <ErrorState message={err} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 min-w-0">
          <SectionCard title="Queue & Policy Settings">
            {settingsQuery.isLoading ? (
              <LoadingState label="Loading settings..." />
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveSettingsMutation.mutate();
                }}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
              >
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Wait-Time Lookback (Days)
                  </label>
                  <input
                    type="number"
                    value={settingsForm.historicalLookbackDays}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        historicalLookbackDays: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Check-In Window Before (min)
                  </label>
                  <input
                    type="number"
                    value={settingsForm.checkInEarlyWindowMinutes}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        checkInEarlyWindowMinutes: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Late Arrival Grace (min)
                  </label>
                  <input
                    type="number"
                    value={settingsForm.lateArrivalGraceMinutes}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        lateArrivalGraceMinutes: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Online Cancel Cutoff (hrs)
                  </label>
                  <input
                    type="number"
                    value={settingsForm.allowOnlineCancelHoursBefore}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        allowOnlineCancelHoursBefore: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">
                    Emergency Priority Policy
                  </label>
                  <select
                    value={settingsForm.emergencyPriorityMode}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        emergencyPriorityMode: e.target.value,
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="IMMEDIATE_NEXT">Immediate Next (After Current Patient)</option>
                    <option value="TOP_OF_QUEUE">Top of Queue</option>
                    <option value="PRIORITY_WEIGHTED">Priority Score Weighted</option>
                  </select>
                </div>

                <div className="sm:col-span-2 space-y-1.5 pt-1">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settingsForm.notificationsEnabled}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          notificationsEnabled: e.target.checked,
                        })
                      }
                    />
                    <span>Enable Clinic Notifications</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settingsForm.whatsappEnabled}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, whatsappEnabled: e.target.checked })
                      }
                    />
                    <span>WhatsApp Provider Integration (requires env credentials)</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settingsForm.smsEnabled}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, smsEnabled: e.target.checked })
                      }
                    />
                    <span>SMS Provider Integration (requires env credentials)</span>
                  </label>
                </div>

                <div className="sm:col-span-2 pt-2">
                  <button
                    type="submit"
                    disabled={saveSettingsMutation.isPending}
                    className="px-4 py-2 bg-teal-700 text-white font-medium rounded hover:bg-teal-800"
                  >
                    {saveSettingsMutation.isPending ? 'Saving...' : 'Save Clinic Settings'}
                  </button>
                </div>
              </form>
            )}
          </SectionCard>
        </div>

        {/* Staff Accounts */}
        <div className="lg:col-span-6 min-w-0 space-y-4">
          <SectionCard title="Create Staff Account">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createStaffMutation.mutate();
              }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs"
            >
              <input
                required
                placeholder="Full Name"
                value={staffForm.fullName}
                onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-300 rounded"
              />
              <input
                required
                type="email"
                placeholder="Email"
                value={staffForm.email}
                onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-300 rounded"
              />
              <input
                placeholder="Phone"
                value={staffForm.phone}
                onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-300 rounded"
              />
              <select
                value={staffForm.role}
                onChange={(e) =>
                  setStaffForm({
                    ...staffForm,
                    role: e.target.value as 'RECEPTIONIST' | 'CLINIC_ADMIN',
                  })
                }
                className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="RECEPTIONIST">Receptionist</option>
                {user?.role === 'SUPER_ADMIN' && (
                  <option value="CLINIC_ADMIN">Clinic Admin</option>
                )}
              </select>
              <input
                required
                type="password"
                placeholder="Initial Password (min 8)"
                value={staffForm.password}
                onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-300 rounded"
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-teal-700 text-white font-medium rounded hover:bg-teal-800"
              >
                Add Staff User
              </button>
            </form>
          </SectionCard>

          <SectionCard title="Active Directory Users">
            <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 text-xs">
              {(usersQuery.data || []).map((u) => (
                <div key={u.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900">{u.full_name}</div>
                    <div className="text-[11px] text-slate-500">{u.email}</div>
                  </div>
                  <span className="px-2 py-0.5 text-[10px] font-semibold uppercase bg-slate-100 border border-slate-200 rounded">
                    {u.role}
                  </span>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>
      </div>

      {/* Notification Delivery Audit */}
      <SectionCard
        title="Notification Delivery Attempts"
        subtitle="Audit log of in-app, WhatsApp, and SMS dispatch status"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <th className="py-2 pr-3 font-medium">Type</th>
                <th className="py-2 pr-3 font-medium">Channel</th>
                <th className="py-2 pr-3 font-medium">Patient / Recipient</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(notificationsQuery.data || []).map((n) => (
                <tr key={n.id}>
                  <td className="py-2 pr-3 font-medium">{n.notification_type}</td>
                  <td className="py-2 pr-3">{n.channel}</td>
                  <td className="py-2 pr-3">
                    {n.patient_name ? `${n.patient_name} (${n.recipient})` : n.recipient}
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                        n.status === 'SENT'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {n.status}
                    </span>
                  </td>
                  <td className="py-2 text-slate-500">{n.error_message || 'Delivered'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
