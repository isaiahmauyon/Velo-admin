import 'server-only';
import { cache } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { adminFetch } from './client';
import { fetchDetail } from './fetch-helpers';
import { toCancelPreview, toEvent, toEventDetail, type CancelPreview, type EventDetail, type EventView } from './mappers';
import { PAGE_SIZE, toPage, type AdminPage } from './raw';

// Events: GET /admin/v1/events, /events/{id}, /events/{id}/cancel-preview (guide §4.3).

export type EventFilter = { q?: string; status?: string; page?: number };

/** `status` is `featured` or a lower case EventStatus; the backend reads enums case-insensitively. */
export async function fetchEvents(f: EventFilter): Promise<AdminPage<EventView>> {
  const raw = await adminFetch<unknown>('/admin/v1/events', { query: { q: f.q, status: f.status, page: f.page ?? 1, pageSize: PAGE_SIZE } });
  return toPage(raw, toEvent);
}

/** One event with its host, order count, payouts and reports, or null when it doesn't exist. Once per request. */
export const fetchEvent = cache(
  (id: string): Promise<EventDetail | null> =>
    fetchDetail(id, async (uuid) => toEventDetail(await adminFetch<unknown>(`/admin/v1/events/${uuid}`))),
);

/**
 * What cancelling would refund. Needs `events.cancel`; returns null if the call fails so the page
 * still renders (the cancel dialog then explains without numbers).
 */
export async function fetchCancelPreview(id: string): Promise<CancelPreview | null> {
  try {
    return toCancelPreview(await adminFetch<unknown>(`/admin/v1/events/${encodeURIComponent(id)}/cancel-preview`));
  } catch (e) {
    unstable_rethrow(e);
    return null;
  }
}
