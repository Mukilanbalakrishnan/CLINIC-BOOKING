import React from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';

export function TableToolbar({
  search,
  onSearchChange,
  searchPlaceholder = 'Search...',
  children,
}: {
  search?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
      {onSearchChange !== undefined && (
        <div className="relative w-full min-w-0 sm:flex-1 sm:min-w-[220px] sm:max-w-sm">
          <Search className="h-4 w-4 text-[#71677D] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search ?? ''}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#DED3EB] rounded-xl text-[#292333] focus:outline-none focus:border-[#7952A3]"
          />
        </div>
      )}
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function PaginationBar({
  page,
  limit,
  total,
  onPageChange,
}: {
  page: number;
  limit: number;
  total: number;
  onPageChange: (nextPage: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3.5 mt-3.5 border-t border-[#EFE9F6] text-xs text-[#71677D]">
      <span className="tabular-nums">
        Showing <strong className="text-[#292333]">{start}</strong>–
        <strong className="text-[#292333]">{end}</strong> of{' '}
        <strong className="text-[#292333]">{total}</strong> records
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] border border-[#E5DDED] rounded-xl bg-white text-[#51475E] hover:bg-[#F5F1FA] disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </button>
        <span className="px-2 tabular-nums font-semibold text-[#292333]">
          Page {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] border border-[#E5DDED] rounded-xl bg-white text-[#51475E] hover:bg-[#F5F1FA] disabled:opacity-40"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
