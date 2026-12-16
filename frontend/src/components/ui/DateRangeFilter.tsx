import { getDaysAgoDateStr, getTodayDateStr } from '../../lib/date';

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'custom';

const PRESET_OPTIONS: Array<{ id: DatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This Week' },
  { id: 'last_week', label: 'Last Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'custom', label: 'Custom' },
];

export function computePresetDates(preset: DatePreset): { from: string; to: string } {
  const today = getTodayDateStr();
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'yesterday') {
    const y = getDaysAgoDateStr(1);
    return { from: y, to: y };
  }
  const [yr, mo, dy] = today.split('-').map(Number);
  const dow = new Date(Date.UTC(yr, mo - 1, dy)).getUTCDay();
  const offsetMon = dow === 0 ? -6 : 1 - dow;
  const toIso = (dt: Date) => dt.toISOString().slice(0, 10);

  if (preset === 'this_week') {
    const mon = new Date(Date.UTC(yr, mo - 1, dy + offsetMon));
    return { from: toIso(mon), to: today };
  }
  if (preset === 'last_week') {
    const lastMon = new Date(Date.UTC(yr, mo - 1, dy + offsetMon - 7));
    const lastSun = new Date(Date.UTC(yr, mo - 1, dy + offsetMon - 1));
    return { from: toIso(lastMon), to: toIso(lastSun) };
  }
  if (preset === 'this_month') {
    return { from: `${today.slice(0, 7)}-01`, to: today };
  }
  if (preset === 'last_month') {
    const first = new Date(Date.UTC(yr, mo - 2, 1));
    const last = new Date(Date.UTC(yr, mo - 1, 0));
    return { from: toIso(first), to: toIso(last) };
  }
  return { from: today, to: today };
}

export function DateRangeFilter({
  preset,
  fromDate,
  toDate,
  onPresetChange,
  onFromChange,
  onToChange,
}: {
  preset: DatePreset;
  fromDate: string;
  toDate: string;
  onPresetChange: (p: DatePreset) => void;
  onFromChange: (d: string) => void;
  onToChange: (d: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex flex-wrap rounded-xl border border-[#E5DDED] bg-white p-0.5 shadow-2xs">
        {PRESET_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onPresetChange(opt.id)}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors ${
              preset === opt.id
                ? 'bg-[#7952A3] text-white'
                : 'text-[#51475E] hover:bg-[#EDE4F7]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs w-full sm:w-auto">
        <input
          type="date"
          value={fromDate}
          onChange={(e) => {
            onPresetChange('custom');
            onFromChange(e.target.value);
          }}
          className="flex-1 min-w-[120px] sm:flex-initial px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
        />
        <span className="text-slate-400">to</span>
        <input
          type="date"
          value={toDate}
          onChange={(e) => {
            onPresetChange('custom');
            onToChange(e.target.value);
          }}
          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
        />
      </div>
    </div>
  );
}
