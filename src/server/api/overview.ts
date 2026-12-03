import 'server-only';
import { cache } from 'react';
import { unstable_rethrow } from 'next/navigation';
import type { AuditEntry } from '../types';
import { adminFetch, apiRequest } from './client';
import { fromApiMoney } from './money';

// Dashboard data: GET /admin/v1/overview and GET /admin/v1/attention (guide §4.2).

export type OverviewRange = '7' | '30' | '90' | '365' | 'custom';
export type OverviewFilter = { range?: OverviewRange; from?: string; to?: string; city?: string; category?: string; metric?: 'revenue' | 'tickets' };

/** Counts of things waiting for staff. Same keys as the sidebar badges. */
export type Attention = { events: number; reports: number; hosts: number; orders: number; payouts: number; payments: number; privacy: number; content: number };
const ATTENTION_KEYS: (keyof Attention)[] = ['events', 'reports', 'hosts', 'orders', 'payouts', 'payments', 'privacy', 'content'];

export type Overview = {
  period: { start: string; end: string; days: number; custom: boolean; unit?: 'day' | 'week' | 'month'; today: string };
  /** Money is whole naira here (converted from the API). */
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
  // Not sent by the backend yet. The dashboard hides each section until they arrive in this shape.
  change?: { gmv: number | null; commission: number | null; tickets: number | null; avgOrder: number | null };
  series?: { start: string; end: string; revenue: number; tickets: number }[];
  byCity?: { label: string; value: number }[];
  byCategory?: { label: string; value: number }[];
  topEvents?: { event: { id: string; title: string; hostName: string; city: string }; revenue: number; tickets: number }[];
};

type Raw = Record<string, unknown>;
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const s = (v: unknown) => (typeof v === 'string' ? v : '');
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : []);
const DAY = 86_400_000;

/** Today's date in Lagos (UTC+1), for the date pickers' max. */
const lagosToday = () => new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);

export function toAttention(raw: unknown): Attention {
  const r = obj(raw);
  return Object.fromEntries(ATTENTION_KEYS.map((k) => [k, n(r[k])])) as Attention;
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

function optionalBreakdown(raw: unknown): Overview['byCity'] {
  if (!Array.isArray(raw)) return undefined;
  return list(raw).map((r) => ({ label: s(r.label), value: fromApiMoney(r.value) })).filter((r) => r.label);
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
    gmv: fromApiMoney(raw.gmv),
    commission: fromApiMoney(raw.commission),
    tickets: n(raw.tickets),
    orders: n(raw.orders),
    avgOrder: fromApiMoney(raw.avgOrder),
    newUsers: n(raw.newUsers),
    liveEvents: n(raw.liveEvents),
    pendingPayouts: fromApiMoney(raw.pendingPayouts),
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
      ? list(raw.series).map((p) => ({ start: s(p.start), end: s(p.end), revenue: fromApiMoney(p.revenue), tickets: n(p.tickets) }))
      : undefined,
    byCity: optionalBreakdown(raw.byCity),
    byCategory: optionalBreakdown(raw.byCategory),
    topEvents: Array.isArray(raw.topEvents)
      ? list(raw.topEvents).map((t) => {
          const e = obj(t.event);
          return { event: { id: s(e.id), title: s(e.title), hostName: s(e.hostName), city: s(e.city) }, revenue: fromApiMoney(t.revenue), tickets: n(t.tickets) };
        })
      : undefined,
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
      .filter((c) => c.value),
  };
});
