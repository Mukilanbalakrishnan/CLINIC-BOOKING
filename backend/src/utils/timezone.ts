export const CLINIC_TIMEZONE = 'Asia/Kolkata';

export function getClinicDateStr(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function toKolkataDate(dateStr: string, timeStr: string): Date {
  const hhmm = timeStr.slice(0, 5);
  return new Date(`${dateStr}T${hhmm}:00+05:30`);
}

export function formatKolkataTime12h(input: Date | string): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: CLINIC_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function getKolkataTimeHHmm(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: CLINIC_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatKolkataWindow(start: Date, end: Date): string {
  return `${formatKolkataTime12h(start)} – ${formatKolkataTime12h(end)}`;
}

function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function resolveDatePresetRange(params: {
  preset?: string;
  from?: string;
  to?: string;
}): { from: string; to: string; preset: string } {
  const today = getClinicDateStr();
  const preset = params.preset || (params.from || params.to ? 'custom' : 'today');

  if (params.from && params.to && preset === 'custom') {
    return { from: params.from, to: params.to, preset: 'custom' };
  }

  switch (preset) {
    case 'yesterday': {
      const y = addDaysToDateStr(today, -1);
      return { from: y, to: y, preset };
    }
    case 'this_week': {
      const [y, m, d] = today.split('-').map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const offsetToMon = dow === 0 ? -6 : 1 - dow;
      return { from: addDaysToDateStr(today, offsetToMon), to: today, preset };
    }
    case 'last_week': {
      const [y, m, d] = today.split('-').map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const offsetToMon = dow === 0 ? -6 : 1 - dow;
      const thisMon = addDaysToDateStr(today, offsetToMon);
      return { from: addDaysToDateStr(thisMon, -7), to: addDaysToDateStr(thisMon, -1), preset };
    }
    case 'this_month': {
      return { from: `${today.slice(0, 7)}-01`, to: today, preset };
    }
    case 'last_month': {
      const [y, m] = today.split('-').map(Number);
      const firstPrev = new Date(Date.UTC(y, m - 2, 1));
      const lastPrev = new Date(Date.UTC(y, m - 1, 0));
      return {
        from: firstPrev.toISOString().slice(0, 10),
        to: lastPrev.toISOString().slice(0, 10),
        preset,
      };
    }
    case 'today':
      return { from: today, to: today, preset };
    default:
      return {
        from: params.from || today,
        to: params.to || today,
        preset: params.preset || 'custom',
      };
  }
}
