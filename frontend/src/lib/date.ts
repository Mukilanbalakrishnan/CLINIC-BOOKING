export const CLINIC_TIMEZONE = 'Asia/Kolkata';

export function getTodayDateStr(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function getDaysAgoDateStr(days: number): string {
  return getTodayDateStr(new Date(Date.now() - days * 24 * 60 * 60 * 1000));
}

export function formatClinicTime12h(input: string | Date | null | undefined): string {
  if (!input) return '—';

  if (typeof input === 'string' && /^\d{2}:\d{2}(:\d{2})?$/.test(input)) {
    const [hh, mm] = input.split(':').map(Number);
    const d = new Date(`2026-01-01T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:30`);
    return new Intl.DateTimeFormat('en-US', {
      timeZone: CLINIC_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  }

  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return String(input);

  return new Intl.DateTimeFormat('en-US', {
    timeZone: CLINIC_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function formatClinicWindow(startIso: string, endIso: string): string {
  return `${formatClinicTime12h(startIso)} – ${formatClinicTime12h(endIso)}`;
}

export function formatDateTimeIST(input: string | Date | null | undefined): string {
  if (!input) return '—';
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return String(input);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: CLINIC_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}
