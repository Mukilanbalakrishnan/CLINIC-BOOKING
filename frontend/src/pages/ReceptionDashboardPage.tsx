import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertOctagon,
  BadgeIndianRupee,
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  PhoneCall,
  RefreshCw,
  Search,
  Stethoscope,
  Ticket,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DashboardCard } from '../components/dashboard/DashboardCard';
import { DashboardDataTable } from '../components/dashboard/DashboardDataTable';
import { DashboardModal } from '../components/dashboard/DashboardModal';
import { DashboardQuickActions } from '../components/dashboard/DashboardQuickActions';
import { DashboardSkeleton } from '../components/dashboard/DashboardSkeleton';
import { DashboardStatCard } from '../components/dashboard/DashboardStatCard';
import {
  DashboardAvailabilityBadge,
  DashboardStatusBadge,
} from '../components/dashboard/DashboardStatusBadge';
import { DashboardWelcomeBanner } from '../components/dashboard/DashboardWelcomeBanner';
import { EmergencyBadge, SourceBadge } from '../components/ui/Badge';
import { ErrorState, LoadingState } from '../components/ui/Feedback';
import { ReceiptModal } from '../components/ui/ReceiptModal';
import { useAuth } from '../contexts/AuthContext';
import { api, getApiErrorMessage } from '../lib/api';
import { formatClinicTime12h, formatClinicWindow, getTodayDateStr } from '../lib/date';
import { connectClinicSocket } from '../lib/socket';
import type { Doctor, DoctorQueueAvailability, DoctorQueueState, Patient } from '../types';

interface AnalyticsSummaryLite {
  summary: {
    total_appointments: number;
    online_bookings: number;
    reception_bookings: number;
    currently_waiting: number;
    completed_consultations: number;
    gross_collections: number;
    net_collections: number;
    pending_payments_count: number;
    pending_payments_amount: number;
  };
}

interface PaymentRowLite {
  id: string;
  appointment_id: string;
  patient_name: string;
  doctor_name: string;
  token_number?: string | null;
  amount_paid: number;
  payment_method: string;
  payment_status: string;
  payment_date: string;
  receipt_id?: string | null;
  receipt_number?: string | null;
}

