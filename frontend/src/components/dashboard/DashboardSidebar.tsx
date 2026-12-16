import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  CreditCard,
  FileSpreadsheet,
  FileText,
  History,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Ticket,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import type { AuthUser, RoleName } from '../../types';

export interface DashboardNavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  section?: string;
}

function canViewModule(user: AuthUser | null, module: string): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN' || user.role === 'CLINIC_ADMIN') return true;
  return Boolean(user.permissions?.[module]?.view);
}

export function defaultRouteForRole(role: RoleName): string {
  switch (role) {
    case 'SUPER_ADMIN':
    case 'CLINIC_ADMIN':
      return '/admin';
    case 'RECEPTIONIST':
      return '/reception';
    case 'DOCTOR':
      return '/doctor';
    default:
      return '/my-appointments';
  }
}

function getProfileRoute(role?: RoleName): string {
  switch (role) {
    case 'DOCTOR':
      return '/doctor?tab=profile';
    case 'RECEPTIONIST':
      return '/reception?tab=profile';
    case 'CLINIC_ADMIN':
    case 'SUPER_ADMIN':
      return '/admin/settings';
    default:
      return '/profile';
  }
}

export function buildDashboardNavItems(user: AuthUser | null): DashboardNavItem[] {
  if (!user) return [];

  if (user.role === 'PATIENT') {
    return [
      { to: '/my-appointments', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, section: 'Patient Portal' },
      { to: '/my-appointments?tab=appointments', label: 'My Appointments', icon: <CalendarCheck className="h-4 w-4" />, section: 'Patient Portal' },
      { to: '/my-appointments?tab=tokens', label: 'My Tokens', icon: <Ticket className="h-4 w-4" />, section: 'Patient Portal' },
      { to: '/my-appointments?tab=prescriptions', label: 'Prescriptions', icon: <FileText className="h-4 w-4" />, section: 'Patient Portal' },
      { to: '/my-appointments?tab=reports', label: 'Reports', icon: <Activity className="h-4 w-4" />, section: 'Patient Portal' },
      { to: '/my-appointments?tab=history', label: 'Medical History', icon: <History className="h-4 w-4" />, section: 'Patient Portal' },
      { to: '/my-appointments?tab=payments', label: 'Payments', icon: <CreditCard className="h-4 w-4" />, section: 'Patient Portal' },
      { to: '/profile', label: 'Profile Settings', icon: <Settings className="h-4 w-4" />, section: 'Account' },
    ];
  }

  if (user.role === 'DOCTOR') {
    const items: DashboardNavItem[] = [
      { to: '/doctor', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, section: 'Clinical Workspace' },
      { to: '/doctor?tab=duty', label: 'Duty Management', icon: <Clock className="h-4 w-4" />, section: 'Clinical Workspace' },
      { to: '/doctor?tab=queue', label: 'Patient Queue', icon: <Users className="h-4 w-4" />, section: 'Clinical Workspace' },
      { to: '/doctor?tab=consultations', label: 'Consultations', icon: <Stethoscope className="h-4 w-4" />, section: 'Clinical Workspace' },
      { to: '/doctor?tab=records', label: 'Patient Records', icon: <UserCog className="h-4 w-4" />, section: 'Clinical Workspace' },
      { to: '/doctor?tab=prescriptions', label: 'Prescriptions', icon: <FileText className="h-4 w-4" />, section: 'Clinical Workspace' },
      { to: '/doctor?tab=schedule', label: 'Schedule', icon: <CalendarClock className="h-4 w-4" />, section: 'Clinical Workspace' },
      { to: '/doctor?tab=profile', label: 'Profile Settings', icon: <Settings className="h-4 w-4" />, section: 'Account' },
    ];

    if (canViewModule(user, 'notifications')) {
      items.push({
        to: '/admin/notifications',
        label: 'Notifications',
        icon: <Bell className="h-4 w-4" />,
        section: 'Clinic Modules',
      });
    }

    return items;
  }

  if (user.role === 'RECEPTIONIST') {
    const items: DashboardNavItem[] = [
      { to: '/reception', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, section: 'Front Desk' },
      { to: '/reception?tab=register', label: 'Patient Registration', icon: <UserPlus className="h-4 w-4" />, section: 'Front Desk' },
      { to: '/reception?tab=walkin', label: 'Walk-in Registration', icon: <CalendarPlus className="h-4 w-4" />, section: 'Front Desk' },
      {
        to: canViewModule(user, 'appointments') ? '/admin/appointments' : '/reception?tab=appointments',
        label: 'Appointments',
        icon: <CalendarCheck className="h-4 w-4" />,
        section: 'Front Desk',
      },
      { to: '/reception?tab=checkin', label: 'Patient Check-in', icon: <ClipboardCheck className="h-4 w-4" />, section: 'Front Desk' },
      { to: '/reception?tab=queue', label: 'Live Queue', icon: <ClipboardList className="h-4 w-4" />, section: 'Front Desk' },
      {
        to: canViewModule(user, 'payments') ? '/admin/payments' : '/reception?tab=payments',
        label: 'Payments',
        icon: <CreditCard className="h-4 w-4" />,
        section: 'Front Desk',
      },
      {
        to: canViewModule(user, 'patients') ? '/admin/patients' : '/reception?tab=patients',
        label: 'Patient Records',
        icon: <UserCog className="h-4 w-4" />,
        section: 'Clinic Access',
      },
      { to: '/doctors', label: 'Doctor Availability', icon: <Stethoscope className="h-4 w-4" />, section: 'Clinic Access' },
      {
        to: canViewModule(user, 'schedules') ? '/admin/schedules' : '/reception?tab=reports',
        label: 'Reports & Schedules',
        icon: <BarChart3 className="h-4 w-4" />,
        section: 'Clinic Access',
      },
      { to: '/reception?tab=profile', label: 'Profile Settings', icon: <Settings className="h-4 w-4" />, section: 'Account' },
    ];
    return items;
  }

  // CLINIC_ADMIN & SUPER_ADMIN
  return [
    { to: '/admin', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, section: 'Overview' },
    { to: '/admin/doctors', label: 'Doctors', icon: <Stethoscope className="h-4 w-4" />, section: 'Management' },
    { to: '/admin/staff', label: 'Staff Management', icon: <Users className="h-4 w-4" />, section: 'Management' },
    { to: '/admin/receptionists', label: 'Receptionists', icon: <UserCheck className="h-4 w-4" />, section: 'Management' },
    { to: '/admin/patients', label: 'Patients', icon: <UserCog className="h-4 w-4" />, section: 'Management' },
    { to: '/admin/appointments', label: 'Appointments', icon: <Ticket className="h-4 w-4" />, section: 'Operations' },
    { to: '/reception', label: 'Queue Monitoring', icon: <ClipboardList className="h-4 w-4" />, section: 'Operations' },
    { to: '/admin/treatments', label: 'Treatments', icon: <Activity className="h-4 w-4" />, section: 'Operations' },
    { to: '/admin/schedules', label: 'Doctor Schedules', icon: <CalendarClock className="h-4 w-4" />, section: 'Operations' },
    { to: '/admin/revenue', label: 'Revenue & Accounts', icon: <IndianRupee className="h-4 w-4" />, section: 'Finance & Reports' },
    { to: '/admin/payments', label: 'Payments', icon: <CreditCard className="h-4 w-4" />, section: 'Finance & Reports' },
    { to: '/admin/analytics', label: 'Reports & Analytics', icon: <BarChart3 className="h-4 w-4" />, section: 'Finance & Reports' },
    { to: '/admin/exports', label: 'Excel Exports', icon: <FileSpreadsheet className="h-4 w-4" />, section: 'Finance & Reports' },
    { to: '/admin/notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" />, section: 'Administration' },
    { to: '/admin/settings', label: 'Settings', icon: <Settings className="h-4 w-4" />, section: 'Administration' },
    { to: '/admin/roles', label: 'Roles & Permissions', icon: <ShieldCheck className="h-4 w-4" />, section: 'Administration' },
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: <ShieldAlert className="h-4 w-4" />, section: 'Administration' },
  ];
}

