import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-2xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B1328]/55 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`bg-white border border-[#E5DDED] rounded-3xl shadow-[0_24px_60px_-16px_rgba(48,35,68,0.35)] w-full ${maxWidth} max-h-[92dvh] flex flex-col overflow-hidden`}
      >
        <div className="px-4 sm:px-6 py-4 border-b border-[#EFE9F6] flex items-start justify-between gap-3 bg-[#FAF7FE]">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[#292333]">{title}</h2>
            {subtitle && <p className="text-xs text-[#71677D] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#71677D] hover:text-[#292333] hover:bg-[#EDE4F7] shrink-0 transition-colors"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}
