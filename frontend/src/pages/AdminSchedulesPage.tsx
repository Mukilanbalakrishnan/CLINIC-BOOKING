import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarCheck2,
  CalendarOff,
  CheckCircle2,
  Clock,
  Coffee,
  Ticket,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AvailabilityBadge } from '../components/ui/Badge';
import { SectionCard } from '../components/ui/DataCard';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/Feedback';
import { useAuth } from '../contexts/AuthContext';
import { api, getApiErrorMessage } from '../lib/api';
import { formatClinicTime12h, getTodayDateStr } from '../lib/date';
import type { Doctor } from '../types';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON_FIRST_ORDER = [1, 2, 3, 4, 5, 6, 0];

interface BreakRow {
  id: string;
  title: string;
  break_type: string;
  day_of_week: number | null;
  break_date: string | null;
  start_time: string;
  end_time: string;
}

export function AdminSchedulesPage() {
  const { user } = useAuth();
  const canEditSchedule =
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'CLINIC_ADMIN' ||
    Boolean(user?.permissions?.schedules?.edit);
  const queryClient = useQueryClient();

  const [today] = useState(getTodayDateStr);
  const todayDayIndex = useMemo(() => {
    const [y, m, d] = today.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }, [today]);

  const [selectedDocId, setSelectedDocId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [schedForm, setSchedForm] = useState({
    dayOfWeek: 1,
    startTime: '09:00',
    endTime: '17:00',
    isActive: true,
  });

  const [breakForm, setBreakForm] = useState({
    title: 'Lunch Break',
    breakType: 'LUNCH' as 'LUNCH' | 'BREAK' | 'TEMPORARY_UNAVAILABILITY',
    breakDate: today,
    startTime: '13:00',
    endTime: '13:45',
  });

  const [leaveForm, setLeaveForm] = useState({
    leaveDate: today,
    leaveType: 'LEAVE' as 'HOLIDAY' | 'LEAVE' | 'CONFERENCE' | 'EMERGENCY',
    reason: '',
  });

  const doctorsQuery = useQuery({
    queryKey: ['admin-doctors-sched'],
    queryFn: async () =>
      (await api.get<{ data: Doctor[] }>('/doctors?includeInactive=true')).data.data,
  });

  useEffect(() => {
    if (!selectedDocId && doctorsQuery.data && doctorsQuery.data.length > 0) {
      setSelectedDocId(doctorsQuery.data[0].id);
    }
  }, [selectedDocId, doctorsQuery.data]);

  const selectedDoctor = (doctorsQuery.data || []).find((d) => d.id === selectedDocId) || null;

  const [capDur, setCapDur] = useState({ maxDailyCapacity: 40, defaultDuration: 15 });

  useEffect(() => {
    if (selectedDoctor) {
      setCapDur({
        maxDailyCapacity: selectedDoctor.max_daily_capacity,
        defaultDuration: selectedDoctor.default_consultation_duration_minutes,
      });
    }
  }, [selectedDoctor]);

  const schedulesQuery = useQuery({
    queryKey: ['doctor-schedules', selectedDocId],
    enabled: Boolean(selectedDocId),
    queryFn: async () =>
      (
        await api.get<{
          data: {
            schedules: Array<{
              id: string;
              day_of_week: number;
              start_time: string;
              end_time: string;
              is_active: boolean;
            }>;
            breaks: BreakRow[];
            leaves: Array<{
              id: string;
              leave_date: string;
              leave_type: string;
              reason: string;
            }>;
          };
        }>('/schedules', { params: { doctorId: selectedDocId } })
      ).data.data,
  });

  const saveCapMutation = useMutation({
    mutationFn: async () => {
      await api.patch(`/doctors/${selectedDocId}`, {
        maxDailyCapacity: Number(capDur.maxDailyCapacity),
        defaultConsultationDurationMinutes: Number(capDur.defaultDuration),
      });
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Doctor daily queue limit and duration updated.');
      queryClient.invalidateQueries({ queryKey: ['admin-doctors-sched'] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const saveScheduleMutation = useMutation({
    mutationFn: async () => {
      await api.post('/schedules', {
        doctorId: selectedDocId,
        dayOfWeek: Number(schedForm.dayOfWeek),
        startTime: schedForm.startTime,
        endTime: schedForm.endTime,
        isActive: schedForm.isActive,
      });
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Working hours saved cleanly (token queue mode).');
      queryClient.invalidateQueries({ queryKey: ['doctor-schedules', selectedDocId] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const addBreakMutation = useMutation({
    mutationFn: async () => {
      await api.post('/schedules/breaks', {
        doctorId: selectedDocId,
        title: breakForm.title,
        breakType: breakForm.breakType,
        breakDate: breakForm.breakDate,
        startTime: breakForm.startTime,
        endTime: breakForm.endTime,
      });
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Break / temporary unavailability added; live queue wait times recalculated.');
      queryClient.invalidateQueries({ queryKey: ['doctor-schedules', selectedDocId] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const addLeaveMutation = useMutation({
    mutationFn: async () => {
      await api.post('/schedules/leaves', {
        doctorId: selectedDocId,
        leaveDate: leaveForm.leaveDate,
        leaveType: leaveForm.leaveType,
        reason: leaveForm.reason || 'Clinic holiday / doctor leave',
      });
    },
    onSuccess: () => {
      setErr(null);
      setMsg('Leave / holiday recorded.');
      setLeaveForm({ ...leaveForm, reason: '' });
      queryClient.invalidateQueries({ queryKey: ['doctor-schedules', selectedDocId] });
    },
    onError: (e) => setErr(getApiErrorMessage(e)),
  });

  const deleteBreakMutation = useMutation({
    mutationFn: async (breakId: string) => {
      await api.delete(`/schedules/breaks/${breakId}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['doctor-schedules', selectedDocId] }),
  });

  const deleteLeaveMutation = useMutation({
    mutationFn: async (leaveId: string) => {
      await api.delete(`/schedules/leaves/${leaveId}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['doctor-schedules', selectedDocId] }),
  });

  const sortedSchedules = useMemo(() => {
    const raw = schedulesQuery.data?.schedules || [];
    const byDay = new Map(raw.map((r) => [r.day_of_week, r]));
    return MON_FIRST_ORDER.map((dayIdx) => byDay.get(dayIdx)).filter(Boolean) as Array<{
      id: string;
      day_of_week: number;
      start_time: string;
      end_time: string;
      is_active: boolean;
    }>;
  }, [schedulesQuery.data?.schedules]);

  // Group identical recurring weekday breaks for clean read-only scanning
  const groupedBreaks = useMemo(() => {
    const raw = schedulesQuery.data?.breaks || [];
    if (canEditSchedule) return null;

    const groups = new Map<
      string,
      {
        key: string;
        title: string;
        breakType: string;
        startTime: string;
        endTime: string;
        days: number[];
        dates: string[];
      }
    >();

    for (const b of raw) {
      const k = b.break_date
        ? `date:${b.id}`
        : `rec:${b.title}:${b.break_type}:${b.start_time}:${b.end_time}`;
      if (!groups.has(k)) {
        groups.set(k, {
          key: k,
          title: b.title,
          breakType: b.break_type,
          startTime: b.start_time,
          endTime: b.end_time,
          days: [],
          dates: [],
        });
      }
      const g = groups.get(k)!;
      if (b.break_date) g.dates.push(b.break_date);
      else if (b.day_of_week !== null) g.days.push(b.day_of_week);
    }

    return Array.from(groups.values());
  }, [schedulesQuery.data?.breaks, canEditSchedule]);

  const activeDayCount = sortedSchedules.filter((s) => s.is_active).length;

  return (
    <div className="space-y-6">
      {/* Header + 1-Click Doctor Switcher Pills */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#143D44] tracking-tight">
              {canEditSchedule ? 'Doctor Schedule Management' : 'Doctor Schedules & Availability'}
            </h1>
            <p className="text-xs text-[#5B7D84] mt-0.5">
              {canEditSchedule
                ? 'Configure working hours, daily token capacity, recurring breaks, holidays, and leaves.'
                : 'Quick reference for specialist working hours, break windows, leaves, and live room availability.'}
            </p>
          </div>
        </div>

        {/* 1-Click Doctor Pills */}
        <div className="p-1.5 rounded-2xl bg-white border border-[#DCE9ED] inline-flex flex-wrap gap-1.5 shadow-2xs">
          {(doctorsQuery.data || []).map((doc) => {
            const active = doc.id === selectedDocId;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => setSelectedDocId(doc.id)}
                className={`px-3.5 py-2 text-xs rounded-xl flex items-center gap-2 transition-all ${
                  active
                    ? 'bg-[#1F838E] text-white font-semibold shadow-xs'
                    : 'text-[#5B7D84] hover:bg-[#F1F8FA] hover:text-[#143D44] font-medium'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    doc.availability_status === 'AVAILABLE'
                      ? 'bg-emerald-400'
                      : doc.availability_status === 'OFFLINE'
                        ? 'bg-slate-400'
                        : 'bg-amber-400'
                  }`}
                />
                <span>{doc.full_name}</span>
                <span className={`text-[11px] hidden sm:inline ${active ? 'text-white/75' : 'text-[#7F9DA3]'}`}>
                  · {doc.specialization}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {msg && (
        <div className="px-4 py-2.5 text-xs font-semibold text-emerald-800 bg-[#E7F7EE] border border-emerald-200 rounded-2xl flex items-center justify-between gap-2">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="underline text-[11px]">
            Dismiss
          </button>
        </div>
      )}
      {err && <ErrorState message={err} />}

      {/* Summary Parameter Cards */}
      {selectedDoctor && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-[#DCE9ED] p-5 flex items-center justify-between gap-3 shadow-[0_4px_16px_-10px_rgba(20,61,68,0.08)]">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5B7D84]">
                Live Room Status
              </div>
              <div className="pt-0.5">
                <AvailabilityBadge status={selectedDoctor.availability_status} />
              </div>
              <div className="text-xs text-[#5B7D84]">
                {activeDayCount} working days / week
              </div>
            </div>
            <div className="h-11 w-11 rounded-2xl bg-[#E5F4F6] text-[#1F838E] flex items-center justify-center shrink-0">
              <CalendarCheck2 className="h-5 w-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#DCE9ED] p-5 flex items-center justify-between gap-3 shadow-[0_4px_16px_-10px_rgba(20,61,68,0.08)]">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5B7D84]">
                Daily Token Limit
              </div>
              {canEditSchedule ? (
                <div className="flex items-center gap-2 pt-0.5">
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={capDur.maxDailyCapacity}
                    onChange={(e) =>
                      setCapDur({ ...capDur, maxDailyCapacity: Number(e.target.value) })
                    }
                    className="w-24 px-2.5 py-1 text-sm font-bold border border-[#D7E8ED] rounded-xl"
                  />
                  <span className="text-xs text-[#5B7D84]">tokens</span>
                </div>
              ) : (
                <div className="text-2xl font-bold text-[#143D44] tabular-nums">
                  {selectedDoctor.max_daily_capacity}{' '}
                  <span className="text-xs font-medium text-[#5B7D84]">tokens / day</span>
                </div>
              )}
            </div>
            <div className="h-11 w-11 rounded-2xl bg-[#FEF4E1] text-amber-700 flex items-center justify-center shrink-0">
              <Ticket className="h-5 w-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#DCE9ED] p-5 flex items-center justify-between gap-3 shadow-[0_4px_16px_-10px_rgba(20,61,68,0.08)]">
            <div className="space-y-1 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5B7D84]">
                Avg Consultation Time
              </div>
              {canEditSchedule ? (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={capDur.defaultDuration}
                    onChange={(e) =>
                      setCapDur({ ...capDur, defaultDuration: Number(e.target.value) })
                    }
                    className="w-20 px-2.5 py-1 text-sm font-bold border border-[#D7E8ED] rounded-xl"
                  />
                  <button
                    type="button"
                    disabled={saveCapMutation.isPending}
                    onClick={() => saveCapMutation.mutate()}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1F838E] rounded-xl hover:bg-[#186A73]"
                  >
                    Save Limits
                  </button>
                </div>
              ) : (
                <div className="text-2xl font-bold text-[#143D44] tabular-nums">
                  {selectedDoctor.default_consultation_duration_minutes}{' '}
                  <span className="text-xs font-medium text-[#5B7D84]">min / visit</span>
                </div>
              )}
            </div>
            <div className="h-11 w-11 rounded-2xl bg-[#E6F6EC] text-emerald-700 flex items-center justify-center shrink-0">
              <Clock className="h-5 w-5" />
            </div>
          </div>
        </div>
      )}

      {/* Structured 3-Column Schedule Body */}
      {schedulesQuery.isLoading ? (
        <LoadingState label="Loading doctor schedule..." />
      ) : schedulesQuery.data ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Weekly Working Hours (No cramped scrollbars, Monday -> Sunday, 12-hour format) */}
          <SectionCard
            className="lg:col-span-5 min-w-0"
            title="Weekly Working Hours"
            subtitle="Consulting hours in Asia/Kolkata (IST)"
          >
            <div className="space-y-4 text-xs">
              {sortedSchedules.length === 0 ? (
                <EmptyState title="No working hours configured" />
              ) : (
                <div className="divide-y divide-[#EDF4F6] border border-[#DCE9ED] rounded-2xl overflow-hidden bg-white">
                  {sortedSchedules.map((s) => {
                    const isToday = s.day_of_week === todayDayIndex;
                    return (
                      <div
                        key={s.id}
                        className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 ${
                          isToday ? 'bg-[#E9F6F8]' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              s.is_active
                                ? isToday
                                  ? 'bg-[#1F838E]'
                                  : 'bg-emerald-500'
                                : 'bg-slate-300'
                            }`}
                          />
                          <span
                            className={`font-semibold ${
                              isToday ? 'text-[#143D44]' : 'text-slate-800'
                            }`}
                          >
                            {DAYS[s.day_of_week]}
                          </span>
                          {isToday && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#1F838E] text-white">
                              Today
                            </span>
                          )}
                        </div>
                        {s.is_active ? (
                          <span className="font-mono font-semibold text-[#143D44] tabular-nums">
                            {formatClinicTime12h(s.start_time)} – {formatClinicTime12h(s.end_time)}
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-500">
                            Off Day
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {canEditSchedule && (
                <div className="pt-3 border-t border-[#EDF4F6] space-y-2.5">
                  <div className="font-semibold text-[#143D44] flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#1F838E]" />
                    <span>Set Day Schedule</span>
                  </div>
                  <select
                    value={schedForm.dayOfWeek}
                    onChange={(e) =>
                      setSchedForm({ ...schedForm, dayOfWeek: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-[#D7E8ED] rounded-xl bg-white"
                  >
                    {DAYS.map((day, idx) => (
                      <option key={day} value={idx}>
                        {day}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="time"
                      value={schedForm.startTime}
                      onChange={(e) => setSchedForm({ ...schedForm, startTime: e.target.value })}
                      className="px-2.5 py-1.5 border border-[#D7E8ED] rounded-xl"
                    />
                    <input
                      type="time"
                      value={schedForm.endTime}
                      onChange={(e) => setSchedForm({ ...schedForm, endTime: e.target.value })}
                      className="px-2.5 py-1.5 border border-[#D7E8ED] rounded-xl"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={schedForm.isActive}
                      onChange={(e) => setSchedForm({ ...schedForm, isActive: e.target.checked })}
                    />
                    <span>Working day active</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => saveScheduleMutation.mutate()}
                    className="w-full py-2 bg-[#1F838E] text-white font-semibold rounded-xl hover:bg-[#186A73]"
                  >
                    Save Working Day
                  </button>
                </div>
              )}
            </div>
          </SectionCard>

          {/* Breaks & Temporary Unavailability (Clean grouped rows in read-only mode) */}
          <SectionCard
            className="lg:col-span-4 min-w-0"
            title="Breaks & Unavailability"
            subtitle="Pause periods factored into live wait windows"
          >
            <div className="space-y-4 text-xs">
              {canEditSchedule ? (
                schedulesQuery.data.breaks.length === 0 ? (
                  <p className="text-[#5B7D84]">No recurring breaks configured.</p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {schedulesQuery.data.breaks.map((b) => (
                      <div
                        key={b.id}
                        className="flex justify-between items-center p-3 bg-[#F7FBFC] border border-[#DCE9ED] rounded-xl"
                      >
                        <div>
                          <div className="font-semibold text-[#143D44]">{b.title}</div>
                          <div className="text-[11px] text-[#5B7D84] font-mono mt-0.5">
                            {b.break_date || DAYS[b.day_of_week ?? 0]} ·{' '}
                            {formatClinicTime12h(b.start_time)} – {formatClinicTime12h(b.end_time)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteBreakMutation.mutate(b.id)}
                          className="text-rose-600 hover:bg-rose-50 rounded-lg p-1.5"
                          aria-label="Delete break"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )
              ) : groupedBreaks && groupedBreaks.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <Coffee className="h-7 w-7 text-[#93B8BF] mx-auto" />
                  <p className="font-medium text-[#143D44]">No scheduled breaks</p>
                  <p className="text-[11px] text-[#5B7D84]">
                    Doctor runs continuous consultations during working hours.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {groupedBreaks?.map((g) => (
                    <div
                      key={g.key}
                      className="p-3.5 rounded-2xl bg-[#FAFDFE] border border-[#DCE9ED] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#143D44] flex items-center gap-1.5">
                          <Coffee className="h-3.5 w-3.5 text-amber-600" />
                          {g.title}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#FEF4E1] text-amber-800">
                          {g.breakType.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="font-mono font-semibold text-[#1F838E]">
                        {formatClinicTime12h(g.startTime)} – {formatClinicTime12h(g.endTime)}
                      </div>
                      <div className="text-[11px] text-[#5B7D84]">
                        {g.dates.length > 0
                          ? `Date: ${g.dates.join(', ')}`
                          : g.days.length >= 7
                            ? 'Applies every day (Mon – Sun)'
                            : `Days: ${g.days.map((d) => SHORT_DAYS[d]).join(', ')}`}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {canEditSchedule && (
                <div className="pt-3 border-t border-[#EDF4F6] space-y-2.5">
                  <div className="font-semibold text-[#143D44] flex items-center gap-1.5">
                    <Coffee className="h-3.5 w-3.5 text-amber-700" />
                    <span>Add Break Window</span>
                  </div>
                  <input
                    type="text"
                    placeholder="Title (e.g. Lunch Break)"
                    value={breakForm.title}
                    onChange={(e) => setBreakForm({ ...breakForm, title: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#D7E8ED] rounded-xl"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={breakForm.breakType}
                      onChange={(e) =>
                        setBreakForm({
                          ...breakForm,
                          breakType: e.target.value as 'LUNCH' | 'BREAK' | 'TEMPORARY_UNAVAILABILITY',
                        })
                      }
                      className="px-2.5 py-1.5 border border-[#D7E8ED] rounded-xl bg-white"
                    >
                      <option value="LUNCH">Lunch</option>
                      <option value="BREAK">Break</option>
                      <option value="TEMPORARY_UNAVAILABILITY">Temporary Pause</option>
                    </select>
                    <input
                      type="date"
                      value={breakForm.breakDate}
                      onChange={(e) => setBreakForm({ ...breakForm, breakDate: e.target.value })}
                      className="px-2.5 py-1.5 border border-[#D7E8ED] rounded-xl"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="time"
                      value={breakForm.startTime}
                      onChange={(e) => setBreakForm({ ...breakForm, startTime: e.target.value })}
                      className="px-2.5 py-1.5 border border-[#D7E8ED] rounded-xl"
                    />
                    <input
                      type="time"
                      value={breakForm.endTime}
                      onChange={(e) => setBreakForm({ ...breakForm, endTime: e.target.value })}
                      className="px-2.5 py-1.5 border border-[#D7E8ED] rounded-xl"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => addBreakMutation.mutate()}
                    className="w-full py-2 bg-amber-600 text-white font-semibold rounded-xl hover:bg-amber-700"
                  >
                    Add Break / Pause
                  </button>
                </div>
              )}
            </div>
          </SectionCard>

          {/* Holidays & Leaves (Polished empty state instead of blank card) */}
          <SectionCard
            className="lg:col-span-3 min-w-0"
            title="Holidays & Leaves"
            subtitle="Upcoming planned absences"
          >
            <div className="space-y-4 text-xs">
              {schedulesQuery.data.leaves.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <div className="h-10 w-10 rounded-full bg-[#E6F6EC] text-emerald-700 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <p className="font-semibold text-[#143D44]">No Upcoming Leaves</p>
                  <p className="text-[11px] text-[#5B7D84] leading-relaxed">
                    All working days follow the doctor&apos;s regular weekly schedule.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {schedulesQuery.data.leaves.map((l) => (
                    <div
                      key={l.id}
                      className="flex justify-between items-center p-3 bg-rose-50/60 border border-rose-200/70 rounded-xl"
                    >
                      <div>
                        <div className="font-semibold text-rose-900 font-mono">
                          {l.leave_date} · {l.leave_type}
                        </div>
                        <div className="text-[11px] text-rose-700 mt-0.5">
                          {l.reason || 'Unavailable'}
                        </div>
                      </div>
                      {canEditSchedule && (
                        <button
                          type="button"
                          onClick={() => deleteLeaveMutation.mutate(l.id)}
                          className="text-rose-600 hover:bg-rose-100 rounded-lg p-1.5"
                          aria-label="Delete leave"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {canEditSchedule && (
                <div className="pt-3 border-t border-[#EDF4F6] space-y-2.5">
                  <div className="font-semibold text-[#143D44] flex items-center gap-1.5">
                    <CalendarOff className="h-3.5 w-3.5 text-rose-700" />
                    <span>Mark Holiday or Leave</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={leaveForm.leaveDate}
                      onChange={(e) => setLeaveForm({ ...leaveForm, leaveDate: e.target.value })}
                      className="px-2.5 py-1.5 border border-[#D7E8ED] rounded-xl"
                    />
                    <select
                      value={leaveForm.leaveType}
                      onChange={(e) =>
                        setLeaveForm({
                          ...leaveForm,
                          leaveType: e.target.value as 'HOLIDAY' | 'LEAVE' | 'CONFERENCE' | 'EMERGENCY',
                        })
                      }
                      className="px-2.5 py-1.5 border border-[#D7E8ED] rounded-xl bg-white"
                    >
                      <option value="LEAVE">Doctor Leave</option>
                      <option value="HOLIDAY">Clinic Holiday</option>
                      <option value="CONFERENCE">Conference</option>
                      <option value="EMERGENCY">Emergency Leave</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    placeholder="Reason / note"
                    value={leaveForm.reason}
                    onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#D7E8ED] rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={() => addLeaveMutation.mutate()}
                    className="w-full py-2 bg-rose-600 text-white font-semibold rounded-xl hover:bg-rose-700"
                  >
                    Save Leave / Holiday
                  </button>
                </div>
              )}
            </div>
          </SectionCard>
        </div>
      ) : null}
    </div>
  );
}
