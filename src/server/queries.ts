import 'server-only';
import { db } from './db';
import type { ContentItem, EmailLog, EventStatus, Order, KycStatus, OrderStatus, PayoutStatus, ReportStatus, UserStatus } from './types';

// Reads for each screen. Each function maps to one GET /admin/* endpoint in docs/admin-endpoints.md.

export const PAGE_SIZE = 25;
const DAY = 86_400_000;

export type Page<T> = { items: T[]; total: number; page: number; pages: number };

function paginate<T>(items: T[], page = 1): Page<T> {
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const p = Math.min(Math.max(1, page), pages);
  return { items: items.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE), total: items.length, page: p, pages };
}

const matches = (q: string | undefined, ...fields: (string | undefined)[]) =>
  !q || fields.some((f) => f?.toLowerCase().includes(q.toLowerCase()));

// ---------- Overview ----------

export type OverviewRange = '7' | '30' | '90' | '365' | 'custom';
export type OverviewFilter = { range?: OverviewRange; from?: string; to?: string; city?: string; category?: string; metric?: 'revenue' | 'tickets' };

const LAGOS = '+01:00';
const counted = (o: Order) => o.status === 'paid' || o.status === 'refund_requested';

/** Start and end (ms) of the chosen period. Custom dates are whole days in Lagos time. */
function periodBounds(f: OverviewFilter, now: number) {
  if (f.range === 'custom' && f.from && f.to) {
    const a = new Date(`${f.from}T00:00:00${LAGOS}`).getTime();
    const b = new Date(`${f.to}T23:59:59.999${LAGOS}`).getTime();
    if (Number.isFinite(a) && Number.isFinite(b) && a <= b) return { start: a, end: Math.min(b, now), custom: true };
  }
  const days = Number(f.range === 'custom' ? 30 : (f.range ?? 30));
  return { start: now - days * DAY, end: now, custom: false };
}

/** Day buckets up to a month, weeks up to ~4 months, calendar months beyond. */
function buckets(start: number, end: number) {
  const span = end - start;
  if (span <= 32 * DAY || span <= 120 * DAY) {
    const size = span <= 32 * DAY ? DAY : 7 * DAY;
    const out: { start: number; end: number }[] = [];
    for (let t = end; t > start; t -= size) out.unshift({ start: Math.max(start, t - size), end: t });
    return { unit: size === DAY ? ('day' as const) : ('week' as const), list: out };
  }
  const out: { start: number; end: number }[] = [];
  const d = new Date(start);
  let cursor = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  while (cursor < end) {
    const n = new Date(cursor);
    const next = Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1);
    out.push({ start: Math.max(cursor, start), end: Math.min(next, end) });
    cursor = next;
  }
  return { unit: 'month' as const, list: out };
}

