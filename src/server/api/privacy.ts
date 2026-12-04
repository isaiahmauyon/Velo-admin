import 'server-only';
import { adminFetch } from './client';
import { toPrivacyRequest, type PrivacyView } from './mappers';
import { PAGE_SIZE, toPage, type AdminPage } from './raw';

// Privacy requests: GET /admin/v1/privacy-requests and /privacy-requests/{id}/export (guide §4.4).

/** `pending` is the backend's OPEN. */
export type PrivacyStatus = PrivacyView['status'];

/**
 * One page of requests. Passing `page` makes the backend answer with an AdminPage (without it, a
 * plain list). Filters go up as the Java enum names: status OPEN | COMPLETED | REJECTED, kind EXPORT | DELETE.
 */
export async function fetchPrivacyRequests(f: { status?: PrivacyStatus; kind?: PrivacyView['type']; page?: number } = {}): Promise<AdminPage<PrivacyView>> {
  const status = f.status === 'pending' ? 'OPEN' : f.status?.toUpperCase();
  const raw = await adminFetch<unknown>('/admin/v1/privacy-requests', { query: { status, kind: f.kind?.toUpperCase(), page: f.page ?? 1, pageSize: PAGE_SIZE } });
  return toPage(Array.isArray(raw) ? { items: raw } : raw, toPrivacyRequest);
}

/**
 * What Velo holds about the person behind an export request, exactly as the backend returns it:
 * `{ user: { id, name, email, phone }, tickets, hostProfile }`. Needs `privacy.handle`; the
 * backend writes the audit entry.
 */
export async function fetchPrivacyExport(id: string): Promise<unknown> {
  return adminFetch<unknown>(`/admin/v1/privacy-requests/${encodeURIComponent(id)}/export`);
}
