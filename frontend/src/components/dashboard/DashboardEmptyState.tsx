import React from 'react';

export function DashboardEmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="border border-dashed border-[#D6C7E8] bg-[#FAF7FE] rounded-2xl py-8 px-4 text-center flex flex-col items-center justify-center">
      {icon && (
        <div className="h-10 w-10 rounded-2xl bg-[#EDE4F7] text-[#7952A3] flex items-center justify-center mb-2.5">
          {icon}
        </div>
      )}
      <p className="text-sm font-semibold text-[#292333]">{title}</p>
      {description && (
        <p className="text-xs text-[#71677D] mt-1 max-w-md mx-auto leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
