import 'server-only';
import { cache } from 'react';
import type { KycStatus } from '../types';
import { adminFetch } from './client';
import { fetchDetail } from './fetch-helpers';
import { toHost, toHostDetail, type HostDetail, type HostView } from './mappers';
import { PAGE_SIZE, obj, pickStr, toPage, type AdminPage } from './raw';

// Hosts: GET /admin/v1/hosts, /hosts/{id}, /hosts/{id}/kyc-document (guide §4.3).

export type HostFilter = { q?: string; kyc?: KycStatus; page?: number };

export async function fetchHosts(f: HostFilter): Promise<AdminPage<HostView>> {
  const raw = await adminFetch<unknown>('/admin/v1/hosts', { query: { q: f.q, kyc: f.kyc, page: f.page ?? 1, pageSize: PAGE_SIZE } });
  return toPage(raw, (r) => toHost(r));
}

export const fetchHost = cache(
  (id: string): Promise<HostDetail | null> =>
    fetchDetail(id, async (uuid) => toHostDetail(await adminFetch<unknown>(`/admin/v1/hosts/${uuid}`), uuid)),
);

/** A short-lived signed link to the host's KYC document (`{ url }`), or null when there's none. Needs `hosts.verify`. */
export async function fetchKycDocumentUrl(id: string): Promise<string | null> {
  const url = pickStr(obj(await adminFetch<unknown>(`/admin/v1/hosts/${encodeURIComponent(id)}/kyc-document`)), 'url');
  return url && /^https?:\/\//i.test(url) ? url : null;
}
