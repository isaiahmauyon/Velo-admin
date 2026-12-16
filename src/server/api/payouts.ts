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

/** Sum every payout record for the given events, including records across payout pages. */
export async function fetchEventPayoutTotals(eventIds: string[]): Promise<Map<string, number>> {
  const entries = await Promise.all(
    eventIds.map(async (eventId) => {
      let total = 0;
      let page = 1;
      let pages = 1;
      while (page <= pages) {
        const result = await fetchPayouts({ eventId, page });
        total += result.items.reduce((sum, payout) => sum + payout.amount, 0);
        pages = result.pages;
        page += 1;
      }
      return [eventId, total] as const;
    }),
  );
  return new Map(entries);
}

export async function fetchPayoutTotals(): Promise<PayoutTotals> {
  return toPayoutTotals(await adminFetch<unknown>('/admin/v1/payouts/totals'));
}
