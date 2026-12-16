export interface BarSeriesItem {
  label: string;
  value: number;
  secondaryValue?: number;
  hint?: string;
}

export function HorizontalBarChart({
  items,
  valuePrefix = '',
  valueSuffix = '',
  barColor = 'bg-[#7952A3]',
  secondaryColor = 'bg-[#CDB7E8]',
  primaryLabel = 'Value',
  secondaryLabel,
  emptyText = 'No chart data for selected range.',
}: {
  items: BarSeriesItem[];
  valuePrefix?: string;
  valueSuffix?: string;
  barColor?: string;
  secondaryColor?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  emptyText?: string;
}) {
  if (items.length === 0) {
    return <p className="text-xs text-slate-500 py-4">{emptyText}</p>;
  }

  const maxVal = Math.max(
    1,
    ...items.map((i) => Math.max(i.value, i.secondaryValue ?? 0))
  );

  return (
    <div className="space-y-3">
      {secondaryLabel && (
        <div className="flex items-center gap-4 text-[11px] text-slate-600 pb-1">
          <span className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-xs ${barColor}`} />
            {primaryLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-xs ${secondaryColor}`} />
            {secondaryLabel}
          </span>
        </div>
      )}
      {items.map((item) => {
        const pct = Math.max(2, Math.round((item.value / maxVal) * 100));
        const secPct =
          item.secondaryValue !== undefined
            ? Math.max(2, Math.round((item.secondaryValue / maxVal) * 100))
            : null;
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-800 truncate">{item.label}</span>
              <span className="font-mono text-slate-700 tabular-nums shrink-0">
                {valuePrefix}
                {item.value.toLocaleString('en-IN')}
                {valueSuffix}
                {item.secondaryValue !== undefined &&
                  ` / ${valuePrefix}${item.secondaryValue.toLocaleString('en-IN')}${valueSuffix}`}
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full ${barColor} rounded-full transition-all`}
                style={{ width: `${item.value === 0 ? 0 : pct}%` }}
              />
            </div>
            {secPct !== null && (
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full ${secondaryColor} rounded-full transition-all`}
                  style={{ width: `${item.secondaryValue === 0 ? 0 : secPct}%` }}
                />
              </div>
            )}
            {item.hint && <p className="text-[11px] text-slate-500">{item.hint}</p>}
          </div>
        );
      })}
    </div>
  );
}
