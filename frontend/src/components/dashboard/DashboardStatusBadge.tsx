import type { AppointmentStatus, DoctorAvailabilityStatus } from '../../types';

const STATUS_MAP: Record<AppointmentStatus, string> = {
  BOOKED: 'bg-[#EDE4F7] text-[#58377C] ring-[#CDB7E8]/80',
  CONFIRMED: 'bg-[#EDE4F7] text-[#58377C] ring-[#CDB7E8]/80',
  ARRIVED: 'bg-[#FDF1DF] text-[#9F681C] ring-[#ECC891]/80',
  WAITING: 'bg-[#FDF1DF] text-[#9F681C] ring-[#ECC891]/80',
  CALLED: 'bg-[#E5D7F6] text-[#493461] ring-[#A17ACD]/60',
  IN_CONSULTATION: 'bg-[#DDF3EA] text-[#1D7F69] ring-[#279D83]/30',
  COMPLETED: 'bg-[#DDF3EA] text-[#1D7F69] ring-[#279D83]/30',
  CANCELLED: 'bg-[#FCE8EC] text-[#B53447] ring-[#D95365]/30',
  NO_SHOW: 'bg-[#FCE8EC] text-[#B53447] ring-[#D95365]/30',
  RESCHEDULED: 'bg-[#F3EEF9] text-[#71677D] ring-[#E5DDED]',
};

const AVAILABILITY_MAP: Record<DoctorAvailabilityStatus, string> = {
  AVAILABLE: 'bg-[#DDF3EA] text-[#1D7F69] ring-[#279D83]/30',
  PAUSED: 'bg-[#FDF1DF] text-[#9F681C] ring-[#ECC891]/80',
  ON_BREAK: 'bg-[#FDF1DF] text-[#9F681C] ring-[#ECC891]/80',
  OFFLINE: 'bg-[#F3EEF9] text-[#71677D] ring-[#E5DDED]',
};

export function DashboardStatusBadge({ status }: { status: AppointmentStatus | string }) {
  const style =
    STATUS_MAP[status as AppointmentStatus] ||
    'bg-[#F3EEF9] text-[#51475E] ring-[#E5DDED]';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset rounded-full whitespace-nowrap ${style}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function DashboardAvailabilityBadge({
  status,
}: {
  status: DoctorAvailabilityStatus | string;
}) {
  const style =
    AVAILABILITY_MAP[status as DoctorAvailabilityStatus] ||
    'bg-[#F3EEF9] text-[#51475E] ring-[#E5DDED]';
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset rounded-full whitespace-nowrap ${style}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === 'AVAILABLE'
            ? 'bg-[#279D83]'
            : status === 'OFFLINE'
              ? 'bg-[#71677D]'
              : 'bg-[#D99A42]'
        }`}
      />
      {status.replace(/_/g, ' ')}
    </span>
  );
}
