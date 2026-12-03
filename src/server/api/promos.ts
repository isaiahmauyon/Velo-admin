import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { adminFetch } from './client';
import { toEvent, toPromoList, type EventView, type PromoList } from './mappers';
import { list, obj } from './raw';

// Promo codes: GET /admin/v1/promos (guide §4.5).

/** All codes, active first, then paused, then ended; newest first within each. */
export async function fetchPromos(): Promise<PromoList> {
  const result = toPromoList(await adminFetch<unknown>('/admin/v1/promos'));
  const order = { active: 0, paused: 1, ended: 2 } as const;
  result.items.sort((a, b) => order[a.status] - order[b.status] || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  return result;
}

/**
 * Upcoming published events, as `[id, title]` for the "only for this event" picker, soonest
 * first. The events list has no "upcoming" or "paid" filter, so this reads the first 100 published
 * events and keeps the future ones. Empty (codes then apply to every paid event) if the call fails.
 */
export async function fetchPromoEventOptions(): Promise<[string, string][]> {
  try {
    const raw = await adminFetch<unknown>('/admin/v1/events', { query: { status: 'published', page: 1, pageSize: 100 } });
    const now = new Date().toISOString();
    return list(obj(raw).items)
      .map(toEvent)
      .filter((e): e is EventView => e !== null && (!e.startsAt || e.startsAt > now))
      .sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''))
      .map((e) => [e.id, e.title] as [string, string]);
  } catch (e) {
    unstable_rethrow(e);
    return [];
  }
}
