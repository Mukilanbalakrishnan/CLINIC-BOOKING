import { useState } from 'react';
import { Calendar, Menu, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { AuthUser, RoleName } from '../../types';
import { DashboardNotificationPanel } from './DashboardNotificationPanel';

function roleSubtitle(role: RoleName): string {
  switch (role) {
    case 'PATIENT':
      return 'Track appointments, live queue tokens, prescriptions, and payments.';
    case 'DOCTOR':
      return 'Manage duty availability, patient queue flow, and digital prescriptions.';
    case 'RECEPTIONIST':
      return 'Coordinating unified token intake, patient check-ins, and collections.';
    case 'CLINIC_ADMIN':
    case 'SUPER_ADMIN':
      return 'Overseeing clinic operations, staff performance, and verified revenue.';
    default:
      return 'DermCare Clinical Workspace';
  }
}

export function DashboardHeader({
  user,
  socketConnected,
  mobileOpen,
  onToggleMobile,
}: {
  user: AuthUser;
  socketConnected: boolean;
  mobileOpen: boolean;
  onToggleMobile: () => void;
}) {
  const [todayFormatted] = useState(() =>
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date())
  );

  const initials = user.fullName
    .split(' ')
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const profileTo =
    user.role === 'PATIENT'
      ? '/profile'
      : user.role === 'DOCTOR'
        ? '/doctor?tab=profile'
        : user.role === 'RECEPTIONIST'
          ? '/reception?tab=profile'
          : '/admin/settings';

  return (
    <header className="dashboard-header">
      <div className="max-w-[1760px] mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          <button
            type="button"
            onClick={onToggleMobile}
            className="lg:hidden min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-white border border-[#E5DDED] text-[#58377C] hover:bg-[#EDE4F7] shadow-2xs shrink-0"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-[#292333] truncate">
              Welcome back, {user.fullName}
            </div>
            <div className="text-[11px] text-[#71677D] hidden sm:block truncate">
              {roleSubtitle(user.role)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E5DDED] text-[11px] font-medium text-[#51475E] shadow-[0_2px_8px_rgba(73,52,97,0.04)]">
            <Calendar className="h-3.5 w-3.5 text-[#7952A3]" aria-hidden="true" />
            <span>{todayFormatted}</span>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E5DDED] text-[11px] font-semibold text-[#58377C] shadow-[0_2px_8px_rgba(73,52,97,0.04)]">
            <span
              className={`h-2 w-2 rounded-full ${
                socketConnected ? 'bg-[#279D83] animate-pulse' : 'bg-[#D99A42]'
              }`}
            />
            <span>{socketConnected ? 'Live Sync' : 'Sync Ready'}</span>
          </div>

          <DashboardNotificationPanel />

          <Link
            to={profileTo}
            className="hidden min-[380px]:flex items-center gap-2 bg-white border border-[#E5DDED] hover:border-[#CDB7E8] rounded-full pl-1.5 pr-1.5 md:pr-3 py-1 shadow-[0_2px_8px_rgba(73,52,97,0.04)] transition-colors"
            title="Profile Settings"
          >
            <div className="h-7 w-7 shrink-0 rounded-full bg-gradient-to-br from-[#7952A3] to-[#493461] text-white flex items-center justify-center text-[11px] font-bold">
              {initials || 'DC'}
            </div>
            <div className="text-left hidden md:block leading-tight">
              <div className="text-xs font-semibold text-[#292333] max-w-[120px] truncate">
                {user.fullName}
              </div>
              <div className="text-[10px] font-medium text-[#71677D] uppercase tracking-wider">
                {user.role.replace(/_/g, ' ')}
              </div>
            </div>
          </Link>
        </div>
      </div>
    </header>
  );
}
