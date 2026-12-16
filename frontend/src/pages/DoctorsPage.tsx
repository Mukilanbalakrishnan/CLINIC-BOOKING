import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, Clock, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AvailabilityBadge } from '../components/ui/Badge';
import { SectionCard } from '../components/ui/DataCard';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/Feedback';
import { api, getApiErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type { Doctor } from '../types';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function DoctorsPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['doctors'],
    queryFn: async () => (await api.get<{ data: Doctor[] }>('/doctors')).data.data,
  });

  const filtered = (data || []).filter((doc) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      doc.full_name.toLowerCase().includes(q) ||
      doc.specialization.toLowerCase().includes(q) ||
      doc.consultation_types.some((ct) => ct.name.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Doctors & Treatments</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Browse dermatology specialists, working hours, and offered consultations.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search doctor or treatment..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-teal-700"
          />
        </div>
      </div>

      {isLoading ? (
        <LoadingState label="Loading doctors..." />
      ) : isError ? (
        <ErrorState message={getApiErrorMessage(error)} onRetry={() => refetch()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching specialists found"
          description="Try clearing your search filter."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((doc) => (
            <SectionCard key={doc.id}>
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-slate-900">{doc.full_name}</h2>
                    <p className="text-xs font-medium text-teal-700">{doc.specialization}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{doc.qualification}</p>
                  </div>
                  <AvailabilityBadge status={doc.availability_status} />
                </div>

                {doc.bio && <p className="text-xs text-slate-600 leading-relaxed">{doc.bio}</p>}

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                    Consultation Types
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {doc.consultation_types.map((ct) => (
                      <span
                        key={ct.id}
                        className="inline-flex items-center gap-1.5 px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded text-slate-700"
                      >
                        <span>{ct.name}</span>
                        <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {ct.estimatedDurationMinutes}m
                        </span>
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5 flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    <span>Weekly Schedule</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {doc.schedules.map((s) => (
                      <span
                        key={s.id}
                        className="px-2 py-0.5 text-[11px] bg-white border border-slate-200 rounded text-slate-600 tabular-nums"
                      >
                        {DAY_NAMES[s.dayOfWeek]} {s.startTime}–{s.endTime}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
                  <span className="text-xs text-slate-500 tabular-nums">
                    Max daily capacity: {doc.max_daily_capacity}
                  </span>
                  {user?.role === 'RECEPTIONIST' ? (
                    <Link
                      to="/reception"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1F838E] rounded-xl hover:bg-[#186A73]"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Open Live Queue</span>
                    </Link>
                  ) : (
                    <Link
                      to={`/book?doctorId=${doc.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded hover:bg-teal-800"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      <span>Book Appointment</span>
                    </Link>
                  )}
                </div>
              </div>
            </SectionCard>
          ))}
        </div>
      )}
    </div>
  );
}
