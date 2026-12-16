import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, CheckCircle2, Clock, Sparkles, Ticket, UserCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AvailabilityBadge } from '../components/ui/Badge';
import { SectionCard } from '../components/ui/DataCard';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/Feedback';
import { useAuth } from '../contexts/AuthContext';
import { api, getApiErrorMessage } from '../lib/api';
import { getTodayDateStr } from '../lib/date';
import type { Doctor, DoctorQueueAvailability, Patient } from '../types';

interface BookingConfirmation {
  appointmentId: string;
  tokenNumber: string;
  tokenSequence: number;
  patientName: string;
  patientPhone: string;
  doctorName: string;
  consultationTypeName: string;
  appointmentDate: string;
  bookedAt: string;
  bookedTimeLabel: string;
  status: string;
  queuePosition: number;
  projectedQueuePosition: number;
  isProvisional: boolean;
  estimatedWaitMinMinutes: number;
  estimatedWaitMaxMinutes: number;
  estimatedConsultationStart: string | null;
  estimatedConsultationEnd: string | null;
  estimatedWindowLabel: string | null;
  advisoryMessage: string;
}

export function BookAppointmentPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [today] = useState(getTodayDateStr);
  const [doctorId, setDoctorId] = useState(searchParams.get('doctorId') || '');
  const [consultationTypeId, setConsultationTypeId] = useState('');
  const [appointmentDate, setAppointmentDate] = useState(today);
  const [patientName, setPatientName] = useState(user?.fullName || '');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientEmail, setPatientEmail] = useState(user?.email || '');
  const [notes, setNotes] = useState('');
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);

  const patientProfileQuery = useQuery({
    queryKey: ['patient-self', user?.patientId],
    enabled: Boolean(user?.patientId),
    queryFn: async () =>
      (await api.get<{ data: Patient }>(`/patients/${user!.patientId}`)).data.data,
  });

  useEffect(() => {
    if (patientProfileQuery.data) {
      setPatientName(patientProfileQuery.data.full_name || '');
      setPatientPhone(patientProfileQuery.data.phone || '');
      setPatientEmail(patientProfileQuery.data.email || '');
    } else if (user) {
      setPatientName((prev) => prev || user.fullName || '');
      setPatientEmail((prev) => prev || user.email || '');
    }
  }, [patientProfileQuery.data, user]);

  const doctorsQuery = useQuery({
    queryKey: ['doctors'],
    queryFn: async () => (await api.get<{ data: Doctor[] }>('/doctors')).data.data,
  });

  const selectedDoctor = (doctorsQuery.data || []).find((d) => d.id === doctorId) || null;

  useEffect(() => {
    if (!doctorId && doctorsQuery.data && doctorsQuery.data.length > 0) {
      setDoctorId(doctorsQuery.data[0].id);
    }
  }, [doctorId, doctorsQuery.data]);

  useEffect(() => {
    if (selectedDoctor) {
      const valid = selectedDoctor.consultation_types.some(
        (ct) => ct.id === consultationTypeId
      );
      if (!valid) {
        setConsultationTypeId(selectedDoctor.consultation_types[0]?.id || '');
      }
    }
  }, [selectedDoctor, consultationTypeId]);

  const availabilityQuery = useQuery({
    queryKey: ['availability', doctorId, consultationTypeId, appointmentDate],
    enabled: Boolean(doctorId && appointmentDate),
    queryFn: async () =>
      (
        await api.get<{ data: DoctorQueueAvailability }>('/availability', {
          params: {
            doctorId,
            consultationTypeId: consultationTypeId || undefined,
            date: appointmentDate,
          },
        })
      ).data.data,
    refetchInterval: 15000,
  });

  const bookMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<{ data: BookingConfirmation }>('/appointments/online', {
        doctorId,
        consultationTypeId,
        appointmentDate,
        patientName: patientName.trim() || undefined,
        patientPhone: patientPhone.trim() || undefined,
        patientEmail: patientEmail.trim() || '',
        notes: notes.trim() || undefined,
      });
      return res.data.data;
    },
    onSuccess: (data) => {
      setBookingError(null);
      setConfirmation(data);
      queryClient.invalidateQueries({ queryKey: ['availability'] });
      queryClient.invalidateQueries({ queryKey: ['my-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['doctor-queue'] });
    },
    onError: (err) => {
      setBookingError(getApiErrorMessage(err, 'Could not complete token booking'));
      availabilityQuery.refetch();
    },
  });

  if (confirmation) {
    const posText =
      confirmation.queuePosition > 0
        ? `#${confirmation.queuePosition} in active queue`
        : `#${confirmation.projectedQueuePosition} (Pre-arrival)`;

    return (
      <div className="max-w-2xl mx-auto">
        <SectionCard>
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h1 className="text-lg font-semibold text-slate-900">
                  Queue Token Confirmed
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Your sequential consultation token has been issued dynamically.
                </p>
              </div>
            </div>

            <div className="bg-[#1F838E] text-white rounded-2xl grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-4 p-4 sm:p-5">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-white/75">
                  Token Number
                </div>
                <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">
                  {confirmation.tokenNumber}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-white/75">
                  Queue Position
                </div>
                <div className="text-sm font-semibold text-white tabular-nums mt-1.5">
                  {posText}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-white/75">
                  Est. Consultation Window
                </div>
                <div className="text-sm font-bold text-white font-mono tabular-nums mt-1.5">
                  {confirmation.estimatedWindowLabel || 'Calculating'}
                  {confirmation.isProvisional && (
                    <span className="ml-1.5 text-[10px] font-sans font-semibold text-amber-200">
                      (Provisional)
                    </span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-white/75">
                  Estimated Wait
                </div>
                <div className="text-sm font-semibold text-white tabular-nums mt-1.5">
                  {confirmation.estimatedWaitMinMinutes}–{confirmation.estimatedWaitMaxMinutes} min
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600 bg-white border border-slate-200 rounded-md p-3.5">
              <p>
                <span className="font-medium text-slate-900">Patient:</span>{' '}
                {confirmation.patientName}
              </p>
              <p>
                <span className="font-medium text-slate-900">Date:</span>{' '}
                <span className="font-mono tabular-nums">{confirmation.appointmentDate}</span>
              </p>
              <p>
                <span className="font-medium text-slate-900">Doctor:</span>{' '}
                {confirmation.doctorName}
              </p>
              <p>
                <span className="font-medium text-slate-900">Consultation Type:</span>{' '}
                {confirmation.consultationTypeName}
              </p>
            </div>

            <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {confirmation.advisoryMessage ||
                'Your token is confirmed. Your estimated consultation time may change depending on consultation duration and queue progress.'}
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                to="/my-appointments"
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded hover:bg-teal-800"
              >
                Track My Token & Live Queue
              </Link>
              <button
                type="button"
                onClick={() => {
                  setConfirmation(null);
                  setNotes('');
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50"
              >
                Book Another Visit
              </button>
            </div>
          </div>
        </SectionCard>
      </div>
    );
  }

  const avail = availabilityQuery.data;

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0B524C] font-semibold">
          Self-Service Queue Intake
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-normal text-[#0C1414] mt-0.5">
          Book Queue Token
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Select a specialist, consultation type, and date. Our smart queue automatically assigns
          the next token and estimates your live consultation window — no rigid time-slot picking.
        </p>
      </div>

      {!user && (
        <div className="bg-amber-50 border border-amber-200 rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
          <span>Please sign in or register as a patient to request a clinic queue token.</span>
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="px-3 py-1.5 bg-white border border-amber-300 rounded font-medium hover:bg-amber-100"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="px-3 py-1.5 bg-teal-700 text-white rounded font-medium hover:bg-teal-800"
            >
              Register
            </Link>
          </div>
        </div>
      )}

      {bookingError && <ErrorState message={bookingError} />}

      {doctorsQuery.isLoading ? (
        <LoadingState label="Loading specialists and queue status..." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left column: Doctor, Treatment & Date */}
          <div className="lg:col-span-5 min-w-0 space-y-4">
            <SectionCard title="1. Specialist, Treatment & Date">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Select Doctor
                  </label>
                  <select
                    value={doctorId}
                    onChange={(e) => setDoctorId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:border-teal-700"
                  >
                    {(doctorsQuery.data || []).map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.full_name} — {doc.specialization}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Consultation Type
                  </label>
                  <div className="space-y-2">
                    {(selectedDoctor?.consultation_types || []).map((ct) => {
                      const active = ct.id === consultationTypeId;
                      return (
                        <button
                          key={ct.id}
                          type="button"
                          onClick={() => setConsultationTypeId(ct.id)}
                          className={`w-full text-left p-3 rounded border transition-colors ${
                            active
                              ? 'border-teal-700 bg-teal-50/60'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900">{ct.name}</span>
                            <span className="text-xs font-mono text-teal-800 tabular-nums">
                              ~{ct.estimatedDurationMinutes} min · ₹{Number(ct.feeAmount)}
                            </span>
                          </div>
                          {ct.description && (
                            <p className="text-[11px] text-slate-500 mt-1">{ct.description}</p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" /> Appointment Date
                    </span>
                  </label>
                  <input
                    type="date"
                    min={today}
                    value={appointmentDate}
                    onChange={(e) => setAppointmentDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>
            </SectionCard>
          </div>

          {/* Right column: Queue Forecast & Patient Details */}
          <div className="lg:col-span-7 min-w-0 space-y-4">
            <SectionCard
              title="2. Live Queue & Dynamic Consultation Estimate"
              subtitle="Tokens are issued sequentially across online and reception bookings"
            >
              {availabilityQuery.isLoading ? (
                <LoadingState label="Calculating live queue position and wait estimate..." />
              ) : availabilityQuery.isError ? (
                <ErrorState
                  message={getApiErrorMessage(availabilityQuery.error)}
                  onRetry={() => availabilityQuery.refetch()}
                />
              ) : !avail?.isWorkingDay || !avail.isBookable ? (
                <EmptyState
                  title={
                    !avail?.isWorkingDay
                      ? 'Doctor Unavailable on Selected Date'
                      : 'Token Booking Closed'
                  }
                  description={
                    avail?.reason ||
                    'Please select another date or specialist to generate a queue token.'
                  }
                />
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="text-xs text-slate-600">
                      Working Hours:{' '}
                      <strong className="font-mono text-slate-900">
                        {avail.workingHours?.startTimeLabel} – {avail.workingHours?.endTimeLabel}
                      </strong>
                    </div>
                    <div className="flex items-center gap-2">
                      <AvailabilityBadge status={avail.doctorAvailabilityStatus} />
                      {avail.isProvisionalEstimate && (
                        <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded bg-amber-100 text-amber-800 border border-amber-200">
                          Provisional Estimate
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="bg-[#1F838E] text-white rounded-2xl grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-4 p-4 sm:p-5">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-white/75 flex items-center gap-1.5">
                        <Ticket className="h-3 w-3 text-white" /> Next Token
                      </div>
                      <div className="text-xl font-mono font-bold text-white tabular-nums mt-1">
                        {avail.nextTokenNumberPreview}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-white/75">
                        Ahead in Queue
                      </div>
                      <div className="text-sm font-semibold text-white tabular-nums mt-1.5">
                        {avail.activeQueueCount} checked-in · {avail.preArrivalCount} pre-arrival
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-white/75 flex items-center gap-1.5">
                        <Clock className="h-3 w-3 text-white" /> Est. Window
                      </div>
                      <div className="text-sm font-bold text-white font-mono tabular-nums mt-1.5">
                        {avail.estimatedWindowLabel || 'Calculating'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-white/75">
                        Est. Wait Time
                      </div>
                      <div className="text-sm font-semibold text-white tabular-nums mt-1.5">
                        {avail.estimatedWaitMinMinutes}–{avail.estimatedWaitMaxMinutes} min
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      Est. consultation duration: <strong>~{avail.estimatedDurationMinutes} min</strong>
                    </span>
                    <span className="tabular-nums">
                      Daily queue capacity remaining:{' '}
                      <strong>
                        {avail.remainingCapacity} / {avail.maxDailyCapacity}
                      </strong>
                    </span>
                  </div>

                  <div className="flex items-start gap-2 rounded bg-teal-50/70 border border-teal-100 px-3 py-2 text-[11px] text-teal-900">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 mt-0.5 text-teal-700" />
                    <span>
                      Your exact token number and dynamic consultation window are calculated upon
                      submission and update live as patients check in and complete consultations.
                    </span>
                  </div>
                </div>
              )}
            </SectionCard>

            <SectionCard title="3. Patient Details & Notes">
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Patient Name *
                    </label>
                    <input
                      type="text"
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                      placeholder="Full name"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-teal-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Phone Number *
                    </label>
                    <input
                      type="tel"
                      value={patientPhone}
                      onChange={(e) => setPatientPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-teal-700"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email Address (Optional)
                  </label>
                  <input
                    type="email"
                    value={patientEmail}
                    onChange={(e) => setPatientEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-teal-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Reason for Visit / Skin Concern (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Briefly describe your concern or treatment follow-up..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-teal-700"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <div className="text-xs text-slate-600">
                    {avail?.isBookable ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Ticket className="h-3.5 w-3.5 text-teal-700" />
                        <span>
                          Queue Date: <strong className="tabular-nums">{appointmentDate}</strong> ·
                          Next Token:{' '}
                          <strong className="font-mono text-teal-700">
                            {avail.nextTokenNumberPreview}
                          </strong>
                        </span>
                      </span>
                    ) : (
                      <span>Select a valid date above to generate a token.</span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={
                      !avail?.isBookable ||
                      !consultationTypeId ||
                      bookMutation.isPending ||
                      (Boolean(user) && (!patientName.trim() || !patientPhone.trim()))
                    }
                    onClick={() => {
                      if (!user) {
                        navigate('/login');
                        return;
                      }
                      bookMutation.mutate();
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded hover:bg-teal-800 disabled:opacity-50"
                  >
                    <UserCheck className="h-4 w-4" />
                    <span>
                      {bookMutation.isPending ? 'Generating Token...' : 'Book Queue Token'}
                    </span>
                  </button>
                </div>
              </div>
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  );
}
