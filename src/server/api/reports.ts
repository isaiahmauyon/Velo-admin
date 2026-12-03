import 'server-only';
import { adminFetch } from './client';
import { toContent, toReport, type ContentView, type ReportView } from './mappers';
import { PAGE_SIZE, toPage, type AdminPage } from './raw';

// Reports and posts: GET /admin/v1/reports (guide §4.4) and /admin/v1/content (§4.5).

export type ReportStatus = 'open' | 'resolved' | 'dismissed';

/** `status` goes up as OPEN | RESOLVED | DISMISSED, the enum openapi lists. */
export async function fetchReports(f: { status?: ReportStatus; page?: number }): Promise<AdminPage<ReportView>> {
  const raw = await adminFetch<unknown>('/admin/v1/reports', { query: { status: f.status?.toUpperCase(), page: f.page ?? 1, pageSize: PAGE_SIZE } });
  return toPage(raw, toReport);
}

export type ContentFilter = { q?: string; view?: 'flagged' | 'hidden' | 'all'; kind?: 'question' | 'review'; page?: number };

export async function fetchContent(f: ContentFilter): Promise<AdminPage<ContentView>> {
  const raw = await adminFetch<unknown>('/admin/v1/content', { query: { view: f.view ?? 'flagged', kind: f.kind, q: f.q, page: f.page ?? 1, pageSize: PAGE_SIZE } });
  return toPage(raw, toContent);
}
