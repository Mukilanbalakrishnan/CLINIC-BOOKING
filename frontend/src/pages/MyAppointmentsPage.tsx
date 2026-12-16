import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  Clock,
  CreditCard,
  FileText,
  History,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Ticket,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  PrescriptionPrintModal,
  type PrintablePrescriptionPayload,
} from '../components/consultations/PrescriptionPrintModal';
import { DashboardCard } from '../components/dashboard/DashboardCard';
import { DashboardDataTable } from '../components/dashboard/DashboardDataTable';
import { DashboardEmptyState } from '../components/dashboard/DashboardEmptyState';
import { DashboardModal } from '../components/dashboard/DashboardModal';
import { DashboardQuickActions } from '../components/dashboard/DashboardQuickActions';
import { DashboardSkeleton } from '../components/dashboard/DashboardSkeleton';
import { DashboardStatCard } from '../components/dashboard/DashboardStatCard';
import { DashboardStatusBadge } from '../components/dashboard/DashboardStatusBadge';
import { DashboardWelcomeBanner } from '../components/dashboard/DashboardWelcomeBanner';
import { SourceBadge } from '../components/ui/Badge';
import { ErrorState, LoadingState } from '../components/ui/Feedback';
import { ReceiptModal } from '../components/ui/ReceiptModal';
import { useAuth } from '../contexts/AuthContext';
import { api, getApiErrorMessage } from '../lib/api';
import { formatClinicTime12h, formatClinicWindow, getTodayDateStr } from '../lib/date';
import { connectClinicSocket } from '../lib/socket';
import type {
  Appointment,
  Clinic,
  DoctorQueueAvailability,
  DoctorQueueState,
  Patient,
} from '../types';

interface TokenEstimate {
  appointmentId: string;
  tokenNumber: string;
  bookedAt?: string;
  checkedInAt?: string | null;
  status: string;
  queuePosition: number;
  projectedQueuePosition?: number;
  estimatedWaitMinMinutes: number;
  estimatedWaitMaxMinutes: number;
  estimatedConsultationStart?: string;
  estimatedConsultationEnd?: string;
  estimatedWindowLabel: string;
  doctorAvailabilityStatus: string;
}

interface PatientPaymentRow {
  id: string;
  appointment_id: string;
  amount_paid: string | number;
  consultation_fee: string | number;
  discount_amount: string | number;
  tax_amount: string | number;
  final_amount: string | number;
  payment_method: string;
  payment_status: string;
  payment_date: string;
  doctor_name: string;
  consultation_type_name: string;
  appointment_date: string;
  token_number?: string;
  receipt_id?: string | null;
  receipt_number?: string | null;
  refunded_amount?: number;
}

const ACTIVE_STATUSES = [
  'CONFIRMED',
  'BOOKED',
  'ARRIVED',
  'WAITING',
  'CALLED',
  'IN_CONSULTATION',
];

function CircularTokenRing({
  tokenNumber,
  status,
  queuePosition,
  totalActiveInQueue,
  isCheckedIn,
}: {
  tokenNumber: string;
  status: string;
  queuePosition: number;
  totalActiveInQueue: number;
  isCheckedIn: boolean;
}) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  // Real progress ratio strictly from backend queue data (no fabricated defaults)
  let progressRatio = 0;
  let ringSublabel = 'Pre-Arrival';
  if (status === 'IN_CONSULTATION') {
    progressRatio = 1;
    ringSublabel = 'In Room Now';
  } else if (status === 'CALLED') {
    progressRatio = 0.92;
    ringSublabel = 'Called Now';
  } else if (isCheckedIn && queuePosition > 0) {
    const denom = Math.max(queuePosition, totalActiveInQueue, 1);
    progressRatio = Math.max(0.18, Math.min(0.9, (denom - queuePosition + 1) / denom));
    ringSublabel = `Position #${queuePosition}`;
  } else if (isCheckedIn) {
    progressRatio = 0.5;
    ringSublabel = 'Checked In';
  }

  const dashOffset = circumference * (1 - progressRatio);

  return (
    <div className="relative flex items-center justify-center">
      <svg viewBox="0 0 140 140" className="w-36 h-36 -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="tokenRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#A17ACD" />
            <stop offset="100%" stopColor="#58377C" />
          </linearGradient>
        </defs>
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="#EDE4F7"
          strokeWidth="10"
        />
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="url(#tokenRingGrad)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#71677D]">
          Your Token
        </span>
        <span className="font-mono text-2xl font-bold text-[#493461] tabular-nums tracking-tight mt-0.5">
          {tokenNumber}
        </span>
        <span className="text-[11px] font-medium text-[#7952A3] mt-0.5">{ringSublabel}</span>
      </div>
    </div>
  );
}

