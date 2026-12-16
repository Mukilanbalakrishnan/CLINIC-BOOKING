import React from 'react';
import { DashboardEmptyState } from './DashboardEmptyState';

export function DashboardDataTable({
  headers,
  isEmpty = false,
  emptyTitle = 'No records available',
  emptyDescription,
  children,
}: {
  headers: string[];
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  children: React.ReactNode;
}) {
  if (isEmpty) {
    return <DashboardEmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-[#E5DDED] bg-white">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr>
            {headers.map((header) => (
              <th
                key={header}
                className="py-3 px-4 font-semibold uppercase tracking-[0.06em] text-[11px] text-[#51475E] bg-[#F6F1FB] border-b border-[#E5DDED] whitespace-nowrap"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F1ECF7]">{children}</tbody>
      </table>
    </div>
  );
}
