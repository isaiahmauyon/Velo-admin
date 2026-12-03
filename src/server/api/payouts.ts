import 'server-only';
import { adminFetch } from './client';
import { toPayout, toPayoutTotals, type PayoutTotals, type PayoutView } from './mappers';
import { PAGE_SIZE, toPage, type AdminPage } from './raw';

// Payouts: GET /admin/v1/payouts and /payouts/totals (guide §4.4). The list has no search.

export async function fetchPayouts(f: { status?: string; page?: number }): Promise<AdminPage<PayoutView>> {
  const raw = await adminFetch<unknown>('/admin/v1/payouts', { query: { status: f.status, page: f.page ?? 1, pageSize: PAGE_SIZE } });
  return toPage(raw, toPayout);
}

export async function fetchPayoutTotals(): Promise<PayoutTotals> {
  return toPayoutTotals(await adminFetch<unknown>('/admin/v1/payouts/totals'));
}