export function getOverview(f: OverviewFilter = {}) {
  const { events, orders, payouts, reports, hosts, users, audit } = db();
  const now = Date.now();
  const { start, end, custom } = periodBounds(f, now);
  const span = end - start;
  const prevStart = start - span;

  const eventById = new Map(events.map((e) => [e.id, e]));
  const inScope = (o: Order) => {
    const e = eventById.get(o.eventId);
    return !!e && (!f.city || e.city === f.city) && (!f.category || e.category === f.category);
  };
  const scoped = orders.filter(inScope);
  const at = (o: { createdAt: string }) => new Date(o.createdAt).getTime();
  const current = scoped.filter((o) => at(o) > start && at(o) <= end);
  const previous = scoped.filter((o) => at(o) > prevStart && at(o) <= start);

  const totals = (xs: Order[]) => {
    const paid = xs.filter(counted);
    const gmv = paid.reduce((s, o) => s + o.subtotal, 0);
    return {
      gmv,
      commission: paid.reduce((s, o) => s + o.commission, 0),
      tickets: xs.filter((o) => o.status !== 'refunded' && o.status !== 'cancelled').reduce((s, o) => s + o.quantity, 0),
      orders: paid.length,
      avgOrder: paid.length ? Math.round(gmv / paid.length) : 0,
    };
  };
  const now_ = totals(current);
  const before = totals(previous);
  const change = (a: number, b: number) => (b ? (a - b) / b : null);

  const { unit, list } = buckets(start, end);
  const series = list.map((b) => {
    const xs = current.filter((o) => at(o) > b.start && at(o) <= b.end);
    const paid = xs.filter(counted);
    return {
      start: new Date(b.start).toISOString(),
      end: new Date(b.end).toISOString(),
      revenue: paid.reduce((s, o) => s + o.subtotal, 0),
      tickets: xs.filter((o) => o.status !== 'refunded' && o.status !== 'cancelled').reduce((s, o) => s + o.quantity, 0),
    };
  });

  const breakdown = (key: 'city' | 'category') => {
    const m = new Map<string, number>();
    for (const o of current.filter(counted)) {
      const k = eventById.get(o.eventId)![key];
      m.set(k, (m.get(k) ?? 0) + o.subtotal);
    }
    return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  };

  const byEvent = new Map<string, { revenue: number; tickets: number }>();
  for (const o of current.filter(counted)) {
    const r = byEvent.get(o.eventId) ?? { revenue: 0, tickets: 0 };
    r.revenue += o.subtotal;
    r.tickets += o.quantity;
    byEvent.set(o.eventId, r);
  }
  const topEvents = [...byEvent]
    .map(([id, r]) => ({ event: eventById.get(id)!, ...r }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const scopedEvents = events.filter((e) => (!f.city || e.city === f.city) && (!f.category || e.category === f.category));
  const scopedEventIds = new Set(scopedEvents.map((e) => e.id));
  const newUsers = users.filter((u) => at(u) > start && at(u) <= end && (!f.city || u.city === f.city));

  return {
    period: { start: new Date(start).toISOString(), end: new Date(end).toISOString(), days: Math.round(span / DAY), custom, unit, today: new Date(now + 3600_000).toISOString().slice(0, 10) },
    ...now_,
    change: {
      gmv: change(now_.gmv, before.gmv),
      commission: change(now_.commission, before.commission),
      tickets: change(now_.tickets, before.tickets),
      avgOrder: change(now_.avgOrder, before.avgOrder),
    },
    previousGmv: before.gmv,
    newUsers: newUsers.length,
    liveEvents: scopedEvents.filter((e) => e.status === 'published').length,
    pendingPayouts: payouts
      .filter((p) => (p.status === 'scheduled' || p.status === 'processing' || p.status === 'on_hold') && scopedEventIds.has(p.eventId))
      .reduce((s, p) => s + p.amount, 0),
    series,
    byCity: breakdown('city'),
    byCategory: breakdown('category'),
    topEvents,
    options: {
      cities: [...new Set(events.map((e) => e.city))].sort(),
      categories: [...new Set(events.map((e) => e.category))].sort(),
    },
    attention: {
      reviews: events.filter((e) => e.status === 'in_review').length,
      payments: paymentProblems().total,
      privacy: db().privacyRequests.filter((p) => p.status === 'pending').length,
      content: db().content.filter((c) => c.status === 'visible' && c.flags > 0 && !c.flagsClearedBy).length,
      reports: reports.filter((r) => r.status === 'open').length,
      kyc: hosts.filter((h) => h.kyc === 'pending').length,
      refunds: orders.filter((o) => o.status === 'refund_requested').length,
      failedPayouts: payouts.filter((p) => p.status === 'failed').length,
      heldPayouts: payouts.filter((p) => p.status === 'on_hold').length,
    },
    recentAudit: audit.slice(0, 6),
  };
}

// ---------- Lists ----------

export function listEvents(f: { q?: string; status?: EventStatus | 'featured'; page?: number }) {
  const items = db()
    .events.filter((e) => (f.status === 'featured' ? e.featured : !f.status || e.status === f.status))
    .filter((e) => matches(f.q, e.title, e.hostName, e.city, e.id))
    .sort((a, b) => (a.status === 'in_review' ? 0 : 1) - (b.status === 'in_review' ? 0 : 1) || b.start.localeCompare(a.start));
  return paginate(items, f.page);
}

export function getEvent(id: string) {
  const { events, orders, payouts, reports, hosts } = db();
  const event = events.find((e) => e.id === id);
  if (!event) return null;
  return {
    event,
    host: hosts.find((h) => h.id === event.hostId) ?? null,
    orders: orders.filter((o) => o.eventId === id),
    payouts: payouts.filter((p) => p.eventId === id),
    reports: reports.filter((r) => r.targetId === id),
  };
}

export function listUsers(f: { q?: string; status?: UserStatus; role?: 'attendee' | 'organizer'; page?: number }) {
  const items = db()
    .users.filter((u) => !f.status || u.status === f.status)
    .filter((u) => !f.role || u.role === f.role)
    .filter((u) => matches(f.q, u.name, u.email, u.phone, u.id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return paginate(items, f.page);
}

export function getUser(id: string) {
  const { users, orders, hosts, reports } = db();
  const user = users.find((u) => u.id === id);
  if (!user) return null;
  return {
    user,
    orders: orders.filter((o) => o.buyerId === id),
    host: hosts.find((h) => h.userId === id) ?? null,
    reports: reports.filter((r) => r.targetId === id),
    notes: notesFor('user', id),
    emails: db().emails.filter((e) => e.userId === id).slice(0, 15),
    suppressed: db().suppressed.find((x) => x.email === user.email) ?? null,
  };
}

export function listHosts(f: { q?: string; kyc?: KycStatus; page?: number }) {
  const { hosts, events, payouts } = db();
  const order: Record<KycStatus, number> = { pending: 0, rejected: 1, unverified: 2, verified: 3 };
  const items = hosts
    .filter((h) => !f.kyc || h.kyc === f.kyc)
    .filter((h) => matches(f.q, h.name, h.ownerName, h.email, h.id))
    .sort((a, b) => order[a.kyc] - order[b.kyc] || (a.kycSubmittedAt ?? '').localeCompare(b.kycSubmittedAt ?? ''))
    .map((h) => {
      const mine = events.filter((e) => e.hostId === h.id);
      return {
        ...h,
        events: mine.length,
        gross: mine.reduce((s, e) => s + e.gross, 0),
        paidOut: payouts.filter((p) => p.hostId === h.id && p.status === 'paid').reduce((s, p) => s + p.amount, 0),
      };
    });
  return paginate(items, f.page);
}

export function listOrders(f: { q?: string; status?: OrderStatus; page?: number }) {
  const items = db()
    .orders.filter((o) => !f.status || o.status === f.status)
    .filter((o) => matches(f.q, o.reference, o.buyerName, o.buyerEmail, o.eventTitle, o.id, ...o.tickets.flatMap((t) => [t.code, t.replacedCode, t.attendeeName])));
  return paginate(items, f.page);
}

export function listPayouts(f: { q?: string; status?: PayoutStatus; page?: number }) {
  const rank: Record<PayoutStatus, number> = { failed: 0, on_hold: 1, processing: 2, scheduled: 3, paid: 4, cancelled: 5 };
  const items = db()
    .payouts.filter((p) => !f.status || p.status === f.status)
    .filter((p) => matches(f.q, p.hostName, p.eventTitle, p.id))
    .sort((a, b) => rank[a.status] - rank[b.status] || a.scheduledFor.localeCompare(b.scheduledFor));
  return paginate(items, f.page);
}

export function payoutTotals() {
  const totals: Record<PayoutStatus, number> = { scheduled: 0, processing: 0, paid: 0, failed: 0, on_hold: 0, cancelled: 0 };
  for (const p of db().payouts) totals[p.status] += p.amount;
  return totals;
}

export function listReports(f: { status?: ReportStatus; page?: number }) {
  const items = db()
    .reports.filter((r) => !f.status || r.status === f.status)
    .sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || b.createdAt.localeCompare(a.createdAt));
  return paginate(items, f.page);
}

export function listAudit(f: { q?: string; page?: number }) {
  return paginate(db().audit.filter((a) => matches(f.q, a.adminName, a.action, a.targetLabel, a.detail)), f.page);
}

export const getSettings = () => db().settings;
export const listAdmins = () => db().admins;

export function attentionCounts() {
  const { reports, hosts, orders, payouts, events, privacyRequests, content } = db();
  return {
    content: content.filter((c) => c.status === 'visible' && c.flags > 0 && !c.flagsClearedBy).length,
    events: events.filter((e) => e.status === 'in_review').length,
    reports: reports.filter((r) => r.status === 'open').length,
    hosts: hosts.filter((h) => h.kyc === 'pending').length,
    orders: orders.filter((o) => o.status === 'refund_requested').length,
    payouts: payouts.filter((p) => p.status === 'failed' || p.status === 'on_hold').length,
    payments: paymentProblems().total,
    privacy: privacyRequests.filter((p) => p.status === 'pending').length,
  };
}

// ---------- Before-launch screens ----------

/** What it would cost to cancel an event and refund everyone. */
export function cancelPreview(eventId: string) {
  const { orders, payouts } = db();
  const mine = orders.filter((o) => o.eventId === eventId);
  const refundable = mine.filter((o) => o.status === 'paid' || o.status === 'refund_requested');
  const paidOut = payouts.filter((p) => p.eventId === eventId && p.status === 'paid').reduce((s, p) => s + p.amount, 0);
  return {
    refundOrders: refundable.length,
    refundAmount: refundable.reduce((s, o) => s + o.subtotal, 0),
    freeOrders: mine.filter((o) => o.status === 'free').length,
    tickets: refundable.concat(mine.filter((o) => o.status === 'free')).reduce((s, o) => s + o.tickets.filter((t) => t.status !== 'void').length, 0),
    /** Already sent to the host, so it becomes a balance they owe. */
    clawback: paidOut ? refundable.reduce((s, o) => s + o.payout, 0) : 0,
  };
}

export function getOrder(id: string) {
  const { orders, events, users, disputes, webhooks } = db();
  const order = orders.find((o) => o.id === id);
  if (!order) return null;
  return {
    order,
    event: events.find((e) => e.id === order.eventId) ?? null,
    buyer: users.find((u) => u.id === order.buyerId) ?? null,
    disputes: disputes.filter((d) => d.orderId === id),
    webhooks: webhooks.filter((w) => w.reference === order.reference),
    notes: notesFor('order', id),
    emails: db().emails.filter((e) => e.orderId === id),
    suppressed: db().suppressed.find((x) => x.email === order.buyerEmail) ?? null,
  };
}

/** Find an order by the ticket code printed on a ticket. */
export function findOrderByTicket(code: string) {
  const c = code.trim().toUpperCase();
  return db().orders.find((o) => o.tickets.some((t) => t.code === c || t.replacedCode === c)) ?? null;
}

export function getHost(id: string) {
  const { hosts, events, payouts, users } = db();
  const host = hosts.find((h) => h.id === id);
  if (!host) return null;
  const mine = payouts.filter((p) => p.hostId === id);
  const lastChange = host.bankHistory.at(-1);
  const nextPayout = mine.filter((p) => p.status === 'scheduled' || p.status === 'processing').sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor))[0];
  return {
    host,
    owner: users.find((u) => u.id === host.userId) ?? null,
    events: events.filter((e) => e.hostId === id).sort((a, b) => b.start.localeCompare(a.start)),
    payouts: mine.sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor)),
    /** The payout account changed without a confirmation, and money is still due to go out to it. */
    bankRisk: lastChange?.verifiedBy === 'none' && !!lastChange.from && !!nextPayout,
    notes: notesFor('host', id),
  };
}

