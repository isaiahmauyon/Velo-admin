import type { AdminRole } from '@/server/types';

/**
 * Every admin can read everything. These are the actions that change something. The grants mirror
 * the backend's (guide §4.1, `PERM_*`); the backend checks again on every call, so this only
 * decides which buttons are enabled.
 */
export type Permission =
  | 'events.moderate'
  | 'events.feature'
  | 'users.suspend'
  | 'hosts.verify'
  | 'orders.refund'
  | 'payouts.manage'
  | 'reports.resolve'
  | 'settings.edit'
  | 'events.review'
  | 'events.cancel'
  | 'orders.support'
  | 'payments.manage'
  | 'privacy.handle'
  | 'staff.manage'
  | 'notes.write'
  | 'emails.manage'
  | 'promos.manage'
  | 'content.moderate'
  | 'notifications.send';

const grants: Record<AdminRole, Permission[]> = {
  owner: ['events.moderate', 'events.feature', 'events.review', 'events.cancel', 'users.suspend', 'hosts.verify', 'orders.refund', 'orders.support', 'payouts.manage', 'payments.manage', 'reports.resolve', 'privacy.handle', 'settings.edit', 'staff.manage', 'notes.write', 'emails.manage', 'promos.manage', 'content.moderate', 'notifications.send'],
  finance: ['orders.refund', 'orders.support', 'payouts.manage', 'payments.manage', 'notes.write', 'emails.manage', 'promos.manage'],
  trust: ['events.moderate', 'events.feature', 'events.review', 'users.suspend', 'hosts.verify', 'reports.resolve', 'notes.write', 'content.moderate'],
  support: ['orders.support', 'reports.resolve', 'privacy.handle', 'notes.write', 'content.moderate'],
};

export function can(role: AdminRole, permission: Permission): boolean {
  return grants[role].includes(permission);
}

export const roleLabels: Record<AdminRole, { name: string; summary: string }> = {
  owner: { name: 'Admin', summary: 'Everything, including cancelling events, settings and staff.' },
  finance: { name: 'Finance', summary: 'Refunds, payouts, payment problems, promo codes, unblocking email addresses and ticket help.' },
  trust: { name: 'Trust & safety', summary: 'Event review, moderation of events and posts, users, host verification and reports.' },
  support: { name: 'Support', summary: 'Ticket help, hiding posts, reports, staff notes and privacy requests. Can read the email log but not unblock addresses.' },
};
