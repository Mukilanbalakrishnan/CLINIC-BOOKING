import React from 'react';

export function DashboardSectionHeader({
  title,
  subtitle,
  icon,
  actions,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 mb-4 border-b border-[#EFE9F6]">
      <div className="flex items-center gap-2.5 min-w-0">
        {icon && (
          <span className="h-8 w-8 rounded-xl bg-[#EDE4F7] border border-[#CDB7E8]/60 text-[#7952A3] flex items-center justify-center shrink-0">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold text-[#292333] tracking-tight truncate">{title}</h2>
          {subtitle && <p className="text-xs text-[#71677D] mt-0.5 truncate">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function DashboardCard({
  title,
  subtitle,
  icon,
  actions,
  interactive = false,
  className = '',
  children,
}: {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  interactive?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`dashboard-card ${interactive ? 'dashboard-card--interactive' : ''} ${className}`}
    >
      {(title || actions) && (
        <DashboardSectionHeader
          title={title || ''}
          subtitle={subtitle}
          icon={icon}
          actions={actions}
        />
      )}
      {children}
    </section>
  );
}
