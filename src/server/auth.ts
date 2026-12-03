import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { can, type Permission } from '@/lib/permissions';
import { SESSION_COOKIE, verifySession } from '@/lib/session-token';
import { db } from './db';
import type { Admin } from './types';

/** The signed-in admin, or null. Checked on every request; proxy.ts only does a quick pre-check. */
export const currentAdmin = cache(async (): Promise<Admin | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await verifySession(token);
  if (!session) return null;
  // A disabled admin's session dies right away, even if the cookie hasn't expired.
  return db().admins.find((a) => a.id === session.adminId && a.status === 'active') ?? null;
});

export async function requireAdmin(): Promise<Admin> {
  const admin = await currentAdmin();
  if (!admin) redirect('/sign-in');
  return admin;
}

/** For server actions: the admin must be signed in and hold the permission. */
export async function requirePermission(permission: Permission): Promise<Admin> {
  const admin = await requireAdmin();
  if (!can(admin.role, permission)) throw new Error('You don’t have permission to do that.');
  return admin;
}
