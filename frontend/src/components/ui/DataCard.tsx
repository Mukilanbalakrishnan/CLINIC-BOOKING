import React from 'react';

export function KpiCard({
  label,
  value,
  subtext,
  icon,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  tone?: 'neutral' | 'teal' | 'amber' | 'rose' | 'emerald' | 'lavender' | 'plum' | 'mint';
}) {
  const normalizedTone =
    tone === 'teal'
      ? 'lavender'
      : tone === 'emerald'
        ? 'mint'
        : tone === 'neutral'
          ? 'plum'
          : tone;

  const toneAccent = {
    plum: 'text-[#292333]',
    lavender: 'text-[#58377C]',
    amber: 'text-[#9F681C]',
    rose: 'text-[#B53447]',
    mint: 'text-[#1D7F69]',
  }[normalizedTone];

  const dotTone = {
    plum: 'bg-[#A17ACD]',
    lavender: 'bg-[#7952A3]',
    amber: 'bg-[#D99A42]',
    rose: 'bg-[#D95365]',
    mint: 'bg-[#279D83]',
  }[normalizedTone];

  const iconBg = {
    plum: 'bg-[#F3EEF9] text-[#58377C] border-[#E5DDED]',
    lavender: 'bg-[#EDE4F7] text-[#7952A3] border-[#CDB7E8]/60',
    amber: 'bg-[#FDF1DF] text-[#9F681C] border-[#ECC891]/70',
    rose: 'bg-[#FCE8EC] text-[#B53447] border-[#F0B4BE]/70',
    mint: 'bg-[#DDF3EA] text-[#279D83] border-[#A7DFC9]/70',
  }[normalizedTone];

  return (
    <div className="dashboard-stat-card">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#71677D]">
          <span className={`h-1.5 w-1.5 rounded-full ${dotTone}`} />
          {label}
        </span>
        {icon && (
          <span
            className={`h-9 w-9 rounded-2xl border flex items-center justify-center shrink-0 ${iconBg}`}
          >
            {icon}
          </span>
        )}
      </div>
      <div
        className={`text-2xl sm:text-[28px] font-bold tabular-nums tracking-tight leading-none ${toneAccent}`}
      >
        {value}
      </div>
      {subtext && (
        <p className="text-xs text-[#71677D] leading-snug pt-2 border-t border-[#F2ECF8]">
          {subtext}
        </p>
      )}
    </div>
  );
}

export function SectionCard({
  title,
  subtitle,
  actions,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`bg-[linear-gradient(145deg,#FFFFFF,#F9F6FC)] border border-[var(--dashboard-border,#D7E8ED)] rounded-[20px] overflow-hidden shadow-[var(--dashboard-shadow,0_6px_24px_-12px_rgba(20,61,68,0.08))] ${className}`}
    >
      {(title || actions) && (
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--dashboard-border,#EBF3F5)] flex flex-wrap items-center justify-between gap-3 bg-white/80">
          <div className="min-w-0">
            {title && (
              <h2 className="text-[15px] font-bold text-[var(--dashboard-heading,#143D44)] tracking-tight">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-[var(--dashboard-muted,#5B7D84)] mt-0.5">{subtitle}</p>
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-5 sm:p-6">{children}</div>
    </section>
  );
}
