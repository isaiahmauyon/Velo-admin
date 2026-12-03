import 'server-only';
import { adminFetch } from './client';
import { toPrivacyRequest, type PrivacyView } from './mappers';
import { list, obj } from './raw';

// Privacy requests: GET /admin/v1/privacy-requests and /privacy-requests/{id}/export (guide §4.4).

/** Every request, open ones first (soonest deadline first), then the rest newest first. */
export async function fetchPrivacyRequests(): Promise<PrivacyView[]> {
  const raw = await adminFetch<unknown>('/admin/v1/privacy-requests');
  return list(Array.isArray(raw) ? raw : obj(raw).items)
    .map(toPrivacyRequest)
    .filter((r): r is PrivacyView => r !== null)
    .sort((a, b) => {
      const open = (r: PrivacyView) => (r.status === 'pending' ? 0 : 1);
      if (open(a) !== open(b)) return open(a) - open(b);
      return open(a) === 0 ? (a.dueBy ?? '').localeCompare(b.dueBy ?? '') : (b.receivedAt ?? '').localeCompare(a.receivedAt ?? '');
    });
}

/**
 * What Velo holds about the person behind an export request, exactly as the backend returns it:
 * `{ user: { id, name, email, phone }, tickets, hostProfile }`. Needs `privacy.handle`; the
 * backend writes the audit entry.
 */
export async function fetchPrivacyExport(id: string): Promise<unknown> {
  return adminFetch<unknown>(`/admin/v1/privacy-requests/${encodeURIComponent(id)}/export`);
}
