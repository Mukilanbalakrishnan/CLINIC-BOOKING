import React, { useEffect, useState } from 'react';
import { getClinicSocket } from '../../lib/socket';
import type { AuthUser } from '../../types';
import { DashboardHeader } from './DashboardHeader';
import { DashboardSidebar } from './DashboardSidebar';

export function DashboardLayout({
  user,
  onLogout,
  children,
}: {
  user: AuthUser;
  onLogout: () => Promise<void>;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const socketConnected = Boolean(getClinicSocket()?.connected);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="dashboard-shell">
      <DashboardSidebar
        user={user}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onLogout={onLogout}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <DashboardHeader
          user={user}
          socketConnected={socketConnected}
          mobileOpen={mobileOpen}
          onToggleMobile={() => setMobileOpen((v) => !v)}
        />

        <main className="flex-1 max-w-[1760px] w-full mx-auto p-3 sm:p-5 lg:p-7 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {children}
        </main>
      </div>
    </div>
  );
}
