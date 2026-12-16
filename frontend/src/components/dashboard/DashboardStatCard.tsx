import React from 'react';

export type StatTone = 'lavender' | 'plum' | 'mint' | 'amber' | 'rose' | 'neutral';

export function DashboardStatCard({
  label,
  value,
  subtext,
  icon,
  tone = 'lavender',
  trend,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  tone?: StatTone;
  trend?: string;
}) {
  const iconToneClass = {
    lavender: 'bg-[#EDE4F7] text-[#7952A3] border-[#CDB7E8]/55',
    plum: 'bg-[#E7DBF4] text-[#58377C] border-[#BFA4DE]/60',
    mint: 'bg-[#DDF3EA] text-[#279D83] border-[#A7DFC9]/70',
    amber: 'bg-[#FDF1DF] text-[#B87A24] border-[#ECC891]/70',
    rose: 'bg-[#FCE8EC] text-[#C44053] border-[#F0B4BE]/70',
    neutral: 'bg-[#F3EEF9] text-[#51475E] border-[#E5DDED]',
  }[tone];

  const valueToneClass = {
    lavender: 'text-[#292333]',
    plum: 'text-[#58377C]',
    mint: 'text-[#1D7F69]',
    amber: 'text-[#9F681C]',
    rose: 'text-[#B53447]',
    neutral: 'text-[#292333]',
  }[tone];

  return (
    <div className="dashboard-stat-card">
      <div className="flex items-start justify-between gap-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#71677D] leading-snug">
          {label}
        </span>
        {icon && (
          <span
            className={`h-9 w-9 rounded-2xl border flex items-center justify-center shrink-0 ${iconToneClass}`}
          >
            {icon}
          </span>
        )}
      </div>

      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <div
          className={`text-2xl sm:text-[28px] font-bold tabular-nums tracking-tight leading-none ${valueToneClass}`}
        >
          {value}
        </div>
        {trend && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#DDF3EA] text-[#279D83]">
            {trend}
          </span>
        )}
      </div>

      {subtext && (
        <p className="text-xs text-[#71677D] leading-snug pt-2 border-t border-[#F2ECF8]">
          {subtext}
        </p>
      )}
    </div>
  );
}
