const naira = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en-NG', { notation: 'compact', maximumFractionDigits: 1 });
const count = new Intl.NumberFormat('en-NG');

export const formatNaira = (amount: number) => naira.format(amount).replace('NGN', '₦').replace(/\s/g, '');
export const formatNairaCompact = (amount: number) => `₦${compact.format(amount)}`;
export const formatCount = (n: number) => count.format(n);

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });
const dateTimeFmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Africa/Lagos',
});

export const formatDate = (iso: string) => dateFmt.format(new Date(iso));
export const formatDateTime = (iso: string) => dateTimeFmt.format(new Date(iso));

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 0) {
    const d = Math.round(-s / 86400);
    return d <= 0 ? 'later today' : `in ${d}d`;
  }
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return formatDate(iso);
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

/** Whole hours from now until a date (negative once it has passed). */
export const hoursUntil = (iso: string, now = Date.now()) => Math.round((new Date(iso).getTime() - now) / 3_600_000);

const dayShortFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Lagos' });
const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });
/** "3 Dec" */
export const formatDayShort = (iso: string) => dayShortFmt.format(new Date(iso));
/** "Dec 2026" */
export const formatMonth = (iso: string) => monthFmt.format(new Date(iso));

/** True once the date has passed. */
export const isPast = (iso: string, now = Date.now()) => new Date(iso).getTime() <= now;