export function MyAppointmentsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const activeTab = searchParams.get('tab') || 'overview';

  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [today] = useState(getTodayDateStr);
  const [newDate, setNewDate] = useState(today);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [printRxPayload, setPrintRxPayload] = useState<PrintablePrescriptionPayload | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);

  const clinicsQuery = useQuery({
    queryKey: ['clinics'],
    queryFn: async () => (await api.get<{ data: Clinic[] }>('/settings/clinics')).data.data,
  });

  const patientProfileQuery = useQuery({
    queryKey: ['patient-profile', user?.patientId],
    enabled: Boolean(user?.patientId),
    queryFn: async () =>
      (await api.get<{ data: Patient }>(`/patients/${user!.patientId}`)).data.data,
  });

  const apptsQuery = useQuery({
    queryKey: ['my-appointments'],
    enabled: Boolean(user),
    queryFn: async () =>
      (await api.get<{ data: Appointment[] }>('/appointments', { params: { limit: 100 } })).data
        .data,
  });

  const paymentsQuery = useQuery({
    queryKey: ['my-payments', user?.patientId],
    enabled: Boolean(user?.patientId),
    queryFn: async () =>
      (await api.get<{ data: PatientPaymentRow[] }>('/payments/my')).data.data,
  });

  const appointments = useMemo(() => apptsQuery.data || [], [apptsQuery.data]);
  const activeLive = useMemo(
    () =>
      [...appointments]
        .filter((a) => ACTIVE_STATUSES.includes(a.status))
        .sort((a, b) => a.appointment_date.localeCompare(b.appointment_date)),
    [appointments]
  );

  const primaryAppointment = activeLive[0] || null;

  const primaryEstimateQuery = useQuery({
    queryKey: ['token-estimate', primaryAppointment?.doctor_id, primaryAppointment?.id],
    enabled: Boolean(primaryAppointment),
    queryFn: async () =>
      (
        await api.get<{ data: TokenEstimate }>(
          `/queue/${primaryAppointment!.doctor_id}/estimate`,
          {
            params: {
              date: primaryAppointment!.appointment_date,
              appointmentId: primaryAppointment!.id,
            },
          }
        )
      ).data.data,
    refetchInterval: 20000,
  });

  const primaryQueueQuery = useQuery({
    queryKey: ['patient-doctor-queue', primaryAppointment?.doctor_id, primaryAppointment?.appointment_date],
    enabled: Boolean(primaryAppointment),
    queryFn: async () =>
      (
        await api.get<{ data: DoctorQueueState }>(`/queue/${primaryAppointment!.doctor_id}`, {
          params: { date: primaryAppointment!.appointment_date },
        })
      ).data.data,
    refetchInterval: 20000,
  });

  useEffect(() => {
    if (!user?.patientId) return;
    const socket = connectClinicSocket();
    if (!socket) return;

    socket.emit('subscribe:patient', { patientId: user.patientId });
    if (primaryAppointment?.doctor_id) {
      socket.emit('subscribe:doctor', { doctorId: primaryAppointment.doctor_id });
    }

    const onUpdate = () => {
      queryClient.invalidateQueries({ queryKey: ['my-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['token-estimate'] });
      queryClient.invalidateQueries({ queryKey: ['patient-doctor-queue'] });
      queryClient.invalidateQueries({ queryKey: ['my-payments'] });
    };

    socket.on('patient:token_updated', onUpdate);
    socket.on('queue:updated', onUpdate);
    return () => {
      socket.off('patient:token_updated', onUpdate);
      socket.off('queue:updated', onUpdate);
    };
  }, [user?.patientId, primaryAppointment?.doctor_id, queryClient]);

  const cancelMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.patch(`/appointments/${id}/cancel`, { reason: 'Cancelled by patient online' });
    },
    onSuccess: () => {
      setActionError(null);
      setActionMessage('Appointment token cancelled successfully.');
      queryClient.invalidateQueries({ queryKey: ['my-appointments'] });
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const rescheduleAvailabilityQuery = useQuery({
    queryKey: [
      'reschedule-availability',
      rescheduleTarget?.doctor_id,
      rescheduleTarget?.consultation_type_id,
      newDate,
    ],
    enabled: Boolean(rescheduleTarget && newDate),
    queryFn: async () =>
      (
        await api.get<{ data: DoctorQueueAvailability }>('/availability', {
          params: {
            doctorId: rescheduleTarget!.doctor_id,
            consultationTypeId: rescheduleTarget!.consultation_type_id,
            date: newDate,
          },
        })
      ).data.data,
  });

  const rescheduleMutation = useMutation({
    mutationFn: async () => {
      if (!rescheduleTarget || !newDate) throw new Error('Select a valid date');
      await api.patch(`/appointments/${rescheduleTarget.id}/reschedule`, {
        newDate,
        reason: 'Rescheduled by patient online',
      });
    },
    onSuccess: () => {
      setActionError(null);
      setActionMessage('Queue token rescheduled successfully.');
      setRescheduleTarget(null);
      queryClient.invalidateQueries({ queryKey: ['my-appointments'] });
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const completedWithRecords = useMemo(
    () =>
      appointments.filter(
        (a) =>
          a.status === 'COMPLETED' &&
          Boolean(
            (a.prescription &&
              ((a.prescription.diagnosis && a.prescription.diagnosis.trim()) ||
                (a.prescription.medications || []).some((m) => m.medicineName?.trim()))) ||
              a.clinical_notes
          )
      ),
    [appointments]
  );

  // Aggregate real treatment session progress from patient's booked & completed visits
  const treatmentProgress = useMemo(() => {
    const groups = new Map<string, { name: string; completed: number; total: number }>();
    for (const appt of appointments) {
      if (appt.status === 'CANCELLED') continue;
      const key = appt.consultation_type_name;
      const existing = groups.get(key) || { name: key, completed: 0, total: 0 };
      existing.total += 1;
      if (appt.status === 'COMPLETED') existing.completed += 1;
      groups.set(key, existing);
    }
    return Array.from(groups.values());
  }, [appointments]);

  const completedCount = useMemo(
    () => appointments.filter((a) => a.status === 'COMPLETED').length,
    [appointments]
  );

  const clinic = clinicsQuery.data?.[0];
  const patient = patientProfileQuery.data;
  const payments = paymentsQuery.data || [];
  const primaryEstimate = primaryEstimateQuery.data;
  const primaryQueue = primaryQueueQuery.data;

  const openPrescriptionPrint = (appt: Appointment) => {
    const rx = appt.prescription || {
      diagnosis: appt.clinical_notes || appt.consultation_type_name,
      complaints: appt.notes || '',
      vitalsOrSkinExam: '',
      medications: [],
      careInstructions: appt.clinical_notes || '',
      followUpAfter: '',
    };

    setPrintRxPayload({
      clinicName: clinic?.name || 'DermCare Clinical Institute',
      clinicAddress: clinic ? `${clinic.address}, ${clinic.city}` : undefined,
      clinicPhone: clinic?.phone,
      doctorName: appt.doctor_name,
      doctorQualification: appt.doctor_qualification || undefined,
      doctorSpecialization: appt.doctor_specialization,
      doctorRegNo: appt.doctor_reg_no || undefined,
      patientName: appt.patient_name,
      patientCode: appt.patient_code || undefined,
      patientPhone: appt.patient_phone,
      patientGender: patient?.gender || undefined,
      appointmentDate: appt.appointment_date,
      tokenNumber: appt.token_number,
      consultationTypeName: appt.consultation_type_name,
      prescription: {
        diagnosis: rx.diagnosis || '',
        complaints: rx.complaints || '',
        vitalsOrSkinExam: rx.vitalsOrSkinExam || '',
        medications: rx.medications || [],
        careInstructions: rx.careInstructions || '',
        followUpAfter: rx.followUpAfter || '',
      },
      clinicalNotes: appt.clinical_notes,
    });
  };

  const setTab = (tab: string) => {
    if (tab === 'overview') {
      setSearchParams({});
    } else {
      setSearchParams({ tab });
    }
  };

  if (apptsQuery.isLoading) {
    return <DashboardSkeleton />;
  }

  if (apptsQuery.isError) {
    return (
      <ErrorState
        message={getApiErrorMessage(apptsQuery.error)}
        onRetry={() => apptsQuery.refetch()}
      />
    );
  }

  const canModifyPrimary = primaryAppointment
    ? ['CONFIRMED', 'BOOKED', 'ARRIVED', 'WAITING'].includes(primaryAppointment.status)
    : false;

  const currentServingToken =
    primaryQueue?.currentConsultation?.tokenNumber ||
    (primaryQueue?.queue.find((q) => q.status === 'CALLED')?.tokenNumber ?? 'Standby');

  const activeQueueCount =
    (primaryQueue?.stats.waitingCount || 0) +
    (primaryQueue?.stats.arrivedCount || 0) +
    (primaryQueue?.stats.calledCount || 0) +
    (primaryQueue?.stats.inConsultationCount || 0);

  const primaryPos = primaryEstimate?.queuePosition || 0;
  const patientsAhead =
    primaryAppointment?.status === 'IN_CONSULTATION'
      ? 0
      : primaryPos > 0
        ? Math.max(0, primaryPos - 1)
        : activeQueueCount;

  const isCheckedIn = Boolean(
    primaryAppointment &&
      ['ARRIVED', 'WAITING', 'CALLED', 'IN_CONSULTATION'].includes(
        primaryEstimate?.status || primaryAppointment.status
      )
  );

  return (
    <div className="space-y-5 dashboard-fade-up">
      {/* Feedback Alerts */}
      {actionMessage && (
        <div className="p-3.5 rounded-2xl text-xs font-medium text-[#1D7F69] bg-[#DDF3EA] border border-[#A7DFC9] flex items-center justify-between gap-2">
          <span>{actionMessage}</span>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-[11px] font-bold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}
      {actionError && <ErrorState message={actionError} />}

      {/* Tab Navigation Strip (Visible when exploring sub-views or quick switching) */}
      {activeTab !== 'overview' && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E5DDED] rounded-2xl px-4 py-2.5 shadow-[0_4px_14px_rgba(73,52,97,0.05)]">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'overview', label: 'Overview' },
              { id: 'appointments', label: 'My Appointments' },
              { id: 'tokens', label: 'My Tokens' },
              { id: 'prescriptions', label: 'Prescriptions' },
              { id: 'reports', label: 'Reports' },
              { id: 'history', label: 'Medical History' },
              { id: 'payments', label: 'Payments' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  activeTab === t.id
                    ? 'bg-[#7952A3] text-white shadow-xs'
                    : 'text-[#51475E] hover:bg-[#EDE4F7]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <Link to="/book" className="dashboard-btn-primary text-xs px-3.5 py-2 min-h-[36px]">
            <CalendarPlus className="h-3.5 w-3.5" />
            <span>Book Appointment</span>
          </Link>
        </div>
      )}

      {activeTab === 'overview' && (
        <>
          {/* 1. Patient Photographic Welcome Banner */}
          <DashboardWelcomeBanner
            variant="patient"
            eyebrow="Patient Wellness Portal"
            title="Healthy Skin Starts with Right Care"
            description="Personalized dermatology care for clear, healthy and radiant skin."
            highlights={[
              'Expert Dermatologists',
              'Personalized Treatments',
              'Digital Prescriptions',
              'Easy Appointments',
            ]}
            actions={
              <>
                <Link
                  to="/book"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white text-[#493461] text-xs font-bold shadow-md hover:bg-[#EDE4F7] transition-colors"
                >
                  <CalendarPlus className="h-3.5 w-3.5 text-[#7952A3]" />
                  <span>Book Appointment</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    queryClient.invalidateQueries({ queryKey: ['my-appointments'] });
                    queryClient.invalidateQueries({ queryKey: ['token-estimate'] });
                    queryClient.invalidateQueries({ queryKey: ['patient-doctor-queue'] });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white/14 border border-white/25 text-white text-xs font-semibold hover:bg-white/22 transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Refresh Queue</span>
                </button>
              </>
            }
          />

          {/* 2. Four Horizontal Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            <DashboardStatCard
              label="Next Appointment"
              value={primaryAppointment ? primaryAppointment.appointment_date : 'None'}
              subtext={
                primaryAppointment
                  ? primaryAppointment.doctor_name
                  : 'Schedule your next consultation'
              }
              icon={<CalendarCheck className="h-4 w-4" />}
              tone="lavender"
            />
            <DashboardStatCard
              label="Current Token"
              value={primaryAppointment ? primaryAppointment.token_number : 'Standby'}
              subtext={
                primaryAppointment
                  ? `${primaryEstimate?.estimatedWindowLabel || 'Queue synchronizing'}`
                  : 'No active queue token today'
              }
              icon={<Ticket className="h-4 w-4" />}
              tone="plum"
            />
            <DashboardStatCard
              label="Treatments"
              value={treatmentProgress.length}
              subtext={`${completedCount} completed visit${completedCount === 1 ? '' : 's'}`}
              icon={<Sparkles className="h-4 w-4" />}
              tone="mint"
            />
            <DashboardStatCard
              label="Prescriptions"
              value={completedWithRecords.length}
              subtext="Verified digital doctor prescriptions"
              icon={<FileText className="h-4 w-4" />}
              tone="lavender"
            />
          </div>

          {/* 3. Main Three-Column Dashboard Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column (5/12): Upcoming Appointment + Treatment Progress */}
            <div className="lg:col-span-5 space-y-5 min-w-0">
              <DashboardCard
                title="Upcoming Appointment"
                subtitle="Next scheduled dermatology consultation"
                icon={<Stethoscope className="h-4 w-4" />}
              >
                {primaryAppointment ? (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        {primaryAppointment.doctor_profile_image_url ? (
                          <img
                            src={primaryAppointment.doctor_profile_image_url}
                            alt={primaryAppointment.doctor_name}
                            className="h-14 w-14 rounded-2xl object-cover border border-[#CDB7E8]/60 shrink-0"
                          />
                        ) : (
                          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-[#EDE4F7] to-[#CDB7E8] text-[#493461] font-bold text-base flex items-center justify-center border border-[#A17ACD]/30 shrink-0">
                            {primaryAppointment.doctor_name
                              .replace(/^Dr\.?\s+/i, '')
                              .split(' ')
                              .map((n) => n[0])
                              .slice(0, 2)
                              .join('')}
                          </div>
                        )}
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-[#292333] truncate">
                            {primaryAppointment.doctor_name}
                          </h3>
                          {primaryAppointment.doctor_qualification && (
                            <p className="text-[11px] font-medium text-[#7952A3] truncate">
                              {primaryAppointment.doctor_qualification}
                            </p>
                          )}
                          <p className="text-xs text-[#71677D] truncate mt-0.5">
                            {primaryAppointment.doctor_specialization}
                          </p>
                        </div>
                      </div>
                      <DashboardStatusBadge
                        status={primaryEstimate?.status || primaryAppointment.status}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 bg-[#FAF7FE] border border-[#E5DDED] rounded-2xl p-3.5 text-xs">
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#71677D]">
                          Appointment Date
                        </div>
                        <div className="font-mono font-bold text-[#292333] mt-0.5 tabular-nums">
                          {primaryAppointment.appointment_date}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#71677D]">
                          Est. Consultation
                        </div>
                        <div className="font-semibold text-[#58377C] mt-0.5 tabular-nums">
                          {primaryEstimate?.estimatedConsultationStart &&
                          primaryEstimate?.estimatedConsultationEnd
                            ? formatClinicWindow(
                                primaryEstimate.estimatedConsultationStart,
                                primaryEstimate.estimatedConsultationEnd
                              )
                            : primaryEstimate?.estimatedWindowLabel || 'Calculating...'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#71677D]">
                          Treatment
                        </div>
                        <div className="font-medium text-[#292333] mt-0.5 truncate">
                          {primaryAppointment.consultation_type_name}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#71677D]">
                          Clinic Suite
                        </div>
                        <div className="font-medium text-[#292333] mt-0.5 truncate">
                          {clinic?.name ? `${clinic.name.split(' ')[0]} Suite` : 'DermCare Suite'}
                        </div>
                      </div>
                    </div>

                    {canModifyPrimary && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[#71677D]">
                          Check-in handled at reception desk on arrival.
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setRescheduleTarget(primaryAppointment);
                              setNewDate(primaryAppointment.appointment_date);
                            }}
                            className="dashboard-btn-secondary text-xs px-3 py-1.5 min-h-[34px]"
                          >
                            <CalendarClock className="h-3.5 w-3.5 text-[#7952A3]" />
                            <span>Reschedule</span>
                          </button>
                          <button
                            type="button"
                            disabled={cancelMutation.isPending}
                            onClick={() => cancelMutation.mutate(primaryAppointment.id)}
                            className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-[#B53447] bg-[#FCE8EC] border border-[#F0B4BE] rounded-xl hover:bg-[#FAD7DE] disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <DashboardEmptyState
                    title="No upcoming appointments"
                    description="Book a dermatology consultation to receive your automatic token and live queue tracker."
                    icon={<CalendarPlus className="h-5 w-5" />}
                    action={
                      <Link to="/book" className="dashboard-btn-primary text-xs">
                        Book Appointment
                      </Link>
                    }
                  />
                )}
              </DashboardCard>

              <DashboardCard
                title="Treatment Progress"
                subtitle="Prescribed session completion across visit history"
                icon={<Activity className="h-4 w-4" />}
              >
                {treatmentProgress.length === 0 ? (
                  <DashboardEmptyState
                    title="No treatment history yet"
                    description="Completed dermatology consultations and follow-up plans will track here."
                  />
                ) : (
                  <div className="space-y-3.5">
                    {treatmentProgress.slice(0, 4).map((item) => {
                      const pct =
                        item.total > 0 ? Math.round((item.completed / item.total) * 100) : 0;
                      return (
                        <div key={item.name} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[#292333] truncate">{item.name}</span>
                            <span className="font-mono text-[11px] font-semibold text-[#7952A3] tabular-nums shrink-0">
                              {item.completed} / {item.total} sessions
                            </span>
                          </div>
                          <div className="w-full h-2.5 rounded-full bg-[#EDE4F7] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${pct}%`,
                                background: 'linear-gradient(90deg, #7952A3, #A17ACD)',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </DashboardCard>
            </div>

            {/* Middle Column (4/12): Live Queue & Token + Recent Prescriptions */}
            <div className="lg:col-span-4 space-y-5 min-w-0">
              <DashboardCard
                title="Live Queue & Token"
                subtitle="Real-time clinical queue telemetry"
                icon={<Ticket className="h-4 w-4" />}
                actions={
                  <button
                    type="button"
                    onClick={() => setTab('tokens')}
                    className="text-xs font-semibold text-[#7952A3] hover:underline"
                  >
                    All Tokens
                  </button>
                }
              >
                {primaryAppointment ? (
                  <div className="space-y-4">
                    <div className="flex flex-col items-center py-1">
                      <CircularTokenRing
                        tokenNumber={primaryAppointment.token_number}
                        status={primaryEstimate?.status || primaryAppointment.status}
                        queuePosition={primaryPos}
                        totalActiveInQueue={activeQueueCount}
                        isCheckedIn={isCheckedIn}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="bg-[#FAF7FE] border border-[#E5DDED] rounded-2xl p-3">
                        <div className="text-[10px] uppercase tracking-wider text-[#71677D] font-semibold">
                          Now Serving
                        </div>
                        <div className="font-mono text-sm font-bold text-[#493461] mt-1 tabular-nums">
                          {currentServingToken}
                        </div>
                      </div>
                      <div className="bg-[#FAF7FE] border border-[#E5DDED] rounded-2xl p-3">
                        <div className="text-[10px] uppercase tracking-wider text-[#71677D] font-semibold">
                          Patients Ahead
                        </div>
                        <div className="font-mono text-sm font-bold text-[#292333] mt-1 tabular-nums">
                          {patientsAhead}
                        </div>
                      </div>
                      <div className="bg-[#FAF7FE] border border-[#E5DDED] rounded-2xl p-3">
                        <div className="text-[10px] uppercase tracking-wider text-[#71677D] font-semibold">
                          Est. Wait Time
                        </div>
                        <div className="font-semibold text-[#7952A3] mt-1 tabular-nums">
                          {primaryEstimate
                            ? (primaryEstimate.status || primaryAppointment.status) ===
                              'IN_CONSULTATION'
                              ? 'In Progress'
                              : `${primaryEstimate.estimatedWaitMinMinutes}–${primaryEstimate.estimatedWaitMaxMinutes} min`
                            : 'Syncing...'}
                        </div>
                      </div>
                      <div className="bg-[#FAF7FE] border border-[#E5DDED] rounded-2xl p-3">
                        <div className="text-[10px] uppercase tracking-wider text-[#71677D] font-semibold">
                          Doctor Status
                        </div>
                        <div className="font-semibold text-[#279D83] mt-1">
                          {(primaryEstimate?.doctorAvailabilityStatus || 'AVAILABLE').replace(
                            /_/g,
                            ' '
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <DashboardEmptyState
                    title="No active queue token"
                    description="Once booked, your live circular token progress indicator and waiting estimate appear here."
                    icon={<Clock className="h-5 w-5" />}
                  />
                )}
              </DashboardCard>

              <DashboardCard
                title="Recent Prescriptions"
                subtitle="Doctor-issued prescriptions & care instructions"
                icon={<FileText className="h-4 w-4" />}
                actions={
                  completedWithRecords.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setTab('prescriptions')}
                      className="text-xs font-semibold text-[#7952A3] hover:underline"
                    >
                      View All
                    </button>
                  ) : undefined
                }
              >
                {completedWithRecords.length === 0 ? (
                  <DashboardEmptyState
                    title="No prescriptions issued yet"
                    description="After a consultation completes, your digital prescription and printable sheet appear here."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {completedWithRecords.slice(0, 3).map((appt) => (
                      <div
                        key={appt.id}
                        className="p-3 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED] flex items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#292333] truncate">
                            {appt.prescription?.diagnosis || appt.consultation_type_name}
                          </div>
                          <div className="text-[11px] text-[#71677D] truncate mt-0.5">
                            {appt.doctor_name} · {appt.appointment_date}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openPrescriptionPrint(appt)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-[#CDB7E8] text-[11px] font-semibold text-[#58377C] hover:bg-[#EDE4F7] shrink-0"
                        >
                          <Printer className="h-3 w-3" />
                          <span>View</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </DashboardCard>
            </div>

            {/* Right Column (3/12): Quick Actions */}
            <div className="lg:col-span-3 min-w-0 space-y-5">
              <DashboardQuickActions
                title="Quick Actions"
                subtitle="Common patient shortcuts"
                actions={[
                  {
                    label: 'Book Appointment',
                    description: 'Select specialist & generate token',
                    icon: <CalendarPlus className="h-4 w-4" />,
                    to: '/book',
                    accent: 'primary',
                  },
                  {
                    label: 'Get Prescription',
                    description: 'View & print digital Rx sheets',
                    icon: <FileText className="h-4 w-4" />,
                    onClick: () => setTab('prescriptions'),
                  },
                  {
                    label: 'View Clinical Reports',
                    description: 'Session notes & diagnostic summaries',
                    icon: <Upload className="h-4 w-4" />,
                    onClick: () => setTab('reports'),
                  },
                  {
                    label: 'View Medical History',
                    description: 'Skin profile, allergies & past visits',
                    icon: <History className="h-4 w-4" />,
                    onClick: () => setTab('history'),
                  },
                  {
                    label: 'Make a Payment',
                    description: 'Check invoices & print receipts',
                    icon: <CreditCard className="h-4 w-4" />,
                    onClick: () => setTab('payments'),
                  },
                ]}
              />

              {/* Skin Profile Summary Card */}
              {patient && (
                <DashboardCard
                  title="Dermatology Profile"
                  subtitle="Synced with your clinic record"
                  icon={<ShieldCheck className="h-4 w-4" />}
                  actions={
                    <Link
                      to="/profile"
                      className="text-xs font-semibold text-[#7952A3] hover:underline"
                    >
                      Edit
                    </Link>
                  }
                >
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2 py-1 border-b border-[#F2ECF8]">
                      <span className="text-[#71677D]">Skin Type</span>
                      <span className="font-semibold text-[#292333]">
                        {patient.skin_type || 'Not recorded'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1 border-b border-[#F2ECF8]">
                      <span className="text-[#71677D]">Known Allergies</span>
                      <span className="font-semibold text-[#292333] text-right">
                        {patient.allergies || 'None reported'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1">
                      <span className="text-[#71677D]">Emergency Contact</span>
                      <span className="font-mono text-[#51475E]">
                        {patient.emergency_contact || 'Not set'}
                      </span>
                    </div>
                  </div>
                </DashboardCard>
              )}
            </div>
          </div>
        </>
      )}

      {/* APPOINTMENTS & TOKENS FULL TABLE VIEW */}
      {(activeTab === 'appointments' || activeTab === 'tokens') && (
        <DashboardCard
          title={activeTab === 'tokens' ? 'My Queue Tokens & Live Estimates' : 'All Appointments'}
          subtitle="Complete chronological token sequence across online and reception bookings"
          icon={<Ticket className="h-4 w-4" />}
          actions={
            <button
              type="button"
              onClick={() => navigate('/book')}
              className="dashboard-btn-primary text-xs px-3.5 py-2 min-h-[36px]"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              <span>New Token</span>
            </button>
          }
        >
          <DashboardDataTable
            headers={['Token', 'Date & Booked At', 'Specialist', 'Treatment', 'Source', 'Status', 'Actions']}
            isEmpty={appointments.length === 0}
            emptyTitle="No appointments found"
            emptyDescription="Book an appointment online to receive an automatic sequential token."
          >
            {appointments.map((appt) => {
              const canModify = ['CONFIRMED', 'BOOKED', 'ARRIVED', 'WAITING'].includes(appt.status);
              return (
                <tr key={appt.id}>
                  <td className="py-3.5 px-4 font-mono font-bold text-[#58377C] tabular-nums">
                    {appt.token_number}
                  </td>
                  <td className="py-3.5 px-4 tabular-nums">
                    <div className="font-semibold text-[#292333]">{appt.appointment_date}</div>
                    <div className="text-[11px] font-mono text-[#71677D]">
                      {appt.booked_at ? `Booked ${formatClinicTime12h(appt.booked_at)}` : '—'}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-[#292333]">{appt.doctor_name}</div>
                    <div className="text-[11px] text-[#71677D]">{appt.doctor_specialization}</div>
                  </td>
                  <td className="py-3.5 px-4 text-[#51475E]">{appt.consultation_type_name}</td>
                  <td className="py-3.5 px-4">
                    <SourceBadge source={appt.booking_source} />
                  </td>
                  <td className="py-3.5 px-4">
                    <DashboardStatusBadge status={appt.status} />
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                    {canModify && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setRescheduleTarget(appt);
                            setNewDate(appt.appointment_date);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-[#CDB7E8] text-[#58377C] rounded-xl hover:bg-[#EDE4F7]"
                        >
                          <CalendarClock className="h-3 w-3" />
                          Reschedule
                        </button>
                        <button
                          type="button"
                          disabled={cancelMutation.isPending}
                          onClick={() => cancelMutation.mutate(appt.id)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-[#B53447] bg-[#FCE8EC] border border-[#F0B4BE] rounded-xl hover:bg-[#FAD7DE]"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                    {appt.status === 'COMPLETED' && (appt.prescription || appt.clinical_notes) && (
                      <button
                        type="button"
                        onClick={() => openPrescriptionPrint(appt)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#EDE4F7] text-[#493461] rounded-xl hover:bg-[#DFD0F2]"
                      >
                        <Printer className="h-3 w-3" />
                        Rx
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </DashboardDataTable>
        </DashboardCard>
      )}

      {/* PRESCRIPTIONS VIEW */}
      {activeTab === 'prescriptions' && (
        <DashboardCard
          title="My Digital Prescriptions"
          subtitle="Structured dermatology prescriptions issued by your specialist"
          icon={<FileText className="h-4 w-4" />}
        >
          {completedWithRecords.length === 0 ? (
            <DashboardEmptyState
              title="No prescriptions available yet"
              description="Prescriptions authored by your dermatologist after consultation appear here for viewing and printing."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {completedWithRecords.map((appt) => (
                <div
                  key={appt.id}
                  className="p-4 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED] flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-[#EDE4F7] text-[#58377C]">
                        {appt.token_number} · {appt.appointment_date}
                      </span>
                      <span className="text-[11px] text-[#279D83] font-semibold">Verified Rx</span>
                    </div>
                    <h3 className="text-sm font-bold text-[#292333]">
                      {appt.prescription?.diagnosis || appt.consultation_type_name}
                    </h3>
                    <p className="text-xs text-[#71677D]">
                      {appt.doctor_name} ({appt.doctor_specialization})
                    </p>
                    {appt.prescription?.medications && appt.prescription.medications.length > 0 && (
                      <ul className="text-xs text-[#51475E] space-y-1 pt-2 border-t border-[#E5DDED]">
                        {appt.prescription.medications
                          .filter((m) => m.medicineName?.trim())
                          .map((m, idx) => (
                            <li key={idx}>
                              <strong className="text-[#292333]">{m.medicineName}</strong>
                              {m.dosage ? ` · ${m.dosage}` : ''}
                              {m.frequency ? ` (${m.frequency})` : ''}
                              {m.duration ? ` · ${m.duration}` : ''}
                            </li>
                          ))}
                      </ul>
                    )}
                    {appt.prescription?.careInstructions && (
                      <p className="text-[11px] text-[#71677D] italic pt-1">
                        {appt.prescription.careInstructions}
                      </p>
                    )}
                  </div>

                  <div className="flex justify-end pt-2 border-t border-[#E5DDED]">
                    <button
                      type="button"
                      onClick={() => openPrescriptionPrint(appt)}
                      className="dashboard-btn-primary text-xs px-3.5 py-2 min-h-[36px]"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Preview &amp; Print Rx</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </DashboardCard>
      )}

      {/* REPORTS VIEW */}
      {activeTab === 'reports' && (
        <DashboardCard
          title="Clinical Summaries & Visit Reports"
          subtitle="Consultation durations, skin exam observations, and follow-up schedules"
          icon={<Activity className="h-4 w-4" />}
        >
          <DashboardDataTable
            headers={['Date', 'Token', 'Specialist', 'Treatment', 'Duration', 'Clinical Notes']}
            isEmpty={completedCount === 0}
            emptyTitle="No completed visit reports yet"
            emptyDescription="Completed dermatology sessions and skin exam notes will populate here. External PDF lab upload is managed directly at reception."
          >
            {appointments
              .filter((a) => a.status === 'COMPLETED')
              .map((appt) => (
                <tr key={appt.id}>
                  <td className="py-3 px-4 font-mono text-[#292333]">{appt.appointment_date}</td>
                  <td className="py-3 px-4 font-mono font-semibold text-[#58377C]">
                    {appt.token_number}
                  </td>
                  <td className="py-3 px-4 font-medium text-[#292333]">{appt.doctor_name}</td>
                  <td className="py-3 px-4 text-[#51475E]">{appt.consultation_type_name}</td>
                  <td className="py-3 px-4 font-mono text-[#51475E]">
                    {appt.actual_duration_minutes
                      ? `${Number(appt.actual_duration_minutes).toFixed(0)} min`
                      : `${appt.estimated_duration_minutes}m est`}
                  </td>
                  <td className="py-3 px-4 text-[#51475E] max-w-xs truncate">
                    {appt.prescription?.vitalsOrSkinExam ||
                      appt.clinical_notes ||
                      'Consultation completed cleanly'}
                  </td>
                </tr>
              ))}
          </DashboardDataTable>
        </DashboardCard>
      )}

      {/* MEDICAL HISTORY VIEW */}
      {activeTab === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4">
            <DashboardCard
              title="Dermatology Baseline"
              subtitle="Patient record summary"
              icon={<ShieldCheck className="h-4 w-4" />}
              actions={
                <Link to="/profile" className="text-xs font-semibold text-[#7952A3] hover:underline">
                  Update Profile
                </Link>
              }
            >
              {patient ? (
                <dl className="space-y-3 text-xs">
                  <div>
                    <dt className="text-[#71677D]">Full Name</dt>
                    <dd className="font-semibold text-[#292333] mt-0.5">{patient.full_name}</dd>
                  </div>
                  <div>
                    <dt className="text-[#71677D]">Skin Type</dt>
                    <dd className="font-semibold text-[#292333] mt-0.5">
                      {patient.skin_type || 'Not specified'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#71677D]">Allergies</dt>
                    <dd className="font-semibold text-[#B53447] mt-0.5">
                      {patient.allergies || 'No known allergies recorded'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#71677D]">Clinical Background</dt>
                    <dd className="text-[#51475E] mt-0.5 leading-relaxed">
                      {patient.medical_notes || 'No chronic clinical notes recorded.'}
                    </dd>
                  </div>
                </dl>
              ) : (
                <LoadingState label="Loading patient record..." />
              )}
            </DashboardCard>
          </div>

          <div className="lg:col-span-8">
            <DashboardCard
              title="Chronological Visit History"
              subtitle="Complete visit timeline & doctor remarks"
              icon={<History className="h-4 w-4" />}
            >
              <DashboardDataTable
                headers={['Date', 'Token', 'Specialist', 'Treatment', 'Status', 'Follow-up']}
                isEmpty={appointments.length === 0}
                emptyTitle="No historical visits"
              >
                {appointments.map((appt) => (
                  <tr key={appt.id}>
                    <td className="py-3 px-4 font-mono text-[#292333]">{appt.appointment_date}</td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#58377C]">
                      {appt.token_number}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#292333]">{appt.doctor_name}</td>
                    <td className="py-3 px-4 text-[#51475E]">{appt.consultation_type_name}</td>
                    <td className="py-3 px-4">
                      <DashboardStatusBadge status={appt.status} />
                    </td>
                    <td className="py-3 px-4 text-[#51475E]">
                      {appt.prescription?.followUpAfter || '—'}
                    </td>
                  </tr>
                ))}
              </DashboardDataTable>
            </DashboardCard>
          </div>
        </div>
      )}

      {/* PAYMENTS & RECEIPTS VIEW */}
      {activeTab === 'payments' && (
        <DashboardCard
          title="Consultation Payments & Official Receipts"
          subtitle="Verified payment transactions recorded for your visits (online payments are settled at clinic front desk)"
          icon={<CreditCard className="h-4 w-4" />}
        >
          {paymentsQuery.isLoading ? (
            <LoadingState label="Loading payment transactions..." />
          ) : (
            <DashboardDataTable
              headers={['Date', 'Token', 'Doctor / Treatment', 'Method', 'Amount Paid', 'Status', 'Receipt']}
              isEmpty={payments.length === 0}
              emptyTitle="No recorded payment transactions"
              emptyDescription="Consultation fees paid at reception appear here automatically with printable receipts."
            >
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-4 font-mono text-[#292333]">{p.appointment_date}</td>
                  <td className="py-3 px-4 font-mono font-semibold text-[#58377C]">
                    {p.token_number || '—'}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#292333]">{p.doctor_name}</div>
                    <div className="text-[11px] text-[#71677D]">{p.consultation_type_name}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-[#51475E]">{p.payment_method}</td>
                  <td className="py-3 px-4 font-mono font-bold text-[#292333] tabular-nums">
                    ₹{Number(p.amount_paid).toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-4">
                    <DashboardStatusBadge status={p.payment_status} />
                  </td>
                  <td className="py-3 px-4">
                    {p.receipt_id || p.id ? (
                      <button
                        type="button"
                        onClick={() => setReceiptId(p.receipt_id || p.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#EDE4F7] text-[#493461] text-[11px] font-semibold hover:bg-[#DFD0F2]"
                      >
                        <Printer className="h-3 w-3" />
                        <span>{p.receipt_number || 'Receipt'}</span>
                      </button>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </DashboardDataTable>
          )}
        </DashboardCard>
      )}

      {/* Reschedule Modal */}
      <DashboardModal
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title={
          rescheduleTarget
            ? `Reschedule ${rescheduleTarget.token_number} (${rescheduleTarget.doctor_name})`
            : 'Reschedule Appointment'
        }
        subtitle="Select a new clinic date; a fresh sequential token is issued automatically."
        maxWidth="max-w-lg"
      >
        {rescheduleTarget && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#51475E] mb-1.5">
                Select New Clinic Date
              </label>
              <input
                type="date"
                min={today}
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="dashboard-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#51475E] mb-1.5">
                Live Queue Forecast
              </label>
              {rescheduleAvailabilityQuery.isLoading ? (
                <LoadingState label="Checking queue forecast..." />
              ) : !rescheduleAvailabilityQuery.data?.isWorkingDay ||
                !rescheduleAvailabilityQuery.data.isBookable ? (
                <div className="p-3 rounded-xl bg-[#FCE8EC] border border-[#F0B4BE] text-xs text-[#99293B]">
                  {rescheduleAvailabilityQuery.data?.reason || 'Doctor unavailable on this date.'}
                </div>
              ) : (
                <div className="bg-[#FAF7FE] border border-[#E5DDED] rounded-2xl p-3.5 text-xs space-y-1.5">
                  <div>
                    Next Token Preview:{' '}
                    <strong className="font-mono text-[#58377C]">
                      {rescheduleAvailabilityQuery.data.nextTokenNumberPreview}
                    </strong>
                  </div>
                  <div>
                    Est. Window:{' '}
                    <strong className="font-mono text-[#292333]">
                      {rescheduleAvailabilityQuery.data.estimatedWindowLabel || 'Calculating'}
                    </strong>{' '}
                    ({rescheduleAvailabilityQuery.data.estimatedWaitMinMinutes}–
                    {rescheduleAvailabilityQuery.data.estimatedWaitMaxMinutes} min wait)
                  </div>
                  <div className="text-[#71677D]">
                    Remaining Capacity:{' '}
                    {rescheduleAvailabilityQuery.data.remainingCapacity}/
                    {rescheduleAvailabilityQuery.data.maxDailyCapacity}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#EFE9F6]">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="dashboard-btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  !rescheduleAvailabilityQuery.data?.isBookable || rescheduleMutation.isPending
                }
                onClick={() => rescheduleMutation.mutate()}
                className="dashboard-btn-primary text-xs"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>
                  {rescheduleMutation.isPending ? 'Rescheduling...' : 'Confirm Reschedule'}
                </span>
              </button>
            </div>
          </div>
        )}
      </DashboardModal>

      <PrescriptionPrintModal
        open={Boolean(printRxPayload)}
        onClose={() => setPrintRxPayload(null)}
        data={printRxPayload}
      />

      <ReceiptModal receiptOrTxId={receiptId} onClose={() => setReceiptId(null)} />
    </div>
  );
}
