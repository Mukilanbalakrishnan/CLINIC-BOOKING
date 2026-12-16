import React from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';

export function LoadingState({ label = 'Loading clinical data...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center py-12 text-[var(--dashboard-muted,#5B7D84)] gap-2.5 text-sm">
      <Loader2 className="h-4 w-4 animate-spin text-[var(--dashboard-primary,#105B5D)]" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="border border-[#F0B4BE] bg-[#FCE8EC] rounded-2xl p-4 flex items-start justify-between gap-3 text-sm text-[#99293B]">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#D95365]" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 text-xs font-semibold bg-white border border-[#F0B4BE] rounded-xl hover:bg-[#FDF4F6] shrink-0"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="border border-dashed border-[var(--dashboard-border,#D7E8ED)] bg-[var(--dashboard-background,#F8FAF7)]/60 rounded-2xl py-10 px-4 text-center">
      <p className="text-sm font-semibold text-[var(--dashboard-heading,#143D44)]">{title}</p>
      {description && (
        <p className="text-xs text-[var(--dashboard-muted,#5B7D84)] mt-1 max-w-md mx-auto">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
