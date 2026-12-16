import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileText,
  History,
  LogIn,
  LogOut as LogOutIcon,
  PauseCircle,
  Play,
  Plus,
  Printer,
  Settings,
  Stethoscope,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  PrescriptionPrintModal,
  type MedicationRow,
  type PrescriptionData,
  type PrintablePrescriptionPayload,
} from '../components/consultations/PrescriptionPrintModal';
import { DashboardCard } from '../components/dashboard/DashboardCard';
import { DashboardDataTable } from '../components/dashboard/DashboardDataTable';
import { DashboardEmptyState } from '../components/dashboard/DashboardEmptyState';
import { DashboardModal } from '../components/dashboard/DashboardModal';
import { DashboardSkeleton } from '../components/dashboard/DashboardSkeleton';
import { DashboardStatCard } from '../components/dashboard/DashboardStatCard';
import {
  DashboardAvailabilityBadge,
  DashboardStatusBadge,
} from '../components/dashboard/DashboardStatusBadge';
import { DashboardWelcomeBanner } from '../components/dashboard/DashboardWelcomeBanner';
import { EmergencyBadge, SourceBadge } from '../components/ui/Badge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ErrorState, LoadingState } from '../components/ui/Feedback';
import { useAuth } from '../contexts/AuthContext';
import { api, getApiErrorMessage } from '../lib/api';
import { formatClinicTime12h, getTodayDateStr } from '../lib/date';
import { connectClinicSocket } from '../lib/socket';
import type {
  Clinic,
  Doctor,
  DoctorAvailabilityStatus,
  DoctorQueueState,
  Patient,
} from '../types';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const EMPTY_MED_ROW = (): MedicationRow => ({
  medicineName: '',
  dosage: '',
  frequency: '',
  duration: '',
  instructions: '',
});

const EMPTY_PRESCRIPTION = (): PrescriptionData => ({
  diagnosis: '',
  complaints: '',
  vitalsOrSkinExam: '',
  medications: [EMPTY_MED_ROW()],
  careInstructions: '',
  followUpAfter: '',
});

const DERM_TEMPLATES: Array<{ label: string; data: PrescriptionData }> = [
  {
    label: 'Acne Regimen',
    data: {
      diagnosis: 'Acne Vulgaris (Mild-Moderate)',
      complaints: 'Papulopustular breakouts on cheeks and forehead',
      vitalsOrSkinExam: 'Comedones + inflammatory papules present',
      medications: [
        {
          medicineName: 'Salicylic Acid 2% Cleanser',
          dosage: 'Face wash',
          frequency: '1-0-1',
          duration: '4 Weeks',
          instructions: 'Gentle wash morning and evening',
        },
        {
          medicineName: 'Adapalene 0.1% + Benzoyl Peroxide Gel',
          dosage: 'Pea-sized',
          frequency: '0-0-1',
          duration: '4 Weeks',
          instructions: 'Apply thinly at bedtime; use SPF 50 daily',
        },
      ],
      careInstructions: 'Non-comedogenic moisturizer + Broad spectrum SPF 50 PA+++ every morning.',
      followUpAfter: 'After 4 weeks',
    },
  },
  {
    label: 'Eczema / Dermatitis',
    data: {
      diagnosis: 'Atopic / Contact Dermatitis',
      complaints: 'Pruritic dry erythematous patches',
      vitalsOrSkinExam: 'Mild xerosis and localized erythema',
      medications: [
        {
          medicineName: 'Mometasone Furoate 0.1% Cream',
          dosage: 'Thin layer',
          frequency: '0-0-1',
          duration: '10 Days',
          instructions: 'Apply only over affected patches at night',
        },
        {
          medicineName: 'Ceramide Barrier Repair Cream',
          dosage: 'Liberal',
          frequency: '1-0-1',
          duration: '30 Days',
          instructions: 'Apply within 3 mins of bath',
        },
      ],
      careInstructions: 'Avoid harsh soaps and hot water; use soap-free syndet bar.',
      followUpAfter: 'After 2 weeks',
    },
  },
  {
    label: 'Hair Fall / Trichology',
    data: {
      diagnosis: 'Telogen Effluvium / Pattern Thinning',
      complaints: 'Increased daily hair shedding',
      vitalsOrSkinExam: 'Scalp healthy, diffuse mild thinning',
      medications: [
        {
          medicineName: 'Redensyl + Procapil Scalp Serum',
          dosage: '1 ml',
          frequency: '0-0-1',
          duration: '8 Weeks',
          instructions: 'Apply gently on dry scalp before sleep',
        },
        {
          medicineName: 'Biotin + Zinc + Amino Acid Tab',
          dosage: '1 Tab',
          frequency: '1-0-0',
          duration: '30 Days',
          instructions: 'After breakfast',
        },
      ],
      careInstructions: 'Balanced protein intake; avoid tight hairstyles and heat styling.',
      followUpAfter: 'After 6 weeks',
    },
  },
];

function summarizePrescriptionText(rx: PrescriptionData): string {
  const parts: string[] = [];
  if (rx.diagnosis.trim()) parts.push(`Dx: ${rx.diagnosis.trim()}`);
  const meds = rx.medications
    .filter((m) => m.medicineName.trim())
    .map((m) => `${m.medicineName}${m.frequency ? ` (${m.frequency})` : ''}`);
  if (meds.length > 0) parts.push(`Rx: ${meds.join(', ')}`);
  if (rx.followUpAfter.trim()) parts.push(`F/U: ${rx.followUpAfter.trim()}`);
  return parts.join(' · ');
}

function ElapsedTimer({
  startedAt,
  variant = 'light',
}: {
  startedAt: string | null;
  variant?: 'light' | 'plum';
}) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!startedAt) return;
    const update = () => {
      const diff = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
      setSeconds(diff);
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const formatted =
    hrs > 0
      ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <span
      className={`font-mono font-bold tabular-nums tracking-tight ${
        variant === 'light'
          ? 'text-2xl sm:text-3xl text-white'
          : 'text-sm text-[#493461]'
      }`}
    >
      {formatted}
    </span>
  );
}

