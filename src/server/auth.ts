import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { can, type Permission } from '@/lib/permissions';
import { apiRequest } from './api/client';
import { ApiError } from './api/errors';
import { toAdmin, type AdminProfile } from './api/admin-profile';
import { getSessionToken } from './session';
import type { Admin } from './types';

/**
 * The signed-in admin, or null. Asks the backend (`GET /admin/v1/auth/me`) once per request, so a
 * disabled admin or revoked token is locked out right away. proxy.ts only does a quick pre-check.
 * Throws ApiError when the backend can't be reached, so an outage isn't mistaken for signing out.
 */
export const currentAdmin = cache(async (): Promise<Admin | null> => {
  const token = await getSessionToken();
  if (!token) return null;
  try {
    const admin = toAdmin(await apiRequest<AdminProfile>('/admin/v1/auth/me', { token }));
    return admin && admin.status === 'active' ? admin : null;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null;
    throw e;
  }
});

export async function requireAdmin(): Promise<Admin> {
  const admin = await currentAdmin();
  if (!admin) redirect('/sign-in');
  return admin;
}

/** For server actions: the admin must be signed in and hold the permission. The backend checks again. */
export async function requirePermission(permission: Permission): Promise<Admin> {
  const admin = await requireAdmin();
  if (!can(admin.role, permission)) throw new Error('You don’t have permission to do that.');
  return admin;
}
