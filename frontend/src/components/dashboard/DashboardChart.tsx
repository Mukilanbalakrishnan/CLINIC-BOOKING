import { HorizontalBarChart, type BarSeriesItem } from '../ui/AnalyticsChart';

export function DashboardChart({
  items,
  valuePrefix = '',
  valueSuffix = '',
  primaryLabel = 'Actual',
  secondaryLabel,
  emptyText = 'No analytics records for selected range.',
}: {
  items: BarSeriesItem[];
  valuePrefix?: string;
  valueSuffix?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  emptyText?: string;
}) {
  return (
    <HorizontalBarChart
      items={items}
      valuePrefix={valuePrefix}
      valueSuffix={valueSuffix}
      barColor="bg-[#7952A3]"
      secondaryColor="bg-[#CDB7E8]"
      primaryLabel={primaryLabel}
      secondaryLabel={secondaryLabel}
      emptyText={emptyText}
    />
  );
}

export interface TrendBarItem {
  label: string;
  value: number;
  subLabel?: string;
}

export function DashboardVerticalTrendChart({
  items,
  valuePrefix = '₹',
  emptyText = 'No collections recorded in this range.',
}: {
  items: TrendBarItem[];
  valuePrefix?: string;
  emptyText?: string;
}) {
  if (items.length === 0) {
    return <p className="text-xs text-[#71677D] py-6 text-center">{emptyText}</p>;
  }

  const maxVal = Math.max(1, ...items.map((i) => i.value));

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-2 sm:gap-3 h-44 pt-4 px-2 overflow-x-auto">
        {items.map((item) => {
          const pct = item.value === 0 ? 4 : Math.max(8, Math.round((item.value / maxVal) * 100));
          return (
            <div
              key={item.label}
              className="flex-1 min-w-[44px] flex flex-col items-center justify-end gap-1.5 h-full group"
            >
              <span className="text-[10px] font-mono font-semibold text-[#58377C] opacity-85 group-hover:opacity-100 tabular-nums whitespace-nowrap">
                {valuePrefix}
                {item.value.toLocaleString('en-IN')}
              </span>
              <div className="w-full max-w-[38px] flex-1 flex items-end bg-[#F4EFFA] rounded-t-xl overflow-hidden border border-[#E5DDED]/60">
                <div
                  className="w-full rounded-t-xl transition-all duration-300"
                  style={{
                    height: `${pct}%`,
                    background: 'linear-gradient(180deg, #A17ACD 0%, #7952A3 65%, #58377C 100%)',
                  }}
                />
              </div>
              <span className="text-[10px] font-mono text-[#71677D] truncate max-w-full">
                {item.label}
              </span>
              {item.subLabel && (
                <span className="text-[10px] text-[#71677D]/80 truncate max-w-full">
                  {item.subLabel}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
