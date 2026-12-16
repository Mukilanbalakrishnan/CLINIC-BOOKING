import { useQuery } from '@tanstack/react-query';
import { Bell, CheckCircle2, Clock, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { api } from '../../lib/api';
import { formatDateTimeIST, getTodayDateStr } from '../../lib/date';

interface NotificationRow {
  id: string;
  notification_type: string;
  subject: string | null;
  message: string;
  delivery_status: string;
  channel: string;
  created_at: string;
  patient_name?: string;
}

export function DashboardNotificationPanel() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [today] = useState(getTodayDateStr);
  const panelRef = useRef<HTMLDivElement>(null);

  const notifQuery = useQuery({
    queryKey: ['dashboard-notifications', user?.id],
    enabled: Boolean(user),
    queryFn: async () =>
      (await api.get<{ data: NotificationRow[] }>('/notifications', { params: { limit: 15 } })).data
        .data,
    refetchInterval: 45000,
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const items = notifQuery.data || [];
  const todayCount = items.filter((n) => {
    if (!n.created_at) return false;
    return n.created_at.slice(0, 10) === today;
  }).length;

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="relative h-10 w-10 rounded-full bg-white border border-[#E5DDED] text-[#58377C] hover:bg-[#EDE4F7] flex items-center justify-center shadow-[0_3px_10px_rgba(73,52,97,0.06)] transition-colors"
        aria-label="Open notifications"
        aria-expanded={open}
      >
        <Bell className="h-4 w-4" />
        {todayCount > 0 && (
          <span
            className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#7952A3] text-white text-[10px] font-bold flex items-center justify-center border-2 border-[#F5F1FA]"
            aria-label={`${todayCount} clinic updates today`}
          >
            {todayCount > 9 ? '9+' : todayCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed sm:absolute right-2.5 sm:right-0 left-2.5 sm:left-auto top-16 sm:top-12 sm:w-96 bg-white border border-[#E5DDED] rounded-2xl shadow-[0_20px_48px_-14px_rgba(48,35,68,0.28)] z-50 overflow-hidden"
          role="dialog"
          aria-label="Clinic notifications"
        >
          <div className="px-4 py-3 border-b border-[#EFE9F6] bg-[#FAF7FE] flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[#292333]">Clinic Notifications</div>
              <div className="text-[11px] text-[#71677D]">
                {items.length} recent dispatch{items.length === 1 ? '' : 'es'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-[#71677D] hover:bg-[#EDE4F7]"
              aria-label="Close notifications"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[#F3EEF9]">
            {notifQuery.isLoading ? (
              <div className="p-4 text-xs text-[#71677D] text-center">Loading alerts...</div>
            ) : items.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#71677D]">
                No notifications recorded yet.
              </div>
            ) : (
              items.map((n) => (
                <div key={n.id} className="p-3.5 hover:bg-[#FAF7FE] transition-colors space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-[#292333] leading-snug">
                      {n.subject || n.notification_type.replace(/_/g, ' ')}
                    </span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#DDF3EA] text-[#279D83] shrink-0">
                      <CheckCircle2 className="h-2.5 w-2.5" />
                      {n.delivery_status}
                    </span>
                  </div>
                  <p className="text-xs text-[#51475E] leading-relaxed">{n.message}</p>
                  <div className="flex items-center justify-between text-[10px] text-[#71677D] font-mono pt-0.5">
                    <span>{n.patient_name || n.channel}</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-2.5 w-2.5" />
                      {formatDateTimeIST(n.created_at)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
