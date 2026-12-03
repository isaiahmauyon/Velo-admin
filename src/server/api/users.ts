import 'server-only';
import { cache } from 'react';
import { adminFetch } from './client';
import { fetchDetail } from './fetch-helpers';
import { toUser, toUserDetail, type UserDetail, type UserView } from './mappers';
import { PAGE_SIZE, toPage, type AdminPage } from './raw';

// Users: GET /admin/v1/users and /users/{id} (guide §4.3).

export type UserFilter = { q?: string; status?: 'active' | 'suspended'; role?: 'attendee' | 'organizer'; page?: number };

export async function fetchUsers(f: UserFilter): Promise<AdminPage<UserView>> {
  const raw = await adminFetch<unknown>('/admin/v1/users', { query: { q: f.q, status: f.status, role: f.role, page: f.page ?? 1, pageSize: PAGE_SIZE } });
  return toPage(raw, toUser);
}

export const fetchUser = cache(
  (id: string): Promise<UserDetail | null> =>
    fetchDetail(id, async (uuid) => toUserDetail(await adminFetch<unknown>(`/admin/v1/users/${uuid}`))),
);
