import 'server-only';
import { cache } from 'react';
import { adminFetch } from './client';
import { ApiError } from './errors';
import { fetchDetail } from './fetch-helpers';
import { toOrder, toOrderDetail, toTicketLookup, type OrderDetail, type OrderView, type TicketLookup } from './mappers';
import { PAGE_SIZE, toPage, type AdminPage } from './raw';

// Orders and tickets: GET /admin/v1/orders, /orders/{id}, /tickets/{code} (guide §4.4).

export type OrderFilter = { q?: string; status?: string; page?: number };

export async function fetchOrders(f: OrderFilter): Promise<AdminPage<OrderView>> {
  const raw = await adminFetch<unknown>('/admin/v1/orders', { query: { q: f.q, status: f.status, page: f.page ?? 1, pageSize: PAGE_SIZE } });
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