function isNavItemActive(itemTo: string, currentPath: string, currentSearch: string): boolean {
  const [targetPath, targetQuery] = itemTo.split('?');
  if (targetQuery) {
    return currentPath === targetPath && currentSearch === `?${targetQuery}`;
  }
  return currentPath === targetPath && !currentSearch;
}

function SidebarBotanicalDecor() {
  return (
    <svg
      viewBox="0 0 280 180"
      fill="none"
      className="dashboard-sidebar-botanical"
      aria-hidden="true"
    >
      <path
        d="M-10 180 C18 122, 66 86, 128 78 C98 118, 72 152, 42 180 Z"
        fill="rgba(205, 183, 232, 0.14)"
      />
      <path
        d="M52 185 C82 126, 134 94, 198 106 C154 136, 124 162, 100 185 Z"
        fill="rgba(161, 122, 205, 0.16)"
      />
      <path
        d="M150 185 C178 136, 224 108, 286 112 C250 146, 220 168, 194 185 Z"
        fill="rgba(205, 183, 232, 0.11)"
      />
    </svg>
  );
}

export function DashboardSidebar({
  user,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onLogout,
}: {
  user: AuthUser;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onLogout: () => Promise<void>;
}) {
  const location = useLocation();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const navItems = buildDashboardNavItems(user);
  const sections = Array.from(new Set(navItems.map((i) => i.section || 'Workspace')));
  const initials = user.fullName
    .split(' ')
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const renderSidebarBody = (isMobile: boolean) => {
    const isNarrow = collapsed && !isMobile;

    return (
      <>
        <SidebarBotanicalDecor />

        {/* Brand Header & Collapse Control */}
        <div className="relative z-10 px-4 pt-5 pb-4 flex items-center justify-between gap-2 border-b border-white/10">
          <Link
            to={defaultRouteForRole(user.role)}
            onClick={isMobile ? onCloseMobile : undefined}
            className="flex items-center gap-3 min-w-0"
          >
            <div className="h-9 w-9 shrink-0 rounded-2xl bg-gradient-to-br from-[#A17ACD] to-[#7952A3] border border-[#CDB7E8]/45 text-white flex items-center justify-center shadow-[0_4px_14px_rgba(161,122,205,0.3)]">
              <Plus className="h-4.5 w-4.5 stroke-[2.5]" />
            </div>
            {!isNarrow && (
              <div className="min-w-0 leading-tight">
                <div className="text-sm font-bold tracking-tight text-white truncate">DermCare</div>
                <div className="text-[10px] font-medium text-[#CDB7E8] tracking-wider uppercase truncate">
                  Clinical OS
                </div>
              </div>
            )}
          </Link>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#EDE4F7] hover:bg-white/15"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="h-7 w-7 rounded-lg bg-white/10 hover:bg-white/20 text-[#EDE4F7] flex items-center justify-center transition-colors shrink-0"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? (
                <ChevronRight className="h-3.5 w-3.5" />
              ) : (
                <ChevronLeft className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>

        {/* User Profile Compact Dropdown Card */}
        <div className="relative z-10 px-3.5 pt-3.5 pb-2">
          <div className="rounded-2xl bg-white/8 border border-white/12 p-2.5">
            <button
              type="button"
              onClick={() => setProfileMenuOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2.5 text-left"
              aria-expanded={profileMenuOpen}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-full bg-gradient-to-br from-[#CDB7E8] to-[#7952A3] text-white font-bold text-xs flex items-center justify-center shrink-0 border border-white/30">
                  {initials || 'DC'}
                </div>
                {!isNarrow && (
                  <div className="min-w-0 leading-tight">
                    <div className="text-xs font-semibold text-white truncate">{user.fullName}</div>
                    <div className="text-[10px] font-medium text-[#CDB7E8] uppercase tracking-wider truncate mt-0.5">
                      {user.role.replace(/_/g, ' ')}
                    </div>
                  </div>
                )}
              </div>
              {!isNarrow && (
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#CDB7E8] shrink-0 transition-transform ${
                    profileMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              )}
            </button>

            {profileMenuOpen && !isNarrow && (
              <div className="mt-2 pt-2 border-t border-white/12 space-y-1">
                <Link
                  to={getProfileRoute(user.role)}
                  onClick={() => {
                    setProfileMenuOpen(false);
                    if (isMobile) onCloseMobile();
                  }}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-medium text-[#EDE4F7] hover:bg-white/12"
                >
                  <Settings className="h-3.5 w-3.5 text-[#CDB7E8]" />
                  <span>Profile Settings</span>
                </Link>
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-medium text-[#FCE8EC] hover:bg-white/12"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Navigation Rail */}
        <nav
          className="relative z-10 flex-1 overflow-y-auto px-3 py-2 space-y-4"
          aria-label="Dashboard navigation"
        >
          {sections.map((section) => {
            const sectionItems = navItems.filter((item) => (item.section || 'Workspace') === section);
            if (sectionItems.length === 0) return null;
            return (
              <div key={section}>
                {!isNarrow && (
                  <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#CDB7E8]/75">
                    {section}
                  </div>
                )}
                <div className="space-y-1">
                  {sectionItems.map((item) => {
                    const active = isNavItemActive(item.to, location.pathname, location.search);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={isMobile ? onCloseMobile : undefined}
                        title={isNarrow ? item.label : undefined}
                        className={`dashboard-nav-item ${
                          active ? 'dashboard-nav-active' : ''
                        } ${isNarrow ? 'justify-center px-0' : ''}`}
                      >
                        <span className={`shrink-0 ${active ? 'text-white' : 'text-[#CDB7E8]'}`}>
                          {item.icon}
                        </span>
                        {!isNarrow && <span className="truncate">{item.label}</span>}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Pinned Sign Out Footer */}
        <div className="relative z-10 p-3.5 border-t border-white/12">
          <button
            type="button"
            onClick={onLogout}
            title={isNarrow ? 'Sign Out' : undefined}
            className={`w-full flex items-center ${
              isNarrow ? 'justify-center' : 'justify-between px-3.5'
            } py-2.5 min-h-[42px] text-xs font-semibold text-[#EDE4F7] bg-white/8 hover:bg-white/16 rounded-2xl border border-white/10 transition-colors`}
          >
            {!isNarrow && <span>Sign Out</span>}
            <LogOut className="h-4 w-4 text-[#CDB7E8]" />
          </button>
        </div>
      </>
    );
  };

  return (
    <>
      {/* Desktop Collapsible Purple Sidebar */}
      <aside
        className={`hidden lg:flex dashboard-sidebar ${
          collapsed ? 'dashboard-sidebar--collapsed' : ''
        }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Accessible Mobile Navigation Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Dashboard navigation drawer"
        >
          <div
            className="fixed inset-0 bg-[#1B1328]/55 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative w-72 max-w-[86vw] bg-gradient-to-b from-[#493461] via-[#302344] to-[#281D3B] text-white rounded-r-[28px] flex flex-col justify-between z-50 overflow-hidden shadow-2xl">
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