export function paymentProblems() {
  const { webhooks, paymentAttempts, disputes, orders } = db();
  const failedWebhooks = webhooks.filter((w) => w.status === 'failed');
  const stuck = paymentAttempts.filter((p) => p.status === 'pending');
  const openDisputes = disputes.filter((d) => d.status === 'open');
  const failedRefunds = orders.filter((o) => o.refundStatus === 'failed');
  return {
    failedWebhooks,
    stuck,
    openDisputes,
    failedRefunds,
    total: failedWebhooks.length + stuck.length + openDisputes.length + failedRefunds.length,
  };
}

export function getPayments() {
  const { webhooks, disputes, paymentAttempts } = db();
  return { ...paymentProblems(), webhooks: webhooks.slice(0, 40), disputes, attempts: paymentAttempts };
}

export function listPrivacy() {
  return [...db().privacyRequests].sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || a.dueBy.localeCompare(b.dueBy));
}

/** Everything Velo holds about one person, for a data export. */
export function exportUserData(userId: string) {
  const { users, orders, hosts, reports } = db();
  const user = users.find((u) => u.id === userId);
  if (!user) return null;
  return {
    exportedAt: new Date().toISOString(),
    account: user,
    orders: orders.filter((o) => o.buyerId === userId),
    hostProfile: hosts.find((h) => h.userId === userId) ?? null,
    reportsFiled: reports.filter((r) => r.reporterName === user.name).map((r) => ({ targetType: r.targetType, reason: r.reason, detail: r.detail, createdAt: r.createdAt })),
  };
}

