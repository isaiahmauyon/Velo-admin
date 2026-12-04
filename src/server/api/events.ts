import 'server-only';
import { cache } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { adminFetch } from './client';
import { fetchDetail } from './fetch-helpers';
import { toAttendee, toCancelPreview, toEvent, toEventDetail, type AttendeeView, type CancelPreview, type EventDetail, type EventView } from './mappers';
import { PAGE_SIZE, toPage, type AdminPage } from './raw';

// Events: GET /admin/v1/events, /events/{id}, /events/{id}/tickets, /events/{id}/cancel-preview (guide §4.3).

/**
 * `hostId` is the host's user id (assumed: the payouts list names the profile id `hostProfileId`).
 * `from` is a day (YYYY-MM-DD): events starting on or after it.
 */
export type EventFilter = { q?: string; status?: string; hostId?: string; from?: string; page?: number };

/** `status` is `featured` or a lower case EventStatus; the backend reads enums case-insensitively. */
export async function fetchEvents(f: EventFilter): Promise<AdminPage<EventView>> {
  const raw = await adminFetch<unknown>('/admin/v1/events', {
    query: { q: f.q, status: f.status, hostId: f.hostId, from: f.from, page: f.page ?? 1, pageSize: PAGE_SIZE },
  });
  return toPage(raw, toEvent);
}

export const ATTENDEE_PAGE_SIZE = 50;

/** Everyone holding a ticket to the event, paid or free RSVP (`AdminAttendee` rows). */
export async function fetchEventAttendees(id: string, f: { q?: string; page?: number } = {}): Promise<AdminPage<AttendeeView>> {
  const raw = await adminFetch<unknown>(`/admin/v1/events/${encodeURIComponent(id)}/tickets`, {
    query: { q: f.q, page: f.page ?? 1, pageSize: ATTENDEE_PAGE_SIZE },
  });
  return toPage(raw, toAttendee);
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
