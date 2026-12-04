import 'server-only';
import type { Admin, AdminRole } from '../types';

/** `AdminProfile` from the backend (`GET /admin/v1/auth/me`, `POST /admin/v1/auth/mfa`, `GET /admin/v1/admins`). */
export type AdminProfile = {
  id: string;
  name: string;
  email: string;
  /** OWNER | FINANCE | TRUST | SUPPORT (any case). */
  role: string;
  /** ACTIVE | INVITED | DISABLED (any case). */
  status: string;
  lastSignInAt?: string | null;
  createdAt?: string | null;
  invitedById?: string | null;
  /** The inviting admin's name. */
  invitedBy?: string | null;
  inviteExpiresAt?: string | null;
};

const ROLES: AdminRole[] = ['owner', 'finance', 'trust', 'support'];
const STATUSES: Admin['status'][] = ['active', 'invited', 'disabled'];

export function toRole(value: string | undefined): AdminRole | null {
  const v = value?.trim().toLowerCase();
  return (ROLES as string[]).includes(v ?? '') ? (v as AdminRole) : null;
}

/** Maps a backend profile to the console's Admin shape, or null when the role is one the console doesn't know. */
export function toAdmin(p: AdminProfile): Admin | null {
  const role = toRole(p.role);
  if (!role) return null;
  const status = p.status?.trim().toLowerCase() as Admin['status'];
  return {
    id: p.id,
    name: p.name || p.email,
    email: p.email,
    role,
    status: STATUSES.includes(status) ? status : 'disabled',
    lastSignInAt: p.lastSignInAt ?? undefined,
    createdAt: p.createdAt ?? undefined,
    invitedBy: p.invitedBy ?? undefined,
    inviteExpiresAt: p.inviteExpiresAt ?? undefined,
  };
}