// ---------- After-launch screens ----------

/** Staff notes, newest first. */
export function notesFor(targetType: 'user' | 'host' | 'order', targetId: string) {
  return db()
    .notes.filter((n) => n.targetType === targetType && n.targetId === targetId)
    .sort((a, b) => b.at.localeCompare(a.at));
}

export function listEmails(f: { q?: string; status?: EmailLog['status']; kind?: EmailLog['kind']; page?: number }) {
  const { emails, orders, suppressed } = db();
  const refs = new Map(orders.map((o) => [o.id, o.reference]));
  const items = emails
    .filter((e) => !f.status || e.status === f.status)
    .filter((e) => !f.kind || e.kind === f.kind)
    .filter((e) => matches(f.q, e.to, e.subject, e.orderId && refs.get(e.orderId)))
    .map((e) => ({ ...e, reference: e.orderId ? refs.get(e.orderId) : undefined }));
  return {
    ...paginate(items, f.page),
    problems: emails.filter((e) => e.status === 'bounced' || e.status === 'spam_complaint').length,
    suppressed,
  };
}

export function listPromos() {
  const { promos, events } = db();
  const order = { active: 0, paused: 1, ended: 2 } as const;
  const now = Date.now();
  const eventOptions = events
    .filter((e) => e.status === 'published' && e.gross > 0 && new Date(e.start).getTime() > now)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((e) => [e.id, e.title] as [string, string]);
  const items = [...promos].sort((a, b) => order[a.status] - order[b.status] || b.createdAt.localeCompare(a.createdAt));
  return {
    items,
    eventOptions,
    totals: {
      active: promos.filter((p) => p.status === 'active').length,
      used: promos.reduce((s, p) => s + p.used, 0),
      given: promos.reduce((s, p) => s + p.discountGiven, 0),
    },
  };
}

export function listContent(f: { q?: string; view?: 'flagged' | 'hidden' | 'all'; kind?: ContentItem['kind']; page?: number }) {
  const view = f.view ?? 'flagged';
  const items = db()
    .content.filter((c) =>
      view === 'flagged' ? c.status === 'visible' && c.flags > 0 && !c.flagsClearedBy : view === 'hidden' ? c.status === 'hidden' : true,
    )
    .filter((c) => !f.kind || c.kind === f.kind)
    .filter((c) => matches(f.q, c.text, c.authorName, c.eventTitle, c.hostName))
    .sort((a, b) => (view === 'flagged' ? b.flags - a.flags : 0) || b.createdAt.localeCompare(a.createdAt));
  return paginate(items, f.page);
}
