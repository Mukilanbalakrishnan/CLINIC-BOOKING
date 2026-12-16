import React from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DashboardCard } from './DashboardCard';

export interface QuickActionItem {
  label: string;
  description?: string;
  icon: React.ReactNode;
  to?: string;
  onClick?: () => void;
  accent?: 'primary' | 'soft';
}

export function DashboardQuickActions({
  title = 'Quick Actions',
  subtitle,
  actions,
}: {
  title?: string;
  subtitle?: string;
  actions: QuickActionItem[];
}) {
  return (
    <DashboardCard title={title} subtitle={subtitle}>
      <div className="space-y-2.5">
        {actions.map((item) => {
          const isPrimary = item.accent === 'primary';
          const content = (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isPrimary
                      ? 'bg-white/20 text-white'
                      : 'bg-[#EDE4F7] text-[#7952A3] border border-[#CDB7E8]/50'
                  }`}
                >
                  {item.icon}
                </span>
                <div className="min-w-0 text-left">
                  <div
                    className={`text-xs font-semibold truncate ${
                      isPrimary ? 'text-white' : 'text-[#292333]'
                    }`}
                  >
                    {item.label}
                  </div>
                  {item.description && (
                    <div
                      className={`text-[11px] truncate mt-0.5 ${
                        isPrimary ? 'text-white/80' : 'text-[#71677D]'
                      }`}
                    >
                      {item.description}
                    </div>
                  )}
                </div>
              </div>
              <ChevronRight
                className={`h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                  isPrimary ? 'text-white/85' : 'text-[#7952A3]'
                }`}
              />
            </>
          );

          const baseClass = `group w-full flex items-center justify-between gap-2.5 px-3.5 py-3 rounded-2xl border transition-all ${
            isPrimary
              ? 'bg-gradient-to-r from-[#7952A3] to-[#58377C] border-[#7952A3] shadow-[0_8px_18px_rgba(88,55,124,0.2)] hover:brightness-105'
              : 'bg-white border-[#E5DDED] hover:border-[#CDB7E8] hover:bg-[#FAF7FE]'
          }`;

          if (item.to) {
            return (
              <Link key={item.label} to={item.to} className={baseClass}>
                {content}
              </Link>
            );
          }

          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className={baseClass}
            >
              {content}
            </button>
          );
        })}
      </div>
    </DashboardCard>
  );
}
