import 'server-only';
import { cache } from 'react';
import { unstable_rethrow } from 'next/navigation';
import type { AuditEntry } from '../types';
import { adminFetch, apiRequest } from './client';
import { fromNaira } from './money';
import { list, n, obj, pickKobo, pickNum, pickStr, s, type Raw } from './raw';

// Dashboard data: GET /admin/v1/overview and GET /admin/v1/attention (guide §4.2).

export type OverviewRange = '7' | '30' | '90' | '365' | 'custom';
export type OverviewFilter = { range?: OverviewRange; from?: string; to?: string; city?: string; category?: string; metric?: 'revenue' | 'tickets' };

/**
 * Counts of things waiting for staff. Same keys as the sidebar badges. `payouts` is failed plus held;
 * the overview also splits it into `payoutsFailed` / `payoutsHeld` (undefined when not sent).
 */
export type Attention = {
  events: number;
  reports: number;
  hosts: number;
  orders: number;
  payouts: number;
  payments: number;
  privacy: number;
  content: number;
  payoutsFailed?: number;
  payoutsHeld?: number;
};
const ATTENTION_KEYS: (keyof Attention)[] = ['events', 'reports', 'hosts', 'orders', 'payouts', 'payments', 'privacy', 'content'];

export type Overview = {
  period: { start: string; end: string; days: number; custom: boolean; unit?: 'day' | 'week' | 'month'; today: string };
  /** Money is whole naira. The headline numbers arrive in naira; the `…Kobo` fields below are converted. */
  gmv: number;
  commission: number;
  tickets: number;
  orders: number;
  avgOrder: number;
  newUsers: number;
  liveEvents: number;
  pendingPayouts: number;
  recentAudit: Pick<AuditEntry, 'id' | 'at' | 'adminName' | 'action' | 'targetLabel' | 'detail'>[];
  attention: Attention;
  // Added in the December 2026 pass. Each stays undefined (and its section hidden) when not sent.
  change?: { gmv: number | null; commission: number | null; tickets: number | null; avgOrder: number | null };
  series?: { start: string; end: string; revenue: number; tickets: number }[];
  byCity?: { label: string; value: number }[];
  byCategory?: { label: string; value: number }[];
  topEvents?: { event: { id: string; title: string; hostName: string; city: string }; revenue: number; tickets: number }[];
};

const DAY = 86_400_000;

/** Today's date in Lagos (UTC+1), for the date pickers' max. */
const lagosToday = () => new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);

export function toAttention(raw: unknown): Attention {
  const r = obj(raw);
  const counts = Object.fromEntries(ATTENTION_KEYS.map((k) => [k, n(r[k])])) as Attention;
  const failed = pickNum(r, 'payoutsFailed');
  const held = pickNum(r, 'payoutsHeld');
  return failed === undefined && held === undefined ? counts : { ...counts, payoutsFailed: failed ?? 0, payoutsHeld: held ?? 0 };
}

function toPeriod(raw: unknown, f: OverviewFilter): Overview['period'] {
  const p = obj(raw);
  const now = Date.now();
  const days = n(p.days) || Number(f.range === 'custom' || !f.range ? 30 : f.range);
  const unit = p.unit === 'day' || p.unit === 'week' || p.unit === 'month' ? p.unit : undefined;
  return {
    start: s(p.start) || new Date(now - days * DAY).toISOString(),
    end: s(p.end) || new Date(now).toISOString(),
    days,
    custom: typeof p.custom === 'boolean' ? p.custom : f.range === 'custom',
    unit,
    today: s(p.today) || lagosToday(),
  };
}

function optionalChange(raw: unknown): Overview['change'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const c = obj(raw);
  const pick = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return { gmv: pick(c.gmv), commission: pick(c.commission), tickets: pick(c.tickets), avgOrder: pick(c.avgOrder) };
}

// The new overview money fields all end in `Kobo`. Their exact names aren't published (overview is
// `Map<String,Object>` in openapi), so each read tries the likely `…Kobo` names, and only those: an
// unsuffixed `revenue` / `value` would be ambiguous between naira and kobo.
const REVENUE_KOBO = ['revenueKobo', 'gmvKobo', 'salesKobo', 'grossKobo', 'valueKobo', 'amountKobo'];

/** `byCity` / `byCategory` rows: `{ label | city | category, revenueKobo }`. */
function optionalBreakdown(raw: unknown, labelKey: 'city' | 'category'): Overview['byCity'] {
  if (!Array.isArray(raw)) return undefined;
  return list(raw)
    .map((r) => ({ label: pickStr(r, 'label', labelKey, 'name') ?? '', value: pickKobo(r, ...REVENUE_KOBO) ?? 0 }))
    .filter((r) => r.label);
}

