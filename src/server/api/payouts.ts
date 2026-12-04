import 'server-only';
import { adminFetch } from './client';
import { toPayout, toPayoutTotals, type PayoutTotals, type PayoutView } from './mappers';
import { PAGE_SIZE, toPage, type AdminPage } from './raw';

// Payouts: GET /admin/v1/payouts (AdminPayoutSummary rows) and /payouts/totals (guide §4.4).

/** `hostId` is the host's user id (AdminPayoutSummary keeps the profile id in `hostProfileId`). */
export type PayoutFilter = { status?: string; q?: string; hostId?: string; eventId?: string; page?: number };

/** The filters GET /payouts/export.csv takes: the list's, without paging. */
export const PAYOUT_EXPORT_PARAMS = ['status', 'q', 'hostId', 'eventId'] as const;

export async function fetchPayouts(f: PayoutFilter): Promise<AdminPage<PayoutView>> {
  const raw = await adminFetch<unknown>('/admin/v1/payouts', {
    query: { status: f.status, q: f.q, hostId: f.hostId, eventId: f.eventId, page: f.page ?? 1, pageSize: PAGE_SIZE },
  });
  return toPage(raw, toPayout);
}

export async function fetchPayoutTotals(): Promise<PayoutTotals> {
  return toPayoutTotals(await adminFetch<unknown>('/admin/v1/payouts/totals'));
}