interface HistorySessionRow {
  id: string;
  appointment_id: string;
  patient_id?: string;
  appointment_date: string;
  token_number: string;
  clinic_name?: string;
  clinic_address?: string;
  clinic_city?: string;
  clinic_phone?: string;
  patient_name: string;
  patient_code?: string | null;
  patient_phone?: string;
  patient_gender?: string | null;
  doctor_name?: string;
  doctor_qualification?: string;
  doctor_specialization?: string;
  doctor_reg_no?: string | null;
  consultation_type_name: string;
  actual_duration_minutes: string;
  clinical_notes: string | null;
  prescription: PrescriptionData | null;
}

export function DoctorConsolePage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [today] = useState(getTodayDateStr);

  const activeTab = searchParams.get('tab') || 'overview';
  const [doctorId, setDoctorId] = useState(user?.doctorId || '');
  const [rxForm, setRxForm] = useState<PrescriptionData>(EMPTY_PRESCRIPTION);
  const [rxDrawerOpen, setRxDrawerOpen] = useState(true);
  const [printPayload, setPrintPayload] = useState<PrintablePrescriptionPayload | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmEndDuty, setConfirmEndDuty] = useState(false);
  const [historyPatientId, setHistoryPatientId] = useState<string | null>(null);
  const [recordSearch, setRecordSearch] = useState('');
  const [dutyStartedAt, setDutyStartedAt] = useState<string | null>(null);

  const clinicsQuery = useQuery({
    queryKey: ['clinics'],
    queryFn: async () => (await api.get<{ data: Clinic[] }>('/settings/clinics')).data.data,
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors'],
    queryFn: async () => (await api.get<{ data: Doctor[] }>('/doctors')).data.data,
  });

  useEffect(() => {
    if (user?.doctorId) {
      setDoctorId(user.doctorId);
    } else if (!doctorId && doctorsQuery.data && doctorsQuery.data.length > 0) {
      setDoctorId(doctorsQuery.data[0].id);
    }
  }, [user?.doctorId, doctorId, doctorsQuery.data]);

  const activeDoctor = (doctorsQuery.data || []).find((d) => d.id === doctorId) || null;
  const clinic = clinicsQuery.data?.[0];

  const queueQuery = useQuery({
    queryKey: ['doctor-console-queue', doctorId, today],
    enabled: Boolean(doctorId),
    queryFn: async () =>
      (
        await api.get<{ data: DoctorQueueState }>(`/queue/${doctorId}`, {
          params: { date: today },
        })
      ).data.data,
    refetchInterval: 20000,
  });

  const historyQuery = useQuery({
    queryKey: ['consultation-history', doctorId],
    enabled: Boolean(doctorId),
    queryFn: async () =>
      (
        await api.get<{ data: HistorySessionRow[] }>('/consultations/history', {
          params: { doctorId, limit: 30 },
        })
      ).data.data,
  });

  const selectedPatientRecordQuery = useQuery({
    queryKey: ['doctor-patient-record', historyPatientId],
    enabled: Boolean(historyPatientId),
    queryFn: async () =>
      (await api.get<{ data: Patient }>(`/patients/${historyPatientId}`)).data.data,
  });

  useEffect(() => {
    if (!doctorId) return;
    const socket = connectClinicSocket();
    if (!socket) return;

    socket.emit('subscribe:doctor', { doctorId });
    const onQueueUpdate = (payload: { doctorId: string }) => {
      if (payload.doctorId === doctorId) {
        queryClient.invalidateQueries({ queryKey: ['doctor-console-queue', doctorId, today] });
      }
    };
    socket.on('queue:updated', onQueueUpdate);
    return () => {
      socket.off('queue:updated', onQueueUpdate);
    };
  }, [doctorId, today, queryClient]);

  const dutyStatus =
    queueQuery.data?.doctorAvailabilityStatus || activeDoctor?.availability_status || 'AVAILABLE';

  // Persist duty check-in start timestamp per doctor/day cleanly without resetting on refresh
  useEffect(() => {
    if (!doctorId) return;
    const key = `dermcare_duty_${doctorId}_${today}`;
    if (dutyStatus === 'OFFLINE') {
      sessionStorage.removeItem(key);
      setDutyStartedAt(null);
      return;
    }
    const existing = sessionStorage.getItem(key);
    if (existing) {
      setDutyStartedAt(existing);
    } else if (dutyStatus === 'AVAILABLE') {
      const nowIso = new Date().toISOString();
      sessionStorage.setItem(key, nowIso);
      setDutyStartedAt(nowIso);
    }
  }, [doctorId, today, dutyStatus]);

  const startMutation = useMutation({
    mutationFn: async (appointmentId: string) => {
      await api.post(`/consultations/${appointmentId}/start`);
    },
    onSuccess: () => {
      setErrorMsg(null);
      setRxForm(EMPTY_PRESCRIPTION());
      setRxDrawerOpen(true);
      queryClient.invalidateQueries({ queryKey: ['doctor-console-queue'] });
    },
    onError: (err) => setErrorMsg(getApiErrorMessage(err)),
  });

  const savePrescriptionMutation = useMutation({
    mutationFn: async (appointmentId: string) => {
      const summary = summarizePrescriptionText(rxForm);
      await api.patch(`/consultations/${appointmentId}/prescription`, {
        prescription: rxForm,
        clinicalNotes: summary || undefined,
      });
    },
    onError: (err) => setErrorMsg(getApiErrorMessage(err)),
  });

  const completeMutation = useMutation({
    mutationFn: async (appointmentId: string) => {
      const summary = summarizePrescriptionText(rxForm);
      await api.post(`/consultations/${appointmentId}/complete`, {
        clinicalNotes: summary || undefined,
        prescription: rxForm,
      });
    },
    onSuccess: () => {
      setErrorMsg(null);
      setRxForm(EMPTY_PRESCRIPTION());
      setStatusFeedback('Consultation completed and digital prescription saved.');
      queryClient.invalidateQueries({ queryKey: ['doctor-console-queue'] });
      queryClient.invalidateQueries({ queryKey: ['consultation-history'] });
    },
    onError: (err) => setErrorMsg(getApiErrorMessage(err)),
  });

  const noShowMutation = useMutation({
    mutationFn: async (appointmentId: string) => {
      await api.post(`/queue/${doctorId}/no-show`, {
        appointmentId,
        reason: 'Patient absent when called by doctor',
      });
    },
    onSuccess: () => {
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ['doctor-console-queue'] });
    },
    onError: (err) => setErrorMsg(getApiErrorMessage(err)),
  });

  const statusMutation = useMutation({
    mutationFn: async ({
      availabilityStatus,
      label,
    }: {
      availabilityStatus: DoctorAvailabilityStatus;
      label: string;
    }) => {
      await api.patch(`/doctors/${doctorId}/availability-status`, {
        availabilityStatus,
        reason:
          availabilityStatus === 'AVAILABLE'
            ? 'Doctor active on consultation duty'
            : availabilityStatus === 'OFFLINE'
              ? 'Doctor ended shift'
              : 'Doctor paused consultations for break',
        date: today,
      });
      return { availabilityStatus, label };
    },
    onSuccess: ({ availabilityStatus, label }) => {
      setErrorMsg(null);
      setConfirmEndDuty(false);
      setStatusFeedback(`Duty status updated: ${label}`);
      if (availabilityStatus === 'AVAILABLE' && doctorId) {
        const key = `dermcare_duty_${doctorId}_${today}`;
        if (!sessionStorage.getItem(key)) {
          const nowIso = new Date().toISOString();
          sessionStorage.setItem(key, nowIso);
          setDutyStartedAt(nowIso);
        }
      }
      queryClient.invalidateQueries({ queryKey: ['doctor-console-queue'] });
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
    },
    onError: (err) => setErrorMsg(getApiErrorMessage(err)),
  });

  const q = queueQuery.data;
  const current = q?.currentConsultation || null;
  const isCheckedIn = dutyStatus === 'AVAILABLE';
  const isPaused = dutyStatus === 'PAUSED' || dutyStatus === 'ON_BREAK';
  const isCheckedOut = dutyStatus === 'OFFLINE';

  const historyRows = useMemo(() => historyQuery.data || [], [historyQuery.data]);
  const avgActualDuration = useMemo(() => {
    if (historyRows.length === 0) {
      return `${activeDoctor?.default_consultation_duration_minutes || 15}m`;
    }
    const total = historyRows.reduce((sum, r) => sum + Number(r.actual_duration_minutes || 0), 0);
    return `${(total / historyRows.length).toFixed(1)}m`;
  }, [historyRows, activeDoctor]);

  const todayPatientTotal = q
    ? (q.stats.inConsultationCount || 0) +
      (q.stats.waitingCount || 0) +
      (q.stats.arrivedCount || 0) +
      (q.stats.calledCount || 0) +
      (q.stats.completedCount || 0) +
      (q.stats.preArrivalCount || 0)
    : 0;

  const waitingTotal = q
    ? (q.stats.waitingCount || 0) + (q.stats.arrivedCount || 0) + (q.stats.calledCount || 0)
    : 0;

  const pendingRxCount = useMemo(
    () =>
      historyRows.filter(
        (r) =>
          r.appointment_date === today &&
          !(r.prescription?.diagnosis?.trim() || r.prescription?.medications?.some((m) => m.medicineName?.trim()))
      ).length,
    [historyRows, today]
  );

  const followUpPatients = useMemo(
    () => historyRows.filter((r) => Boolean(r.prescription?.followUpAfter?.trim())).slice(0, 6),
    [historyRows]
  );

  const updateMedRow = (idx: number, field: keyof MedicationRow, val: string) => {
    setRxForm((prev) => ({
      ...prev,
      medications: prev.medications.map((row, i) => (i === idx ? { ...row, [field]: val } : row)),
    }));
  };

  const addMedRow = () => {
    setRxForm((prev) => ({
      ...prev,
      medications: [...prev.medications, EMPTY_MED_ROW()],
    }));
  };

  const removeMedRow = (idx: number) => {
    setRxForm((prev) => ({
      ...prev,
      medications:
        prev.medications.length > 1
          ? prev.medications.filter((_, i) => i !== idx)
          : [EMPTY_MED_ROW()],
    }));
  };

  const handleSaveAndPrintActive = async () => {
    if (!current || !q) return;
    setErrorMsg(null);
    try {
      await savePrescriptionMutation.mutateAsync(current.appointmentId);
      setStatusFeedback('Prescription saved to patient clinical record.');
      setPrintPayload({
        clinicName: clinic?.name || 'DermCare Clinical Institute',
        clinicAddress: clinic ? `${clinic.address}, ${clinic.city}` : undefined,
        clinicPhone: clinic?.phone,
        doctorName: q.doctorName,
        doctorQualification: activeDoctor?.qualification,
        doctorSpecialization: q.doctorSpecialization,
        doctorRegNo: activeDoctor?.medical_registration_number,
        patientName: current.patientName,
        patientPhone: current.patientPhone,
        appointmentDate: current.appointmentDate,
        tokenNumber: current.tokenNumber,
        consultationTypeName: current.consultationTypeName,
        prescription: rxForm,
        clinicalNotes: summarizePrescriptionText(rxForm) || null,
      });
    } catch {
      // handled cleanly by mutation onError
    }
  };

  const handlePrintFromHistory = (row: HistorySessionRow) => {
    const rx: PrescriptionData = row.prescription
      ? {
          diagnosis: row.prescription.diagnosis || '',
          complaints: row.prescription.complaints || '',
          vitalsOrSkinExam: row.prescription.vitalsOrSkinExam || '',
          medications: row.prescription.medications || [],
          careInstructions: row.prescription.careInstructions || '',
          followUpAfter: row.prescription.followUpAfter || '',
        }
      : {
          diagnosis: '',
          complaints: '',
          vitalsOrSkinExam: '',
          medications: [],
          careInstructions: row.clinical_notes || '',
          followUpAfter: '',
        };

    setPrintPayload({
      clinicName: row.clinic_name || clinic?.name || 'DermCare Clinical Institute',
      clinicAddress: row.clinic_address
        ? `${row.clinic_address}${row.clinic_city ? `, ${row.clinic_city}` : ''}`
        : clinic
          ? `${clinic.address}, ${clinic.city}`
          : undefined,
      clinicPhone: row.clinic_phone || clinic?.phone,
      doctorName: row.doctor_name || q?.doctorName || 'Consultant',
      doctorQualification: row.doctor_qualification || activeDoctor?.qualification,
      doctorSpecialization: row.doctor_specialization || q?.doctorSpecialization,
      doctorRegNo: row.doctor_reg_no || activeDoctor?.medical_registration_number,
      patientName: row.patient_name,
      patientCode: row.patient_code,
      patientPhone: row.patient_phone,
      patientGender: row.patient_gender,
      appointmentDate: row.appointment_date,
      tokenNumber: row.token_number,
      consultationTypeName: row.consultation_type_name,
      prescription: rx,
      clinicalNotes: row.clinical_notes,
    });
  };

  const setTab = (tab: string) => {
    if (tab === 'overview') setSearchParams({});
    else setSearchParams({ tab });
  };

  if (doctorsQuery.isLoading || (doctorId && queueQuery.isLoading)) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-5 dashboard-fade-up">
      {/* Admin Switcher when viewing Doctor Workspace */}
      {user?.role !== 'DOCTOR' && doctorsQuery.data && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E5DDED] rounded-2xl px-4 py-2.5">
          <div className="text-xs font-semibold text-[#51475E]">Inspecting Doctor Console:</div>
          <select
            value={doctorId}
            onChange={(e) => setDoctorId(e.target.value)}
            className="w-full sm:w-auto max-w-full px-3.5 py-2 text-xs font-semibold text-[#292333] bg-[#FAF7FE] border border-[#E5DDED] rounded-xl focus:outline-none focus:border-[#7952A3]"
          >
            {doctorsQuery.data.map((d) => (
              <option key={d.id} value={d.id}>
                {d.full_name} — {d.specialization}
              </option>
            ))}
          </select>
        </div>
      )}

      {errorMsg && <ErrorState message={errorMsg} />}
      {statusFeedback && (
        <div className="p-3.5 rounded-2xl text-xs font-medium text-[#1D7F69] bg-[#DDF3EA] border border-[#A7DFC9] flex items-center justify-between gap-2">
          <span>{statusFeedback}</span>
          <button
            type="button"
            onClick={() => setStatusFeedback(null)}
            className="text-[11px] font-bold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-navigation quick bar when not in default Overview */}
      {activeTab !== 'overview' && (
        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-[#E5DDED] rounded-2xl px-4 py-2.5">
          {[
            { id: 'overview', label: 'Dashboard' },
            { id: 'duty', label: 'Duty Management' },
            { id: 'queue', label: 'Patient Queue' },
            { id: 'consultations', label: 'Consultations' },
            { id: 'records', label: 'Patient Records' },
            { id: 'prescriptions', label: 'Prescriptions' },
            { id: 'schedule', label: 'Schedule' },
            { id: 'profile', label: 'Profile Settings' },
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
      )}

      {!doctorId ? (
        <DashboardEmptyState
          title="No specialist profile linked"
          description="Select a doctor above or ask Clinic Administration to link a specialist account."
        />
      ) : queueQuery.isError ? (
        <ErrorState message={getApiErrorMessage(queueQuery.error)} />
      ) : q ? (
        <>
          {/* Doctor Photographic Welcome Banner */}
          {activeTab === 'overview' && (
            <DashboardWelcomeBanner
              variant="doctor"
              eyebrow="Specialist Clinical Console"
              title="Exceptional Care Starts with You"
              description={`${q.doctorName} · ${q.doctorSpecialization}${
                activeDoctor?.qualification ? ` · ${activeDoctor.qualification}` : ''
              }`}
              highlights={[
                `IST Sync ${q.clinicTimeLabel || 'Live'}`,
                `${q.queue.length} Checked-In Waiting`,
                `${q.stats.completedCount} Completed Today`,
              ]}
              rightBadge={
                <div className="rounded-2xl bg-white/14 border border-white/25 backdrop-blur-xs px-4 py-3 text-right space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#EDE4F7]">
                    Duty Status
                  </div>
                  <DashboardAvailabilityBadge status={dutyStatus} />
                </div>
              }
            />
          )}

          {/* Top 4 KPI Summary Cards */}
          {(activeTab === 'overview' || activeTab === 'duty') && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
              <DashboardStatCard
                label="Today's Patients"
                value={todayPatientTotal}
                subtext={`${q.stats.preArrivalCount} pre-arrival tokens`}
                icon={<Users className="h-4 w-4" />}
                tone="lavender"
              />
              <DashboardStatCard
                label="Patients Waiting"
                value={waitingTotal}
                subtext="Checked in & ready for consultation"
                icon={<Clock className="h-4 w-4" />}
                tone="amber"
              />
              <DashboardStatCard
                label="Completed Consultations"
                value={q.stats.completedCount}
                subtext={`${pendingRxCount} pending detailed Rx`}
                icon={<CheckCircle2 className="h-4 w-4" />}
                tone="mint"
              />
              <DashboardStatCard
                label="Avg Consultation Time"
                value={avgActualDuration}
                subtext={`Default estimate: ${activeDoctor?.default_consultation_duration_minutes || 15}m`}
                icon={<Stethoscope className="h-4 w-4" />}
                tone="plum"
              />
            </div>
          )}

          {/* Primary Duty Control Panel */}
          {(activeTab === 'overview' || activeTab === 'duty') && (
            <DashboardCard
              title="Primary Duty Control Panel"
              subtitle="Control room readiness, break transitions, and shift check-out"
              icon={<UserCheck className="h-4 w-4" />}
              actions={<DashboardAvailabilityBadge status={dutyStatus} />}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="px-4 py-2.5 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED]">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#71677D]">
                      Shift Elapsed
                    </div>
                    <div className="mt-0.5">
                      {dutyStartedAt && !isCheckedOut ? (
                        <ElapsedTimer startedAt={dutyStartedAt} variant="plum" />
                      ) : (
                        <span className="font-mono text-sm font-bold text-[#71677D]">00:00</span>
                      )}
                    </div>
                  </div>
                  <div className="text-xs text-[#51475E] max-w-md">
                    {isCheckedIn
                      ? 'Your consultation room is active and accepting checked-in tokens.'
                      : isPaused
                        ? 'Queue estimates automatically adjust around your temporary break.'
                        : 'Room is currently offline. Start Duty to call patients from the queue.'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isCheckedIn || statusMutation.isPending}
                    onClick={() =>
                      statusMutation.mutate({
                        availabilityStatus: 'AVAILABLE',
                        label: 'Available (On Duty)',
                      })
                    }
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all ${
                      isCheckedIn
                        ? 'bg-[#DDF3EA] text-[#1D7F69] border border-[#A7DFC9]'
                        : 'dashboard-btn-primary'
                    }`}
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>{isPaused ? 'Resume Duty' : isCheckedIn ? 'On Duty' : 'Start Duty'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isPaused || isCheckedOut || statusMutation.isPending}
                    onClick={() =>
                      statusMutation.mutate({
                        availabilityStatus: 'PAUSED',
                        label: 'Paused / On Break',
                      })
                    }
                    className="dashboard-btn-secondary text-xs disabled:opacity-45"
                  >
                    <PauseCircle className="h-3.5 w-3.5 text-[#D99A42]" />
                    <span>Pause Duty</span>
                  </button>

                  <button
                    type="button"
                    disabled={isCheckedOut || Boolean(current) || statusMutation.isPending}
                    title={
                      current
                        ? 'Complete active consultation before ending duty'
                        : 'End shift for the day'
                    }
                    onClick={() => setConfirmEndDuty(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold bg-[#FCE8EC] text-[#B53447] border border-[#F0B4BE] hover:bg-[#FAD7DE] disabled:opacity-45"
                  >
                    <LogOutIcon className="h-3.5 w-3.5" />
                    <span>End Duty</span>
                  </button>
                </div>
              </div>
            </DashboardCard>
          )}

          {/* MAIN WORKSPACE GRID */}
          {(activeTab === 'overview' || activeTab === 'queue' || activeTab === 'consultations') && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left 8 Columns: Highest Priority Active Consultation + Live Queue */}
              <div className="lg:col-span-8 space-y-5 min-w-0">
                {/* Active Consultation Card */}
                <DashboardCard
                  title="Active Consultation"
                  subtitle="Persisted backend session timing & structured dermatology prescribing"
                  icon={<Stethoscope className="h-4 w-4" />}
                  actions={
                    current ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setHistoryPatientId(current.patientId)}
                          className="dashboard-btn-secondary text-xs px-3 py-1.5 min-h-[34px]"
                        >
                          <History className="h-3.5 w-3.5 text-[#7952A3]" />
                          <span>Medical History</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRxDrawerOpen((v) => !v)}
                          className="dashboard-btn-secondary text-xs px-3 py-1.5 min-h-[34px]"
                        >
                          <FileText className="h-3.5 w-3.5 text-[#7952A3]" />
                          <span>{rxDrawerOpen ? 'Hide Rx Form' : 'Write Prescription'}</span>
                        </button>
                      </div>
                    ) : undefined
                  }
                >
                  {current ? (
                    <div className="space-y-5">
                      {/* Deep Plum Live Visit Hero Strip */}
                      <div className="rounded-2xl bg-gradient-to-r from-[#493461] via-[#58377C] to-[#7952A3] p-5 text-white flex flex-wrap items-center justify-between gap-4 shadow-[0_12px_28px_-10px_rgba(73,52,97,0.45)]">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-3 py-1 rounded-full bg-white/18 border border-white/25 font-mono text-xs font-bold">
                              {current.tokenNumber}
                            </span>
                            {current.isEmergency && <EmergencyBadge level={current.emergencyLevel} />}
                            <span className="text-[11px] font-medium text-[#EDE4F7]">
                              Started {current.consultationStartedAt ? formatClinicTime12h(current.consultationStartedAt) : 'Now'}
                            </span>
                          </div>
                          <h3 className="text-xl font-bold tracking-tight">{current.patientName}</h3>
                          <p className="text-xs text-[#EDE4F7]">
                            {current.consultationTypeName} · {current.patientPhone}
                          </p>
                        </div>

                        <div className="text-left sm:text-right">
                          <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#CDB7E8] mb-1">
                            Elapsed Consultation Time
                          </div>
                          <ElapsedTimer startedAt={current.consultationStartedAt} variant="light" />
                        </div>
                      </div>

                      {/* Structured Prescription Authoring Panel */}
                      {rxDrawerOpen && (
                        <div className="space-y-4 bg-[#FAF7FE] border border-[#E5DDED] rounded-2xl p-4 sm:p-5">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5DDED]">
                            <div>
                              <h4 className="text-sm font-bold text-[#292333]">
                                Dermatology Prescription Composer
                              </h4>
                              <p className="text-[11px] text-[#71677D]">
                                Author diagnosis, medication schedule &amp; follow-up plan
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {DERM_TEMPLATES.map((tpl) => (
                                <button
                                  key={tpl.label}
                                  type="button"
                                  onClick={() => setRxForm(tpl.data)}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-[#58377C] bg-white border border-[#CDB7E8] rounded-xl hover:bg-[#EDE4F7]"
                                >
                                  + {tpl.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-[#51475E] mb-1">
                                Diagnosis
                              </label>
                              <input
                                value={rxForm.diagnosis}
                                onChange={(e) =>
                                  setRxForm({ ...rxForm, diagnosis: e.target.value })
                                }
                                placeholder="e.g. Acne Vulgaris"
                                className="dashboard-input text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[#51475E] mb-1">
                                Chief Complaints
                              </label>
                              <input
                                value={rxForm.complaints}
                                onChange={(e) =>
                                  setRxForm({ ...rxForm, complaints: e.target.value })
                                }
                                placeholder="Patient symptoms..."
                                className="dashboard-input text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[#51475E] mb-1">
                                Skin / Scalp Examination
                              </label>
                              <input
                                value={rxForm.vitalsOrSkinExam}
                                onChange={(e) =>
                                  setRxForm({ ...rxForm, vitalsOrSkinExam: e.target.value })
                                }
                                placeholder="Lesion findings..."
                                className="dashboard-input text-xs"
                              />
                            </div>
                          </div>

                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#51475E]">
                                Medications (Rx)
                              </span>
                              <button
                                type="button"
                                onClick={addMedRow}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#58377C] bg-[#EDE4F7] rounded-xl hover:bg-[#DFD0F2]"
                              >
                                <Plus className="h-3 w-3" />
                                Add Medicine
                              </button>
                            </div>

                            <div className="space-y-2">
                              {rxForm.medications.map((row, idx) => (
                                <div
                                  key={idx}
                                  className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-white border border-[#E5DDED] rounded-xl p-2"
                                >
                                  <input
                                    value={row.medicineName}
                                    onChange={(e) =>
                                      updateMedRow(idx, 'medicineName', e.target.value)
                                    }
                                    placeholder="Medicine name"
                                    className="md:col-span-4 px-2.5 py-1.5 text-xs border border-[#E5DDED] rounded-lg"
                                  />
                                  <input
                                    value={row.dosage}
                                    onChange={(e) => updateMedRow(idx, 'dosage', e.target.value)}
                                    placeholder="Dosage"
                                    className="md:col-span-2 px-2.5 py-1.5 text-xs border border-[#E5DDED] rounded-lg"
                                  />
                                  <input
                                    value={row.frequency}
                                    onChange={(e) =>
                                      updateMedRow(idx, 'frequency', e.target.value)
                                    }
                                    placeholder="1-0-1"
                                    className="md:col-span-2 px-2.5 py-1.5 text-xs font-mono border border-[#E5DDED] rounded-lg"
                                  />
                                  <input
                                    value={row.duration}
                                    onChange={(e) => updateMedRow(idx, 'duration', e.target.value)}
                                    placeholder="Duration"
                                    className="md:col-span-1 px-2 py-1.5 text-xs border border-[#E5DDED] rounded-lg"
                                  />
                                  <input
                                    value={row.instructions}
                                    onChange={(e) =>
                                      updateMedRow(idx, 'instructions', e.target.value)
                                    }
                                    placeholder="Instructions"
                                    className="md:col-span-2 px-2.5 py-1.5 text-xs border border-[#E5DDED] rounded-lg"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => removeMedRow(idx)}
                                    className="md:col-span-1 h-8 flex items-center justify-center text-[#B53447] hover:bg-[#FCE8EC] rounded-lg"
                                    aria-label="Remove medicine"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-semibold text-[#51475E] mb-1">
                                Care Advice &amp; Lifestyle Instructions
                              </label>
                              <input
                                value={rxForm.careInstructions}
                                onChange={(e) =>
                                  setRxForm({ ...rxForm, careInstructions: e.target.value })
                                }
                                placeholder="Sunscreen routine, cleanser advice..."
                                className="dashboard-input text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[#51475E] mb-1">
                                Follow-up Recommendation
                              </label>
                              <input
                                value={rxForm.followUpAfter}
                                onChange={(e) =>
                                  setRxForm({ ...rxForm, followUpAfter: e.target.value })
                                }
                                placeholder="e.g. After 3 weeks"
                                className="dashboard-input text-xs"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E5DDED]">
                            <button
                              type="button"
                              disabled={savePrescriptionMutation.isPending}
                              onClick={handleSaveAndPrintActive}
                              className="dashboard-btn-secondary text-xs"
                            >
                              <Printer className="h-3.5 w-3.5 text-[#7952A3]" />
                              <span>
                                {savePrescriptionMutation.isPending
                                  ? 'Saving...'
                                  : 'Save & Print Prescription'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={completeMutation.isPending}
                              onClick={() => completeMutation.mutate(current.appointmentId)}
                              className="dashboard-btn-primary text-xs"
                            >
                              <CheckSquare className="h-4 w-4" />
                              <span>
                                {completeMutation.isPending
                                  ? 'Saving & Completing...'
                                  : 'Complete Consultation'}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <DashboardEmptyState
                      title={
                        isCheckedOut
                          ? 'Duty Ended — Room Offline'
                          : isPaused
                            ? 'Consultations Paused'
                            : 'Consultation Room Ready'
                      }
                      description={
                        q.queue.length > 0
                          ? `Next checked-in patient: ${q.queue[0].patientName} (${q.queue[0].tokenNumber})`
                          : 'Waiting for front-desk check-in of next patient.'
                      }
                      icon={<Stethoscope className="h-5 w-5" />}
                      action={
                        q.queue.length > 0 && !isCheckedOut ? (
                          <button
                            type="button"
                            disabled={startMutation.isPending || isPaused}
                            onClick={() => startMutation.mutate(q.queue[0].appointmentId)}
                            className="dashboard-btn-primary text-xs"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>Start Consultation ({q.queue[0].tokenNumber})</span>
                          </button>
                        ) : undefined
                      }
                    />
                  )}
                </DashboardCard>

                {/* Live Patient Queue */}
                <DashboardCard
                  title="Live Patient Queue"
                  subtitle="Checked-in patients ordered sequentially by token & emergency priority"
                  icon={<Users className="h-4 w-4" />}
                >
                  {q.queue.length === 0 ? (
                    <DashboardEmptyState title="No checked-in patients waiting right now" />
                  ) : (
                    <div className="divide-y divide-[#F1ECF7]">
                      {q.queue.map((entry) => (
                        <div
                          key={entry.appointmentId}
                          className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-6 text-xs font-bold text-[#71677D] tabular-nums">
                              #{entry.queuePosition}
                            </span>
                            <span className="px-2.5 py-1 rounded-xl bg-[#EDE4F7] border border-[#CDB7E8]/60 font-mono text-xs font-bold text-[#58377C] tabular-nums shrink-0">
                              {entry.tokenNumber}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-semibold text-[#292333] truncate">
                                  {entry.patientName}
                                </span>
                                {entry.isEmergency && <EmergencyBadge level={entry.emergencyLevel} />}
                                <SourceBadge source={entry.bookingSource} />
                              </div>
                              <div className="text-xs text-[#71677D] tabular-nums mt-0.5">
                                {entry.consultationTypeName} · Checked in{' '}
                                {entry.checkedInAt ? formatClinicTime12h(entry.checkedInAt) : '—'} · Est.{' '}
                                {entry.estimatedWindowLabel}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <DashboardStatusBadge status={entry.status} />
                            <button
                              type="button"
                              onClick={() => setHistoryPatientId(entry.patientId)}
                              className="px-2.5 py-1.5 text-[11px] font-semibold text-[#58377C] bg-[#FAF7FE] border border-[#E5DDED] rounded-xl hover:bg-[#EDE4F7]"
                            >
                              History
                            </button>
                            <button
                              type="button"
                              disabled={
                                Boolean(current) || isCheckedOut || isPaused || startMutation.isPending
                              }
                              onClick={() => startMutation.mutate(entry.appointmentId)}
                              className="dashboard-btn-primary text-xs px-3 py-1.5 min-h-[34px]"
                            >
                              <Play className="h-3 w-3" />
                              <span>Start</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => noShowMutation.mutate(entry.appointmentId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#71677D] bg-white border border-[#E5DDED] rounded-xl hover:bg-[#FCE8EC] hover:text-[#B53447]"
                            >
                              <UserX className="h-3 w-3" />
                              <span>Absent</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </DashboardCard>
              </div>

              {/* Right 4 Columns: Pre-Arrival + Today's Follow-ups & Recent Consultations */}
              <div className="lg:col-span-4 space-y-5 min-w-0">
                <DashboardCard
                  title="Pre-Arrival Queue"
                  subtitle="Confirmed online tokens awaiting check-in"
                  icon={<CalendarClock className="h-4 w-4" />}
                >
                  {q.preArrival.length === 0 ? (
                    <p className="text-xs text-[#71677D]">
                      All confirmed patients for today have arrived or completed.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {q.preArrival.slice(0, 6).map((p) => (
                        <div
                          key={p.appointmentId}
                          className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED] text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-bold text-[#7952A3] shrink-0">
                              {p.tokenNumber}
                            </span>
                            <span className="truncate font-semibold text-[#292333]">
                              {p.patientName}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-[#71677D] shrink-0">
                            Est. {p.estimatedWaitMinMinutes}m
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </DashboardCard>

                <DashboardCard
                  title="Follow-Up Patients"
                  subtitle="Patients with advised follow-up intervals"
                  icon={<Clock className="h-4 w-4" />}
                >
                  {followUpPatients.length === 0 ? (
                    <p className="text-xs text-[#71677D]">
                      No recent prescriptions contain a scheduled follow-up tag yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {followUpPatients.map((row) => (
                        <div
                          key={row.id}
                          className="p-3 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#292333] truncate">
                              {row.patient_name}
                            </div>
                            <div className="text-[11px] text-[#7952A3] font-medium">
                              {row.prescription?.followUpAfter}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handlePrintFromHistory(row)}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-[#CDB7E8] text-[#58377C] rounded-xl hover:bg-[#EDE4F7]"
                          >
                            Print Rx
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </DashboardCard>
              </div>
            </div>
          )}

          {/* RECORDS / PRESCRIPTIONS TABLE VIEW */}
          {(activeTab === 'overview' || activeTab === 'records' || activeTab === 'prescriptions') && (
            <DashboardCard
              title={
                activeTab === 'prescriptions'
                  ? 'Issued Prescriptions Archive'
                  : 'Recent Consultations & Patient Records'
              }
              subtitle="Verified completed sessions with actual duration & Rx summary"
              icon={<FileText className="h-4 w-4" />}
              actions={
                activeTab === 'records' ? (
                  <input
                    value={recordSearch}
                    onChange={(e) => setRecordSearch(e.target.value)}
                    placeholder="Filter by patient or diagnosis..."
                    className="dashboard-input text-xs w-56 min-h-[34px]"
                  />
                ) : undefined
              }
            >
              {historyQuery.isLoading ? (
                <LoadingState label="Loading consultation history..." />
              ) : (
                <DashboardDataTable
                  headers={['Date', 'Token', 'Patient', 'Treatment', 'Duration', 'Diagnosis / Rx', 'Actions']}
                  isEmpty={historyRows.length === 0}
                  emptyTitle="No completed consultations yet"
                >
                  {historyRows
                    .filter((r) => {
                      const s = recordSearch.trim().toLowerCase();
                      if (!s) return true;
                      return (
                        r.patient_name.toLowerCase().includes(s) ||
                        (r.prescription?.diagnosis || '').toLowerCase().includes(s) ||
                        r.token_number.toLowerCase().includes(s)
                      );
                    })
                    .map((row) => (
                      <tr key={row.id}>
                        <td className="py-3 px-4 font-mono text-[#292333]">{row.appointment_date}</td>
                        <td className="py-3 px-4 font-mono font-bold text-[#58377C]">
                          {row.token_number}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#292333]">
                          {row.patient_name}
                        </td>
                        <td className="py-3 px-4 text-[#51475E]">{row.consultation_type_name}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-[#292333]">
                          {Number(row.actual_duration_minutes).toFixed(1)} min
                        </td>
                        <td className="py-3 px-4 text-[#51475E] max-w-xs truncate">
                          {row.prescription?.diagnosis || row.clinical_notes || '—'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => handlePrintFromHistory(row)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#58377C] bg-[#EDE4F7] rounded-xl hover:bg-[#DFD0F2]"
                          >
                            <Printer className="h-3 w-3" />
                            <span>Print Rx</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                </DashboardDataTable>
              )}
            </DashboardCard>
          )}

          {/* DOCTOR SCHEDULE TAB */}
          {activeTab === 'schedule' && activeDoctor && (
            <DashboardCard
              title="Configured Weekly Consultation Schedule"
              subtitle="Doctor working hours, default duration, and maximum daily capacity"
              icon={<CalendarClock className="h-4 w-4" />}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeDoctor.schedules.map((s) => (
                  <div
                    key={s.id}
                    className="p-4 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED] flex items-center justify-between"
                  >
                    <div>
                      <div className="text-sm font-bold text-[#292333]">
                        {DAY_NAMES[s.dayOfWeek]}
                      </div>
                      <div className="text-xs font-mono text-[#7952A3] mt-0.5">
                        {s.startTime} – {s.endTime}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#DDF3EA] text-[#1D7F69]">
                      {s.slotDurationMinutes}m default
                    </span>
                  </div>
                ))}
              </div>
            </DashboardCard>
          )}

          {/* DOCTOR PROFILE SETTINGS TAB */}
          {activeTab === 'profile' && activeDoctor && (
            <DashboardCard
              title="Specialist Profile Summary"
              subtitle="Credentials displayed on printed clinical prescriptions"
              icon={<Settings className="h-4 w-4" />}
            >
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED]">
                  <dt className="text-[#71677D]">Consultant Name</dt>
                  <dd className="font-bold text-[#292333] mt-1">{activeDoctor.full_name}</dd>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED]">
                  <dt className="text-[#71677D]">Qualification &amp; Specialization</dt>
                  <dd className="font-bold text-[#292333] mt-1">
                    {activeDoctor.qualification} · {activeDoctor.specialization}
                  </dd>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED]">
                  <dt className="text-[#71677D]">Medical Registration Number</dt>
                  <dd className="font-mono font-semibold text-[#58377C] mt-1">
                    {activeDoctor.medical_registration_number || 'Configured by Clinic Admin'}
                  </dd>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED]">
                  <dt className="text-[#71677D]">Email &amp; Phone</dt>
                  <dd className="font-mono text-[#292333] mt-1">
                    {activeDoctor.email} · {activeDoctor.contact_phone}
                  </dd>
                </div>
              </dl>
            </DashboardCard>
          )}
        </>
      ) : null}

      {/* Confirm End Duty Dialog */}
      <ConfirmDialog
        open={confirmEndDuty}
        onClose={() => setConfirmEndDuty(false)}
        onConfirm={() =>
          statusMutation.mutate({
            availabilityStatus: 'OFFLINE',
            label: 'Checked Out (End of Shift)',
          })
        }
        title="End Consultation Duty?"
        message="Ending duty marks your consultation room offline so new waiting estimates reflect end-of-shift status."
        confirmLabel="End Duty"
        isPending={statusMutation.isPending}
      />

      {/* Patient Medical History Quick Drawer Modal */}
      <DashboardModal
        open={Boolean(historyPatientId)}
        onClose={() => setHistoryPatientId(null)}
        title={selectedPatientRecordQuery.data?.full_name || 'Patient Medical History'}
        subtitle="Authorized dermatology baseline & allergies"
        maxWidth="max-w-lg"
      >
        {selectedPatientRecordQuery.isLoading ? (
          <LoadingState label="Loading patient clinical history..." />
        ) : selectedPatientRecordQuery.data ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-[#FAF7FE] border border-[#E5DDED] rounded-2xl p-3.5">
              <div>
                <div className="text-[#71677D]">Gender</div>
                <div className="font-semibold text-[#292333] mt-0.5">
                  {selectedPatientRecordQuery.data.gender || '—'}
                </div>
              </div>
              <div>
                <div className="text-[#71677D]">Skin Type</div>
                <div className="font-semibold text-[#292333] mt-0.5">
                  {selectedPatientRecordQuery.data.skin_type || 'Not specified'}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-[#71677D]">Known Allergies</div>
                <div className="font-semibold text-[#B53447] mt-0.5">
                  {selectedPatientRecordQuery.data.allergies || 'None reported'}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-[#71677D]">Clinical Notes</div>
                <div className="text-[#51475E] mt-0.5">
                  {selectedPatientRecordQuery.data.medical_notes || 'No background notes recorded.'}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <ErrorState message="Could not load patient record." />
        )}
      </DashboardModal>

      <PrescriptionPrintModal
        open={Boolean(printPayload)}
        onClose={() => setPrintPayload(null)}
        data={printPayload}
      />
    </div>
  );
}