/** `topEvents` rows: `{ event: { id, title, hostName, city }, revenueKobo, tickets }`, or the same keys flat. */
function optionalTopEvents(raw: unknown): Overview['topEvents'] {
  if (!Array.isArray(raw)) return undefined;
  return list(raw)
    .map((t) => {
      const e = Object.keys(obj(t.event)).length ? obj(t.event) : t;
      const id = pickStr(e, 'id', 'eventId') ?? pickStr(t, 'eventId') ?? '';
      return {
        event: { id, title: pickStr(e, 'title', 'eventTitle') ?? 'Untitled event', hostName: pickStr(e, 'hostName') ?? '', city: pickStr(e, 'city') ?? '' },
        revenue: pickKobo(t, ...REVENUE_KOBO) ?? 0,
        tickets: pickNum(t, 'tickets', 'sold', 'ticketsSold') ?? 0,
      };
    })
    .filter((t) => t.event.id);
}

/** `GET /admin/v1/overview` with the dashboard's filters passed straight through. */
export async function fetchOverview(f: OverviewFilter): Promise<Overview> {
  const custom = f.range === 'custom' && f.from && f.to;
  const raw = obj(
    await adminFetch<Raw>('/admin/v1/overview', {
      query: {
        range: custom ? undefined : Number(f.range && f.range !== 'custom' ? f.range : 30),
        from: custom ? f.from : undefined,
        to: custom ? f.to : undefined,
        city: f.city,
        category: f.category,
      },
    }),
  );
  return {
    period: toPeriod(raw.period, f),
    // Naira, not kobo (the only naira amounts in the admin API).
    gmv: fromNaira(raw.gmv),
    commission: fromNaira(raw.commission),
    tickets: n(raw.tickets),
    orders: n(raw.orders),
    avgOrder: fromNaira(raw.avgOrder),
    newUsers: n(raw.newUsers),
    liveEvents: n(raw.liveEvents),
    pendingPayouts: fromNaira(raw.pendingPayouts),
    recentAudit: list(raw.recentAudit).map((a) => ({
      id: s(a.id),
      at: s(a.at),
      adminName: s(a.adminName) || 'Someone',
      action: s(a.action),
      targetLabel: s(a.targetLabel) || s(a.targetId),
      detail: s(a.detail) || undefined,
    })),
    attention: toAttention(raw.attention),
    change: optionalChange(raw.change),
    series: Array.isArray(raw.series)
      ? list(raw.series)
          // Points come as `{ date, gmvKobo, tickets }` (one per day/week/month); `start`/`end` also accepted.
          .map((p) => {
            const start = s(p.start) || s(p.date);
            return { start, end: s(p.end) || start, revenue: pickKobo(p, ...REVENUE_KOBO) ?? 0, tickets: pickNum(p, 'tickets', 'sold') ?? 0 };
          })
          .filter((p) => p.start && p.end)
      : undefined,
    byCity: optionalBreakdown(raw.byCity, 'city'),
    byCategory: optionalBreakdown(raw.byCategory, 'category'),
    topEvents: optionalTopEvents(raw.topEvents),
  };
}

/**
 * `GET /admin/v1/attention` for the sidebar badges, once per request. Badges are a nicety: if the
 * call fails for any reason other than an expired session, show none rather than break every page.
 */
export const fetchAttention = cache(async (): Promise<Attention> => {
  try {
    return toAttention(await adminFetch<Raw>('/admin/v1/attention'));
  } catch (e) {
    unstable_rethrow(e);
    return toAttention({});
  }
});

/** Cities and categories for the dashboard filters, from the public app API (no token needed). */
export const fetchFilterOptions = cache(async () => {
  const [cities, categories] = await Promise.all([
    apiRequest<unknown>('/api/v1/events/cities').catch(() => []),
    apiRequest<unknown>('/api/v1/events/categories').catch(() => []),
  ]);
  return {
    cities: Array.isArray(cities) ? cities.filter((c): c is string => typeof c === 'string') : [],
    categories: list(categories)
      .map((c) => ({ value: s(c.value), label: s(c.label) || s(c.value) }))
      // The backend can list a category twice ("Music" and "music"); keep the first.
      .filter((c, i, all) => c.value && all.findIndex((o) => o.value.toLowerCase() === c.value.toLowerCase()) === i),
  };
});