export function ReceptionDashboardPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [today] = useState(getTodayDateStr);

  const activeTab = searchParams.get('tab') || 'overview';
  const canViewPayments =
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'CLINIC_ADMIN' ||
    Boolean(user?.permissions?.payments?.view);

  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [selectedDate, setSelectedDate] = useState(today);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [bannerErr, setBannerErr] = useState<string | null>(null);
  const [bookingModalErr, setBookingModalErr] = useState<string | null>(null);
  const [bookingModalNotice, setBookingModalNotice] = useState<string | null>(null);

  // Modals
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [receiptId, setReceiptId] = useState<string | null>(null);

  // Reception Booking / Walk-in state
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [showWalkInForm, setShowWalkInForm] = useState(false);
  const [walkInForm, setWalkInForm] = useState({ fullName: '', phone: '', email: '' });
  const [bookDocId, setBookDocId] = useState('');
  const [bookCtId, setBookCtId] = useState('');
  const [bookDate, setBookDate] = useState(today);
  const [markArrived, setMarkArrived] = useState(true);
  const [bookNotes, setBookNotes] = useState('');

  // Emergency Modal state
  const [emergPatientId, setEmergPatientId] = useState('');
  const [emergCtId, setEmergCtId] = useState('');
  const [emergLevel, setEmergLevel] = useState(2);
  const [emergReason, setEmergReason] = useState('');

  const doctorsQuery = useQuery({
    queryKey: ['doctors'],
    queryFn: async () => (await api.get<{ data: Doctor[] }>('/doctors')).data.data,
  });

  const doctors = useMemo(() => doctorsQuery.data || [], [doctorsQuery.data]);

  useEffect(() => {
    if (!selectedDoctorId && doctors.length > 0) {
      setSelectedDoctorId(doctors[0].id);
      setBookDocId(doctors[0].id);
    }
  }, [selectedDoctorId, doctors]);

  const activeBookDoc = doctors.find((d) => d.id === bookDocId) || doctors[0];
  useEffect(() => {
    if (activeBookDoc && !activeBookDoc.consultation_types.some((c) => c.id === bookCtId)) {
      setBookCtId(activeBookDoc.consultation_types[0]?.id || '');
    }
    if (activeBookDoc && !emergCtId) {
      setEmergCtId(activeBookDoc.consultation_types[0]?.id || '');
    }
  }, [activeBookDoc, bookCtId, emergCtId]);

  const queueQuery = useQuery({
    queryKey: ['doctor-queue', selectedDoctorId, selectedDate],
    enabled: Boolean(selectedDoctorId),
    queryFn: async () =>
      (
        await api.get<{ data: DoctorQueueState }>(`/queue/${selectedDoctorId}`, {
          params: { date: selectedDate },
        })
      ).data.data,
    refetchInterval: 10000,
  });

  const clinicSummaryQuery = useQuery({
    queryKey: ['reception-clinic-summary', selectedDate],
    queryFn: async () =>
      (
        await api.get<{ data: AnalyticsSummaryLite }>('/analytics/dashboard', {
          params: { preset: 'custom', from: selectedDate, to: selectedDate },
        })
      ).data.data,
    refetchInterval: 20000,
  });

  const recentPaymentsQuery = useQuery({
    queryKey: ['reception-payments', selectedDate],
    enabled: canViewPayments,
    queryFn: async () =>
      (
        await api.get<{ data: PaymentRowLite[] }>('/payments', {
          params: { from: selectedDate, to: selectedDate, limit: 15 },
        })
      ).data.data,
  });

  // Real-time Socket.IO subscription
  useEffect(() => {
    if (!user || !selectedDoctorId) return;
    const socket = connectClinicSocket();
    if (!socket) return;

    socket.emit('subscribe:doctor', { doctorId: selectedDoctorId });
    const onQueueUpdated = (payload: { doctorId: string }) => {
      if (payload.doctorId === selectedDoctorId) {
        queryClient.invalidateQueries({
          queryKey: ['doctor-queue', selectedDoctorId, selectedDate],
        });
        queryClient.invalidateQueries({ queryKey: ['reception-clinic-summary', selectedDate] });
      }
    };
    socket.on('queue:updated', onQueueUpdated);
    return () => {
      socket.off('queue:updated', onQueueUpdated);
    };
  }, [user, selectedDoctorId, selectedDate, queryClient]);

  const patientsSearchQuery = useQuery({
    queryKey: ['patients-search', patientSearch],
    enabled:
      showBookingModal ||
      showEmergencyModal ||
      activeTab === 'register' ||
      activeTab === 'walkin',
    queryFn: async () =>
      (
        await api.get<{ data: Patient[] }>('/patients', {
          params: { search: patientSearch, limit: 20 },
        })
      ).data.data,
  });

  const bookAvailabilityQuery = useQuery({
    queryKey: ['reception-availability', bookDocId, bookCtId, bookDate],
    enabled:
      Boolean(bookDocId && bookDate) &&
      (showBookingModal || activeTab === 'walkin' || activeTab === 'register'),
    queryFn: async () =>
      (
        await api.get<{ data: DoctorQueueAvailability }>('/availability', {
          params: {
            doctorId: bookDocId,
            consultationTypeId: bookCtId || undefined,
            date: bookDate,
          },
        })
      ).data.data,
  });

  const createWalkInMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<{ data: Patient }>('/patients', walkInForm);
      return res.data.data;
    },
    onSuccess: (patient) => {
      setSelectedPatient(patient);
      setEmergPatientId(patient.id);
      setShowWalkInForm(false);
      setWalkInForm({ fullName: '', phone: '', email: '' });
      setBookingModalErr(null);
      setBookingModalNotice(`Registered new patient ${patient.full_name} (${patient.phone}).`);
      setBannerErr(null);
      setBannerMsg(`Registered patient profile for ${patient.full_name}.`);
      queryClient.invalidateQueries({ queryKey: ['patients-search'] });
    },
    onError: (err: unknown) => {
      const maybeAxios = err as {
        response?: {
          status?: number;
          data?: { error?: { message?: string; details?: { field?: string; existingPatient?: Patient } } };
        };
      };
      const existing = maybeAxios.response?.data?.error?.details?.existingPatient;
      const field = maybeAxios.response?.data?.error?.details?.field;
      if (maybeAxios.response?.status === 409 && existing) {
        setSelectedPatient(existing);
        setEmergPatientId(existing.id);
        setShowWalkInForm(false);
        setBookingModalErr(null);
        setBookingModalNotice(
          `Existing patient matched by ${field || 'contact'}: ${existing.full_name} (${existing.phone}) — selected automatically for token booking.`
        );
        return;
      }
      const message = getApiErrorMessage(err);
      setBookingModalNotice(null);
      setBookingModalErr(message);
      setBannerErr(message);
    },
  });

  const receptionBookMutation = useMutation({
    mutationFn: async () => {
      if (!selectedPatient) throw new Error('Select or create a patient');
      const res = await api.post<{
        data: {
          tokenNumber: string;
          patientName: string;
          estimatedWindowLabel?: string | null;
        };
      }>('/appointments/reception', {
        patientId: selectedPatient.id,
        doctorId: bookDocId,
        consultationTypeId: bookCtId,
        appointmentDate: bookDate,
        markArrived,
        notes: bookNotes.trim() || undefined,
      });
      return res.data.data;
    },
    onSuccess: (data) => {
      setBannerErr(null);
      setBannerMsg(
        `Issued Token ${data.tokenNumber} for ${data.patientName}${
          data.estimatedWindowLabel ? ` · Est. window ${data.estimatedWindowLabel}` : ''
        }.`
      );
      setShowBookingModal(false);
      setBookNotes('');
      queryClient.invalidateQueries({ queryKey: ['doctor-queue'] });
      queryClient.invalidateQueries({ queryKey: ['reception-clinic-summary'] });
      queryClient.invalidateQueries({ queryKey: ['reception-availability'] });
      queryClient.invalidateQueries({ queryKey: ['availability'] });
    },
    onError: (err) => {
      const message = getApiErrorMessage(err);
      setBookingModalErr(message);
      setBannerErr(message);
      bookAvailabilityQuery.refetch();
    },
  });

  const emergencyMutation = useMutation({
    mutationFn: async () => {
      if (!emergPatientId) throw new Error('Select a patient');
      const res = await api.post<{ data: { tokenNumber: string } }>(
        `/queue/${selectedDoctorId}/emergency`,
        {
          patientId: emergPatientId,
          consultationTypeId: emergCtId,
          appointmentDate: selectedDate,
          emergencyLevel: emergLevel,
          emergencyReason: emergReason,
        }
      );
      return res.data.data;
    },
    onSuccess: (data) => {
      setBannerErr(null);
      setBannerMsg(`Emergency priority token ${data.tokenNumber} added to live queue.`);
      setShowEmergencyModal(false);
      setEmergReason('');
      queryClient.invalidateQueries({ queryKey: ['doctor-queue'] });
      queryClient.invalidateQueries({ queryKey: ['reception-clinic-summary'] });
    },
    onError: (err) => setBannerErr(getApiErrorMessage(err)),
  });

  const checkInMutation = useMutation({
    mutationFn: async (appointmentId: string) => {
      await api.post(`/queue/${selectedDoctorId}/check-in`, { appointmentId });
    },
    onSuccess: () => {
      setBannerErr(null);
      setBannerMsg('Patient checked in and placed in active doctor queue.');
      queryClient.invalidateQueries({ queryKey: ['doctor-queue'] });
      queryClient.invalidateQueries({ queryKey: ['reception-clinic-summary'] });
    },
    onError: (err) => setBannerErr(getApiErrorMessage(err)),
  });

  const noShowMutation = useMutation({
    mutationFn: async (appointmentId: string) => {
      await api.post(`/queue/${selectedDoctorId}/no-show`, {
        appointmentId,
        reason: 'Marked absent by reception',
      });
    },
    onSuccess: () => {
      setBannerErr(null);
      queryClient.invalidateQueries({ queryKey: ['doctor-queue'] });
      queryClient.invalidateQueries({ queryKey: ['reception-clinic-summary'] });
    },
    onError: (err) => setBannerErr(getApiErrorMessage(err)),
  });

  const cancelMutation = useMutation({
    mutationFn: async (appointmentId: string) => {
      await api.patch(`/appointments/${appointmentId}/cancel`, {
        reason: 'Cancelled by reception',
      });
    },
    onSuccess: () => {
      setBannerErr(null);
      queryClient.invalidateQueries({ queryKey: ['doctor-queue'] });
      queryClient.invalidateQueries({ queryKey: ['reception-clinic-summary'] });
    },
    onError: (err) => setBannerErr(getApiErrorMessage(err)),
  });

  const callNextMutation = useMutation({
    mutationFn: async () => {
      await api.post(`/queue/${selectedDoctorId}/call-next`, { date: selectedDate });
    },
    onSuccess: () => {
      setBannerErr(null);
      queryClient.invalidateQueries({ queryKey: ['doctor-queue'] });
    },
    onError: (err) => setBannerErr(getApiErrorMessage(err)),
  });

  const setTab = (tab: string) => {
    if (tab === 'overview') setSearchParams({});
    else setSearchParams({ tab });
  };

  const queueData = queueQuery.data;
  const clinicSummary = clinicSummaryQuery.data?.summary;
  const onlineDoctorsCount = doctors.filter((d) => d.availability_status === 'AVAILABLE').length;

  if (doctorsQuery.isLoading) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-5 dashboard-fade-up">
      {activeTab !== 'overview' && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E5DDED] rounded-2xl px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'overview', label: 'Dashboard' },
              { id: 'register', label: 'Patient Registration' },
              { id: 'walkin', label: 'Walk-in Registration' },
              { id: 'checkin', label: 'Patient Check-in' },
              { id: 'queue', label: 'Live Queue' },
              { id: 'payments', label: 'Payments' },
              { id: 'profile', label: 'Profile Settings' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  activeTab === t.id
                    ? 'bg-[#7952A3] text-white'
                    : 'text-[#51475E] hover:bg-[#EDE4F7]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 text-xs font-mono bg-[#FAF7FE] border border-[#E5DDED] rounded-xl"
          />
        </div>
      )}

      {bannerMsg && (
        <div className="p-3.5 text-xs font-medium text-[#1D7F69] bg-[#DDF3EA] border border-[#A7DFC9] rounded-2xl flex flex-wrap items-center justify-between gap-2">
          <span>{bannerMsg}</span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="text-[11px] font-bold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}
      {bannerErr && <ErrorState message={bannerErr} />}

      {activeTab === 'overview' && (
        <DashboardWelcomeBanner
          variant="reception"
          eyebrow="Front-Desk Operations Desk"
          title="Seamless Patient Care Begins Here"
          description="Unified sequential token intake across online patient bookings and reception walk-ins."
          highlights={[
            `${onlineDoctorsCount}/${doctors.length} Doctors Available`,
            `${clinicSummary?.currently_waiting ?? queueData?.queue.length ?? 0} Patients Waiting`,
            `Date: ${selectedDate}`,
          ]}
          actions={
            <>
              <button
                type="button"
                onClick={() => {
                  setBookDocId(selectedDoctorId);
                  setBookDate(selectedDate);
                  setBookingModalErr(null);
                  setBookingModalNotice(null);
                  setShowBookingModal(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white text-[#493461] text-xs font-bold shadow-md hover:bg-[#EDE4F7] transition-colors"
              >
                <CalendarPlus className="h-3.5 w-3.5 text-[#7952A3]" />
                <span>Register Walk-in / Issue Token</span>
              </button>
              <button
                type="button"
                onClick={() => setShowEmergencyModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-[#D95365]/90 border border-white/25 text-white text-xs font-semibold hover:bg-[#C44053] transition-colors"
              >
                <AlertOctagon className="h-3.5 w-3.5" />
                <span>Emergency Entry</span>
              </button>
            </>
          }
          rightBadge={
            <div className="flex flex-col items-end gap-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-[#EDE4F7]">
                Queue Date (IST)
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-3 py-2 text-xs font-mono font-semibold text-[#292333] bg-white rounded-xl border border-[#CDB7E8]"
              />
            </div>
          }
        />
      )}

      {/* Top 4 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <DashboardStatCard
          label="Today's Appointments"
          value={clinicSummary?.total_appointments ?? (queueData ? queueData.queue.length + queueData.preArrival.length + queueData.stats.completedCount : 0)}
          subtext={`${clinicSummary?.online_bookings ?? 0} online · ${clinicSummary?.completed_consultations ?? 0} completed`}
          icon={<CalendarCheck className="h-4 w-4" />}
          tone="lavender"
        />
        <DashboardStatCard
          label="Walk-in Patients"
          value={clinicSummary?.reception_bookings ?? 0}
          subtext="Reception-registered in sequential queue"
          icon={<UserPlus className="h-4 w-4" />}
          tone="plum"
        />
        <DashboardStatCard
          label="Patients Waiting"
          value={clinicSummary?.currently_waiting ?? queueData?.queue.length ?? 0}
          subtext={`${queueData?.preArrival.length ?? 0} pre-arrival awaiting check-in`}
          icon={<Users className="h-4 w-4" />}
          tone="amber"
        />
        <DashboardStatCard
          label="Payments Collected"
          value={
            clinicSummary
              ? `₹${clinicSummary.net_collections.toLocaleString('en-IN')}`
              : '₹0'
          }
          subtext={
            clinicSummary
              ? `${clinicSummary.pending_payments_count} pending balances`
              : 'Verified front-desk receipts'
          }
          icon={<BadgeIndianRupee className="h-4 w-4" />}
          tone="mint"
        />
      </div>

      {/* Doctor Filter Pill Bar */}
      <div className="p-2 rounded-2xl bg-white border border-[#E5DDED] flex flex-wrap items-center justify-between gap-2 shadow-[0_4px_14px_rgba(73,52,97,0.04)]">
        <div className="flex flex-wrap gap-1.5">
          {doctors.map((doc) => (
            <button
              key={doc.id}
              type="button"
              onClick={() => setSelectedDoctorId(doc.id)}
              className={`px-3.5 py-2 text-xs rounded-xl flex items-center gap-2 transition-all ${
                selectedDoctorId === doc.id
                  ? 'bg-gradient-to-r from-[#7952A3] to-[#A17ACD] text-white font-semibold shadow-xs'
                  : 'bg-[#FAF7FE] text-[#51475E] hover:bg-[#EDE4F7] font-medium'
              }`}
            >
              <span>{doc.full_name}</span>
              <span
                className={`h-2 w-2 rounded-full ${
                  doc.availability_status === 'AVAILABLE'
                    ? 'bg-[#279D83]'
                    : doc.availability_status === 'OFFLINE'
                      ? 'bg-slate-400'
                      : 'bg-[#D99A42]'
                }`}
              />
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => queueQuery.refetch()}
          className="dashboard-btn-secondary text-xs px-3 py-1.5 min-h-[34px]"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[#7952A3]" />
          <span>Sync Queue</span>
        </button>
      </div>

      {/* WALK-IN / REGISTRATION TAB */}
      {(activeTab === 'register' || activeTab === 'walkin') && (
        <DashboardCard
          title="Quick Patient Registration & Walk-In Token Generator"
          subtitle="Search existing patient or create a unified record and issue an automatic sequential token"
          icon={<UserPlus className="h-4 w-4" />}
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#292333]">1. Select or Create Patient</span>
                <button
                  type="button"
                  onClick={() => setShowWalkInForm(!showWalkInForm)}
                  className="text-xs font-semibold text-[#7952A3] hover:underline"
                >
                  {showWalkInForm ? 'Search Existing Patient' : '+ New Patient Form'}
                </button>
              </div>

              {showWalkInForm ? (
                <div className="space-y-2.5 bg-[#FAF7FE] border border-[#E5DDED] rounded-2xl p-4">
                  <input
                    placeholder="Full Name *"
                    value={walkInForm.fullName}
                    onChange={(e) => setWalkInForm({ ...walkInForm, fullName: e.target.value })}
                    className="dashboard-input text-xs"
                  />
                  <input
                    placeholder="Phone Number *"
                    value={walkInForm.phone}
                    onChange={(e) => setWalkInForm({ ...walkInForm, phone: e.target.value })}
                    className="dashboard-input text-xs"
                  />
                  <input
                    placeholder="Email (Optional)"
                    value={walkInForm.email}
                    onChange={(e) => setWalkInForm({ ...walkInForm, email: e.target.value })}
                    className="dashboard-input text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => createWalkInMutation.mutate()}
                    disabled={createWalkInMutation.isPending}
                    className="dashboard-btn-primary text-xs w-full"
                  >
                    {createWalkInMutation.isPending ? 'Saving...' : 'Save & Select Patient'}
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-[#71677D] absolute left-3 top-3" />
                    <input
                      value={patientSearch}
                      onChange={(e) => setPatientSearch(e.target.value)}
                      placeholder="Search patient by name or phone..."
                      className="dashboard-input pl-9 text-xs"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto border border-[#E5DDED] rounded-2xl divide-y divide-[#F1ECF7] bg-white">
                    {(patientsSearchQuery.data || []).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPatient(p)}
                        className={`w-full text-left px-3.5 py-2.5 text-xs flex items-center justify-between transition-colors ${
                          selectedPatient?.id === p.id
                            ? 'bg-[#EDE4F7] text-[#493461] font-semibold'
                            : 'hover:bg-[#FAF7FE]'
                        }`}
                      >
                        <span>{p.full_name}</span>
                        <span className="text-[#71677D] font-mono">{p.phone}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedPatient && (
                <div className="text-xs text-[#1D7F69] bg-[#DDF3EA] border border-[#A7DFC9] rounded-xl px-3 py-2 font-medium">
                  Selected: <strong>{selectedPatient.full_name}</strong> ({selectedPatient.phone})
                </div>
              )}
            </div>

            <div className="lg:col-span-6 space-y-3">
              <span className="text-xs font-bold text-[#292333] block">
                2. Doctor, Consultation &amp; Automatic Token
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={bookDocId}
                  onChange={(e) => setBookDocId(e.target.value)}
                  className="dashboard-input text-xs"
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name}
                    </option>
                  ))}
                </select>
                <select
                  value={bookCtId}
                  onChange={(e) => setBookCtId(e.target.value)}
                  className="dashboard-input text-xs"
                >
                  {(activeBookDoc?.consultation_types || []).map((ct) => (
                    <option key={ct.id} value={ct.id}>
                      {ct.name} ({ct.estimatedDurationMinutes}m)
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={bookDate}
                  onChange={(e) => setBookDate(e.target.value)}
                  className="dashboard-input text-xs"
                />
              </div>

              {bookAvailabilityQuery.data && bookAvailabilityQuery.data.isBookable ? (
                <div className="grid grid-cols-3 gap-2.5 bg-[#FAF7FE] border border-[#E5DDED] rounded-2xl p-3 text-xs">
                  <div>
                    <div className="text-[10px] uppercase text-[#71677D]">Next Token</div>
                    <div className="font-mono font-bold text-[#58377C]">
                      {bookAvailabilityQuery.data.nextTokenNumberPreview}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-[#71677D]">Est. Window</div>
                    <div className="font-mono font-semibold text-[#292333]">
                      {bookAvailabilityQuery.data.estimatedWindowLabel || 'Calculating'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-[#71677D]">Est. Wait</div>
                    <div className="font-semibold text-[#7952A3]">
                      {bookAvailabilityQuery.data.estimatedWaitMinMinutes}–
                      {bookAvailabilityQuery.data.estimatedWaitMaxMinutes} min
                    </div>
                  </div>
                </div>
              ) : (
                bookAvailabilityQuery.data && (
                  <p className="text-xs text-[#B53447]">
                    {bookAvailabilityQuery.data.reason || 'Doctor unavailable for this date.'}
                  </p>
                )
              )}

              <label className="inline-flex items-center gap-2 text-xs text-[#51475E]">
                <input
                  type="checkbox"
                  checked={markArrived}
                  onChange={(e) => setMarkArrived(e.target.checked)}
                />
                <span>Mark Arrived &amp; place directly into active waiting queue</span>
              </label>

              <button
                type="button"
                disabled={
                  !selectedPatient ||
                  !bookAvailabilityQuery.data?.isBookable ||
                  receptionBookMutation.isPending
                }
                onClick={() => receptionBookMutation.mutate()}
                className="dashboard-btn-primary text-xs w-full"
              >
                <Ticket className="h-4 w-4" />
                <span>
                  {receptionBookMutation.isPending
                    ? 'Issuing Sequential Token...'
                    : 'Generate Token & Add to Queue'}
                </span>
              </button>
            </div>
          </div>
        </DashboardCard>
      )}

      {/* MAIN TWO-COLUMN OPERATIONAL QUEUE LAYOUT */}
      {queueQuery.isLoading ? (
        <LoadingState label="Synchronizing live doctor queue..." />
      ) : queueQuery.isError ? (
        <ErrorState message={getApiErrorMessage(queueQuery.error)} />
      ) : queueData ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Primary Live Queue Management (Left 8/12) */}
          <div className="lg:col-span-8 space-y-5 min-w-0">
            {/* Active Session & Call Next */}
            {activeTab !== 'payments' && (
              <DashboardCard
                title={`${queueData.doctorName} — Live Queue Console`}
                subtitle={`${queueData.doctorSpecialization} · Clinic IST ${queueData.clinicTimeLabel || 'Live'}`}
                icon={<Ticket className="h-4 w-4" />}
                actions={
                  <div className="flex flex-wrap items-center gap-2">
                    <DashboardAvailabilityBadge status={queueData.doctorAvailabilityStatus} />
                    <button
                      type="button"
                      onClick={() => callNextMutation.mutate()}
                      disabled={queueData.queue.length === 0 || callNextMutation.isPending}
                      className="dashboard-btn-primary text-xs px-3.5 py-2 min-h-[36px]"
                    >
                      <PhoneCall className="h-3.5 w-3.5" />
                      <span>Call Next Patient</span>
                    </button>
                  </div>
                }
              >
                {queueData.currentConsultation ? (
                  <div className="rounded-2xl bg-gradient-to-r from-[#493461] via-[#58377C] to-[#7952A3] text-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 mb-5">
                    <div className="flex items-center gap-3.5">
                      <span className="px-3.5 py-2 rounded-2xl bg-white/18 border border-white/25 font-mono text-lg font-bold">
                        {queueData.currentConsultation.tokenNumber}
                      </span>
                      <div>
                        <div className="text-base font-bold">
                          {queueData.currentConsultation.patientName}
                        </div>
                        <div className="text-xs text-[#EDE4F7] mt-0.5">
                          {queueData.currentConsultation.consultationTypeName} · Checked in{' '}
                          {queueData.currentConsultation.checkedInAt
                            ? formatClinicTime12h(queueData.currentConsultation.checkedInAt)
                            : 'Now'}
                        </div>
                      </div>
                    </div>
                    <div className="text-right text-xs tabular-nums">
                      <div className="font-mono text-base font-bold text-[#DDF3EA]">
                        {queueData.currentConsultation.elapsedMinutes ?? 0}m elapsed
                      </div>
                      <div className="text-[#EDE4F7]">
                        Remaining: {queueData.currentConsultation.remainingMinMinutes}–
                        {queueData.currentConsultation.remainingMaxMinutes}m
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED] text-xs text-[#71677D] mb-4">
                    Doctor consultation room is currently available for the next checked-in patient.
                  </div>
                )}

                {/* Active Queue Table */}
                {activeTab !== 'checkin' && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-[#292333] mb-2">
                      Active Checked-In Queue ({queueData.queue.length})
                    </div>
                    <DashboardDataTable
                      headers={[
                        'Token',
                        'Patient',
                        'Source',
                        'Check-In',
                        'Est. Consultation',
                        'Wait',
                        'Status',
                        'Actions',
                      ]}
                      isEmpty={queueData.queue.length === 0}
                      emptyTitle="No checked-in patients waiting"
                      emptyDescription="Patients registered via reception walk-in or marked arrived from pre-arrival enter this queue."
                    >
                      {queueData.queue.map((item) => (
                        <tr key={item.appointmentId}>
                          <td className="py-3 px-3.5 font-mono font-bold text-[#58377C] tabular-nums">
                            <div className="flex items-center gap-1.5">
                              <span>#{item.queuePosition}</span>
                              <span>{item.tokenNumber}</span>
                              {item.isEmergency && <EmergencyBadge level={item.emergencyLevel} />}
                            </div>
                          </td>
                          <td className="py-3 px-3.5">
                            <div className="font-semibold text-[#292333]">{item.patientName}</div>
                            <div className="text-[11px] text-[#71677D]">
                              {item.consultationTypeName}
                            </div>
                          </td>
                          <td className="py-3 px-3.5">
                            <SourceBadge source={item.bookingSource} />
                          </td>
                          <td className="py-3 px-3.5 font-mono text-[#51475E] tabular-nums">
                            {item.checkedInAt ? formatClinicTime12h(item.checkedInAt) : '—'}
                          </td>
                          <td className="py-3 px-3.5 font-semibold text-[#58377C] tabular-nums whitespace-nowrap">
                            {formatClinicWindow(
                              item.estimatedConsultationStart,
                              item.estimatedConsultationEnd
                            )}
                          </td>
                          <td className="py-3 px-3.5 font-mono text-[#51475E] tabular-nums">
                            {item.estimatedWaitMinMinutes}–{item.estimatedWaitMaxMinutes}m
                          </td>
                          <td className="py-3 px-3.5">
                            <DashboardStatusBadge status={item.status} />
                          </td>
                          <td className="py-3 px-3.5 text-right whitespace-nowrap space-x-1.5">
                            {canViewPayments && (
                              <Link
                                to={`/admin/payments?appointmentId=${item.appointmentId}`}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[#EDE4F7] text-[#493461] rounded-lg hover:bg-[#DFD0F2]"
                              >
                                <CreditCard className="h-3 w-3" />
                                Pay
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() => noShowMutation.mutate(item.appointmentId)}
                              className="px-2 py-1 text-[11px] font-semibold border border-[#ECC891] bg-[#FDF1DF] text-[#9F681C] rounded-lg hover:bg-[#FAE5C5]"
                            >
                              No-Show
                            </button>
                            <button
                              type="button"
                              onClick={() => cancelMutation.mutate(item.appointmentId)}
                              className="px-2 py-1 text-[11px] font-semibold border border-[#F0B4BE] bg-[#FCE8EC] text-[#B53447] rounded-lg hover:bg-[#FAD7DE]"
                            >
                              Cancel
                            </button>
                          </td>
                        </tr>
                      ))}
                    </DashboardDataTable>
                  </div>
                )}
              </DashboardCard>
            )}

            {/* Pre-Arrival Check-In Section */}
            <DashboardCard
              title="Pre-Arrival Check-In Queue"
              subtitle="Online & scheduled patients awaiting front-desk arrival check-in"
              icon={<ClipboardCheck className="h-4 w-4" />}
            >
              <DashboardDataTable
                headers={['Token', 'Patient', 'Booked At', 'Est. Window', 'Wait', 'Status', 'Check-In']}
                isEmpty={queueData.preArrival.length === 0}
                emptyTitle="No pre-arrival tokens waiting"
                emptyDescription="Confirmed online bookings pending patient arrival appear here."
              >
                {queueData.preArrival.map((item) => (
                  <tr key={item.appointmentId}>
                    <td className="py-3 px-3.5 font-mono font-bold text-[#58377C]">
                      {item.tokenNumber}
                    </td>
                    <td className="py-3 px-3.5">
                      <div className="font-semibold text-[#292333]">{item.patientName}</div>
                      <div className="text-[11px] font-mono text-[#71677D]">{item.patientPhone}</div>
                    </td>
                    <td className="py-3 px-3.5 font-mono text-[#51475E]">
                      {item.bookedTimeLabel || formatClinicTime12h(item.bookedAt)}
                    </td>
                    <td className="py-3 px-3.5 font-semibold text-[#58377C] tabular-nums whitespace-nowrap">
                      {formatClinicWindow(
                        item.estimatedConsultationStart,
                        item.estimatedConsultationEnd
                      )}
                    </td>
                    <td className="py-3 px-3.5 font-mono text-[#51475E]">
                      {item.estimatedWaitMinMinutes}–{item.estimatedWaitMaxMinutes}m
                    </td>
                    <td className="py-3 px-3.5">
                      <DashboardStatusBadge status={item.status} />
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => checkInMutation.mutate(item.appointmentId)}
                        className="dashboard-btn-primary text-[11px] px-2.5 py-1.5 min-h-[32px]"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Check In</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => noShowMutation.mutate(item.appointmentId)}
                        className="px-2 py-1 text-[11px] font-semibold border border-[#E5DDED] rounded-lg hover:bg-[#FAF7FE]"
                      >
                        No-Show
                      </button>
                    </td>
                  </tr>
                ))}
              </DashboardDataTable>
            </DashboardCard>

            {/* Payments Panel (when permitted) */}
            {canViewPayments && (
              <DashboardCard
                title="Today's Payments & Receipts"
                subtitle="Collected consultation payments with instant receipt printing"
                icon={<CreditCard className="h-4 w-4" />}
                actions={
                  <Link
                    to="/admin/payments"
                    className="text-xs font-semibold text-[#7952A3] hover:underline"
                  >
                    Full Payments Ledger
                  </Link>
                }
              >
                {recentPaymentsQuery.isLoading ? (
                  <LoadingState label="Loading today's payment transactions..." />
                ) : (
                  <DashboardDataTable
                    headers={['Token', 'Patient', 'Doctor', 'Method', 'Amount', 'Status', 'Receipt']}
                    isEmpty={(recentPaymentsQuery.data || []).length === 0}
                    emptyTitle="No payments recorded for this date yet"
                  >
                    {(recentPaymentsQuery.data || []).slice(0, 8).map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 px-3.5 font-mono font-bold text-[#58377C]">
                          {p.token_number || '—'}
                        </td>
                        <td className="py-2.5 px-3.5 font-semibold text-[#292333]">
                          {p.patient_name}
                        </td>
                        <td className="py-2.5 px-3.5 text-[#51475E]">{p.doctor_name}</td>
                        <td className="py-2.5 px-3.5 font-mono text-[#51475E]">
                          {p.payment_method}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono font-bold text-[#292333]">
                          ₹{Number(p.amount_paid).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3.5">
                          <DashboardStatusBadge status={p.payment_status} />
                        </td>
                        <td className="py-2.5 px-3.5">
                          <button
                            type="button"
                            onClick={() => setReceiptId(p.receipt_id || p.id)}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-[#EDE4F7] text-[#493461] rounded-lg hover:bg-[#DFD0F2]"
                          >
                            {p.receipt_number || 'View'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </DashboardDataTable>
                )}
              </DashboardCard>
            )}
          </div>

          {/* Right Operational Rail (4/12): Quick Actions + Doctor Availability */}
          <div className="lg:col-span-4 space-y-5 min-w-0">
            <DashboardQuickActions
              title="Front-Desk Quick Actions"
              subtitle="One-click daily intake controls"
              actions={[
                {
                  label: 'Register Walk-in & Token',
                  description: 'Issue next sequential queue token',
                  icon: <UserPlus className="h-4 w-4" />,
                  onClick: () => {
                    setBookDocId(selectedDoctorId);
                    setBookDate(selectedDate);
                    setBookingModalErr(null);
                    setBookingModalNotice(null);
                    setShowBookingModal(true);
                  },
                  accent: 'primary',
                },
                {
                  label: 'Add Emergency Priority',
                  description: 'Audited urgent slot placement',
                  icon: <AlertOctagon className="h-4 w-4" />,
                  onClick: () => setShowEmergencyModal(true),
                },
                {
                  label: 'Check In Pre-Arrival',
                  description: 'View patients awaiting arrival',
                  icon: <UserCheck className="h-4 w-4" />,
                  onClick: () => setTab('checkin'),
                },
                {
                  label: 'Collect Payment',
                  description: 'Record fee & print receipt',
                  icon: <CreditCard className="h-4 w-4" />,
                  to: canViewPayments ? '/admin/payments' : '/reception?tab=payments',
                },
                {
                  label: 'Doctor Availability View',
                  description: 'Check consultation schedules & capacity',
                  icon: <Stethoscope className="h-4 w-4" />,
                  to: '/doctors',
                },
              ]}
            />

            {/* Doctor Availability Panel (Strictly View-Only Availability & Schedule Info) */}
            <DashboardCard
              title="Doctor Availability & Capacity"
              subtitle="Live specialist duty status"
              icon={<Stethoscope className="h-4 w-4" />}
            >
              <div className="space-y-2.5">
                {doctors.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDoctorId(doc.id)}
                    className={`w-full text-left p-3 rounded-2xl border transition-all flex items-center justify-between gap-2.5 ${
                      selectedDoctorId === doc.id
                        ? 'bg-[#EDE4F7]/65 border-[#A17ACD]'
                        : 'bg-[#FAF7FE] border-[#E5DDED] hover:border-[#CDB7E8]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#292333] truncate">
                        {doc.full_name}
                      </div>
                      <div className="text-[11px] text-[#71677D] truncate">
                        {doc.specialization} · Cap {doc.max_daily_capacity}/day
                      </div>
                    </div>
                    <DashboardAvailabilityBadge status={doc.availability_status} />
                  </button>
                ))}
              </div>
            </DashboardCard>
          </div>
        </div>
      ) : null}

      {/* Receptionist Profile Summary Tab */}
      {activeTab === 'profile' && user && (
        <DashboardCard
          title="Staff Session Profile"
          subtitle="Authenticated reception desk credentials"
          icon={<UserCheck className="h-4 w-4" />}
        >
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED]">
              <dt className="text-[#71677D]">Staff Name</dt>
              <dd className="font-bold text-[#292333] mt-1">{user.fullName}</dd>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED]">
              <dt className="text-[#71677D]">Email</dt>
              <dd className="font-mono text-[#292333] mt-1">{user.email}</dd>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#FAF7FE] border border-[#E5DDED]">
              <dt className="text-[#71677D]">Role</dt>
              <dd className="font-semibold text-[#58377C] mt-1">{user.role.replace(/_/g, ' ')}</dd>
            </div>
          </dl>
        </DashboardCard>
      )}

      {/* Reception / Walk-in Booking Modal */}
      <DashboardModal
        open={showBookingModal}
        onClose={() => {
          setShowBookingModal(false);
          setBookingModalErr(null);
          setBookingModalNotice(null);
        }}
        title="Reception / Walk-In Appointment Booking"
        subtitle="Automatic sequential token assignment integrated with online queue"
      >
        <div className="space-y-4">
          {bookingModalErr && <ErrorState message={bookingModalErr} />}
          {bookingModalNotice && (
            <div className="p-3 rounded-xl text-xs font-medium text-[#493461] bg-[#EDE4F7] border border-[#CDB7E8]">
              {bookingModalNotice}
            </div>
          )}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#292333]">1. Patient</label>
              <button
                type="button"
                onClick={() => setShowWalkInForm(!showWalkInForm)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#7952A3] hover:underline"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>{showWalkInForm ? 'Search Existing' : 'Register New Walk-In'}</span>
              </button>
            </div>

            {showWalkInForm ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-[#FAF7FE] border border-[#E5DDED] rounded-2xl p-3">
                <input
                  placeholder="Full Name *"
                  value={walkInForm.fullName}
                  onChange={(e) => setWalkInForm({ ...walkInForm, fullName: e.target.value })}
                  className="dashboard-input text-xs"
                />
                <input
                  placeholder="Phone *"
                  value={walkInForm.phone}
                  onChange={(e) => setWalkInForm({ ...walkInForm, phone: e.target.value })}
                  className="dashboard-input text-xs"
                />
                <div className="flex gap-2">
                  <input
                    placeholder="Email (optional)"
                    value={walkInForm.email}
                    onChange={(e) => setWalkInForm({ ...walkInForm, email: e.target.value })}
                    className="dashboard-input text-xs flex-1 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => createWalkInMutation.mutate()}
                    disabled={createWalkInMutation.isPending}
                    className="dashboard-btn-primary text-xs px-3"
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[#71677D] absolute left-3 top-3" />
                  <input
                    value={patientSearch}
                    onChange={(e) => setPatientSearch(e.target.value)}
                    placeholder="Search patient by name or phone..."
                    className="dashboard-input pl-9 text-xs"
                  />
                </div>
                <div className="max-h-36 overflow-y-auto border border-[#E5DDED] rounded-2xl divide-y divide-[#F1ECF7]">
                  {(patientsSearchQuery.data || []).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPatient(p)}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between ${
                        selectedPatient?.id === p.id
                          ? 'bg-[#EDE4F7] text-[#493461] font-semibold'
                          : 'hover:bg-[#FAF7FE]'
                      }`}
                    >
                      <span>{p.full_name}</span>
                      <span className="text-[#71677D] font-mono">{p.phone}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedPatient && (
              <div className="text-xs text-[#1D7F69] bg-[#DDF3EA] border border-[#A7DFC9] rounded-xl px-3 py-2">
                Selected Patient: <strong>{selectedPatient.full_name}</strong> ({selectedPatient.phone})
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#51475E] mb-1">Doctor</label>
              <select
                value={bookDocId}
                onChange={(e) => setBookDocId(e.target.value)}
                className="dashboard-input text-xs"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#51475E] mb-1">
                Consultation Type
              </label>
              <select
                value={bookCtId}
                onChange={(e) => setBookCtId(e.target.value)}
                className="dashboard-input text-xs"
              >
                {(activeBookDoc?.consultation_types || []).map((ct) => (
                  <option key={ct.id} value={ct.id}>
                    {ct.name} ({ct.estimatedDurationMinutes}m)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#51475E] mb-1">Date</label>
              <input
                type="date"
                value={bookDate}
                onChange={(e) => setBookDate(e.target.value)}
                className="dashboard-input text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#292333] mb-1.5">
              Live Queue Forecast
            </label>
            {bookAvailabilityQuery.isLoading ? (
              <LoadingState label="Checking live queue capacity..." />
            ) : !bookAvailabilityQuery.data?.isWorkingDay ||
              !bookAvailabilityQuery.data.isBookable ? (
              <p className="text-xs text-[#B53447]">
                {bookAvailabilityQuery.data?.reason ||
                  'Doctor unavailable for token booking on this date.'}
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-[#FAF7FE] border border-[#E5DDED] rounded-2xl p-3 text-xs">
                <div>
                  <div className="text-[10px] uppercase text-[#71677D]">Next Token</div>
                  <div className="font-mono font-bold text-[#58377C] text-sm">
                    {bookAvailabilityQuery.data.nextTokenNumberPreview}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#71677D]">Current Queue</div>
                  <div className="font-semibold text-[#292333]">
                    {bookAvailabilityQuery.data.activeQueueCount} waiting ·{' '}
                    {bookAvailabilityQuery.data.preArrivalCount} pre
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#71677D]">Est. Window</div>
                  <div className="font-mono font-semibold text-[#292333]">
                    {bookAvailabilityQuery.data.estimatedWindowLabel || 'Calculating'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#71677D]">Est. Wait</div>
                  <div className="font-semibold text-[#7952A3]">
                    {bookAvailabilityQuery.data.estimatedWaitMinMinutes}–
                    {bookAvailabilityQuery.data.estimatedWaitMaxMinutes} min
                  </div>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#51475E] mb-1">
              Reception Notes (Optional)
            </label>
            <input
              type="text"
              value={bookNotes}
              onChange={(e) => setBookNotes(e.target.value)}
              placeholder="Walk-in concern or front-desk remarks..."
              className="dashboard-input text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFE9F6]">
            <label className="inline-flex items-center gap-2 text-xs text-[#51475E]">
              <input
                type="checkbox"
                checked={markArrived}
                onChange={(e) => setMarkArrived(e.target.checked)}
              />
              <span>Walk-in: Mark as Arrived &amp; enter live queue</span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowBookingModal(false)}
                className="dashboard-btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  !selectedPatient ||
                  !bookAvailabilityQuery.data?.isBookable ||
                  receptionBookMutation.isPending
                }
                onClick={() => receptionBookMutation.mutate()}
                className="dashboard-btn-primary text-xs"
              >
                {receptionBookMutation.isPending
                  ? 'Issuing Token...'
                  : 'Issue Token & Add Booking'}
              </button>
            </div>
          </div>
        </div>
      </DashboardModal>

      {/* Emergency Entry Modal */}
      <DashboardModal
        open={showEmergencyModal}
        onClose={() => setShowEmergencyModal(false)}
        title="Add Emergency Priority Patient"
        subtitle="Creates an audited urgent entry inside the selected doctor's queue"
        maxWidth="max-w-md"
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-[#51475E] mb-1">Select Patient</label>
            <select
              value={emergPatientId}
              onChange={(e) => setEmergPatientId(e.target.value)}
              className="dashboard-input text-xs"
            >
              <option value="">Choose registered patient...</option>
              {(patientsSearchQuery.data || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name} ({p.phone})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#51475E] mb-1">Consultation Type</label>
            <select
              value={emergCtId}
              onChange={(e) => setEmergCtId(e.target.value)}
              className="dashboard-input text-xs"
            >
              {(activeBookDoc?.consultation_types || []).map((ct) => (
                <option key={ct.id} value={ct.id}>
                  {ct.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#51475E] mb-1">Priority Level</label>
            <select
              value={emergLevel}
              onChange={(e) => setEmergLevel(Number(e.target.value))}
              className="dashboard-input text-xs"
            >
              <option value={1}>Priority 1 — Urgent Review</option>
              <option value={2}>Priority 2 — Acute Reaction / Pain</option>
              <option value={3}>Priority 3 — Critical Immediate</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#51475E] mb-1">
              Clinical Reason for Priority *
            </label>
            <textarea
              rows={2}
              value={emergReason}
              onChange={(e) => setEmergReason(e.target.value)}
              placeholder="Document emergency classification reason for audit trail..."
              className="dashboard-input text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#EFE9F6]">
            <button
              type="button"
              onClick={() => setShowEmergencyModal(false)}
              className="dashboard-btn-secondary text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!emergPatientId || emergReason.trim().length < 3 || emergencyMutation.isPending}
              onClick={() => emergencyMutation.mutate()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#D95365] rounded-xl hover:bg-[#B53447] disabled:opacity-50"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>{emergencyMutation.isPending ? 'Dispatching...' : 'Dispatch Priority Token'}</span>
            </button>
          </div>
        </div>
      </DashboardModal>

      <ReceiptModal receiptOrTxId={receiptId} onClose={() => setReceiptId(null)} />
    </div>
  );
}
