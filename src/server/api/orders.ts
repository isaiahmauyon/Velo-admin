import 'server-only';
import { cache } from 'react';
import { adminFetch } from './client';
import { ApiError } from './errors';
import { fetchDetail } from './fetch-helpers';
import { toOrder, toOrderDetail, toTicketLookup, type OrderDetail, type OrderView, type TicketLookup } from './mappers';
import { PAGE_SIZE, toPage, type AdminPage } from './raw';

// Orders and tickets: GET /admin/v1/orders, /orders/{id}, /tickets/{code} (guide §4.4).

/** `eventId` and `userId` (the buyer) are UUIDs; `status` is as the list's select sends it. */
export type OrderFilter = { q?: string; status?: string; eventId?: string; userId?: string; page?: number; pageSize?: number };

/** The filters GET /orders/export.csv takes: the list's, without paging. */
export const ORDER_EXPORT_PARAMS = ['q', 'status', 'eventId', 'userId'] as const;

export async function fetchOrders(f: OrderFilter): Promise<AdminPage<OrderView>> {
  const raw = await adminFetch<unknown>('/admin/v1/orders', {
    query: { q: f.q, status: f.status, eventId: f.eventId, userId: f.userId, page: f.page ?? 1, pageSize: f.pageSize ?? PAGE_SIZE },
  });
  return toPage(raw, toOrder);
}

/** The order with its tickets, door scans and chargebacks, or null when it doesn't exist. Once per request. */
export const fetchOrder = cache(
  (id: string): Promise<OrderDetail | null> => fetchDetail(id, async (uuid) => toOrderDetail(await adminFetch<unknown>(`/admin/v1/orders/${uuid}`))),
);

/** Ticket codes look like `VELO-AB12CD`: one word, letters and digits, at least one digit. */
export const looksLikeTicketCode = (q: string | undefined): q is string => !!q && /^[a-z0-9][a-z0-9-]{4,39}$/i.test(q) && /\d/.test(q);

/**
 * Looks up a ticket by the code printed on it. Returns null when there's no such ticket (404/400),
 * so the caller can fall back to a normal order search.
 */
export async function fetchTicket(code: string): Promise<TicketLookup | null> {
  try {
    return toTicketLookup(await adminFetch<unknown>(`/admin/v1/tickets/${encodeURIComponent(code.trim().toUpperCase())}`), code);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}

/** The latest orders for one event (`?eventId=`), for the Buyers card on the event page. */
export function fetchEventOrders(eventId: string, pageSize = 50): Promise<AdminPage<OrderView>> {
  return fetchOrders({ eventId, page: 1, pageSize });
}

/** The latest orders one person bought (`?userId=`), for the user page. */
export function fetchUserOrders(userId: string, pageSize = 10): Promise<AdminPage<OrderView>> {
  return fetchOrders({ userId, page: 1, pageSize });
}
