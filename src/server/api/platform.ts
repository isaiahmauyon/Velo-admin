import 'server-only';
import { cache } from 'react';
import type { Admin, AuditEntry } from '../types';
import { adminFetch } from './client';
import { toAuditEntry, toSettings, toStaff, type SettingsView } from './mappers';
import { list, obj, toPage, type AdminPage } from './raw';

// Settings, staff and the audit log: GET /admin/v1/settings, /admins (guide §4.5) and /audit (§4.2).

export async function fetchSettings(): Promise<SettingsView> {
  return toSettings(await adminFetch<unknown>('/admin/v1/settings'));
}

export type PayoutReview = { hostId: string; name: string; email?: string; bankName?: string; last4?: string; accountName?: string; legalName?: string; bvnLast4?: string; identityVerifiedAt?: string; identityDueAt?: string; selfieVerifiedAt?: string; reviewStatus?: string; reviewNote?: string; frozen: boolean; pendingChange?: { bankName?: string; last4?: string; accountName?: string; requestedAt?: string; activatesAt?: string; needsReview: boolean } };
function toPayoutReview(raw: Record<string, unknown>): PayoutReview | null {
  const hostId = typeof raw.hostId === 'string' ? raw.hostId : '';
  if (!hostId) return null;
  const pc = raw.pendingChange && typeof raw.pendingChange === 'object' ? raw.pendingChange as Record<string, unknown> : undefined;
  const str = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim() : undefined;
  return { hostId, name: str(raw.name) ?? 'Unnamed host', email: str(raw.email), bankName: str(raw.bankName), last4: str(raw.last4), accountName: str(raw.accountName), legalName: str(raw.legalName), bvnLast4: str(raw.bvnLast4), identityVerifiedAt: str(raw.identityVerifiedAt), identityDueAt: str(raw.identityDueAt), selfieVerifiedAt: str(raw.selfieVerifiedAt), reviewStatus: str(raw.reviewStatus), reviewNote: str(raw.reviewNote), frozen: raw.frozen === true, pendingChange: pc ? { bankName: str(pc.bankName), last4: str(pc.last4), accountName: str(pc.accountName), requestedAt: str(pc.requestedAt), activatesAt: str(pc.activatesAt), needsReview: pc.needsReview === true } : undefined };
}
export async function fetchPayoutReviews(): Promise<PayoutReview[]> {
  const raw = await adminFetch<unknown>('/admin/v1/payout-reviews');
  const rows = Array.isArray(raw) ? raw : (raw as { items?: unknown[] } | null)?.items ?? [];
  return rows.map((r) => r && typeof r === 'object' ? toPayoutReview(r as Record<string, unknown>) : null).filter((r): r is PayoutReview => !!r);
}

export type FeeIncomeRow = { eventId: string; title: string; organizer?: { id?: string; name?: string; email?: string }; orders: number; grossSales: number; feeCharged: number; feeRefunded: number; feeEarned: number; refunded: number };
export type FeeIncomePage = { items: FeeIncomeRow[]; total: number; page: number; pages: number; totals: { events: number; orders: number; grossSales: number; feeCharged: number; feeRefunded: number; feeEarned: number; refunded: number } };
export async function fetchFeeIncome(f: { page?: number; from?: string; to?: string }): Promise<FeeIncomePage> {
  const raw = await adminFetch<unknown>('/admin/v1/finance/fee-income', { query: { page: f.page ?? 1, pageSize: 25, from: f.from, to: f.to } });
  const r = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const money = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v / 100 : typeof v === 'string' && Number.isFinite(Number(v)) ? Number(v) / 100 : 0;
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : 0;
  const txt = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim() : undefined;
  const totals = r.totals && typeof r.totals === 'object' ? r.totals as Record<string, unknown> : {};
  const items = Array.isArray(r.items) ? r.items : [];
  return { items: items.flatMap((v): FeeIncomeRow[] => { if (!v || typeof v !== 'object') return []; const x = v as Record<string, unknown>; const org = x.organizer && typeof x.organizer === 'object' ? x.organizer as Record<string, unknown> : undefined; const eventId = txt(x.eventId); if (!eventId) return []; return [{ eventId, title: txt(x.title) ?? 'Untitled event', organizer: org ? { id: txt(org.id), name: txt(org.name), email: txt(org.email) } : undefined, orders: num(x.orders), grossSales: money(x.grossSalesKobo), feeCharged: money(x.feeChargedKobo), feeRefunded: money(x.feeRefundedKobo), feeEarned: money(x.feeEarnedKobo), refunded: money(x.refundedKobo) }]; }), total: num(r.total), page: num(r.page) || 1, pages: num(r.pages), totals: { events: num(totals.events), orders: num(totals.orders), grossSales: money(totals.grossSalesKobo), feeCharged: money(totals.feeChargedKobo), feeRefunded: money(totals.feeRefundedKobo), feeEarned: money(totals.feeEarnedKobo), refunded: money(totals.refundedKobo) } };
}

/** Everyone with console access: active first, then invited, then disabled; by name within each. */
export const fetchStaff = cache(async (): Promise<Admin[]> => {
  const raw = await adminFetch<unknown>('/admin/v1/admins');
  const order = { active: 0, invited: 1, disabled: 2 } as const;
  return list(Array.isArray(raw) ? raw : obj(raw).items)
    .map(toStaff)
    .filter((a): a is Admin => a !== null)
    .sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
});

export type AuditFilter = { q?: string; adminId?: string; targetType?: string; targetId?: string; from?: string; to?: string; page?: number };

/** Audit pages are 50 long (the backend allows up to 100). */
export const AUDIT_PAGE_SIZE = 50;

/** Lagos is UTC+1 all year, so a picked day runs from 23:00 UTC the day before. */
const lagosDayStart = (day: string) => new Date(`${day}T00:00:00+01:00`).toISOString();
const lagosDayEnd = (day: string) => new Date(`${day}T23:59:59.999+01:00`).toISOString();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** `from` and `to` are dates (YYYY-MM-DD, Lagos time) and go up as Instants covering whole days. */
export async function fetchAudit(f: AuditFilter): Promise<AdminPage<AuditEntry>> {
  const raw = await adminFetch<unknown>('/admin/v1/audit', {
    query: {
      q: f.q,
      adminId: f.adminId,
      targetType: f.targetType,
      targetId: f.targetId,
      from: f.from && DATE_RE.test(f.from) ? lagosDayStart(f.from) : undefined,
      to: f.to && DATE_RE.test(f.to) ? lagosDayEnd(f.to) : undefined,
      page: f.page ?? 1,
      pageSize: AUDIT_PAGE_SIZE,
    },
  });
  return toPage(raw, toAuditEntry);
}
