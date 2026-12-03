import 'server-only';
import { cache } from 'react';
import type { Admin, AuditEntry } from '../types';
import { adminFetch } from './client';
import { toAuditEntry, toSettings, toStaff, type SettingsView } from './mappers';
import { list, obj, toPage, type AdminPage } from './raw';

// Settings, staff and the audit log: GET /admin/v1/settings, /admins (guide §4.5) and /audit (§4.2).

export async function fetchSettings(): Promise<SettingsView> {
  return toSettings(await adminFetch<unknown>('/admin/v1/settings'));
}

/** Everyone with console access: active first, then invited, then disabled; by name within each. */
export const fetchStaff = cache(async (): Promise<Admin[]> => {
  const raw = await adminFetch<unknown>('/admin/v1/admins');
  const order = { active: 0, invited: 1, disabled: 2 } as const;
  return list(Array.isArray(raw) ? raw : obj(raw).items)
    .map(toStaff)
    .filter((a): a is Admin => a !== null)
    .sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
});

export type AuditFilter = { q?: string; adminId?: string; targetType?: string; targetId?: string; from?: string; to?: string; page?: number };

/** Audit pages are 50 long (the backend allows up to 100). */
export const AUDIT_PAGE_SIZE = 50;

/** Lagos is UTC+1 all year, so a picked day runs from 23:00 UTC the day before. */
const lagosDayStart = (day: string) => new Date(`${day}T00:00:00+01:00`).toISOString();
const lagosDayEnd = (day: string) => new Date(`${day}T23:59:59.999+01:00`).toISOString();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** `from` and `to` are dates (YYYY-MM-DD, Lagos time) and go up as Instants covering whole days. */
export async function fetchAudit(f: AuditFilter): Promise<AdminPage<AuditEntry>> {
  const raw = await adminFetch<unknown>('/admin/v1/audit', {
    query: {
      q: f.q,
      adminId: f.adminId,
      targetType: f.targetType,
      targetId: f.targetId,
      from: f.from && DATE_RE.test(f.from) ? lagosDayStart(f.from) : undefined,
      to: f.to && DATE_RE.test(f.to) ? lagosDayEnd(f.to) : undefined,
      page: f.page ?? 1,
      pageSize: AUDIT_PAGE_SIZE,
    },
  });
  return toPage(raw, toAuditEntry);
}
