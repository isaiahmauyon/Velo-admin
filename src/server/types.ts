// Shapes shared by the console's pages and the backend mappers in ./api/mappers.ts (which also
// defines the per-screen view types). Money is whole naira.

export type AdminRole = 'owner' | 'finance' | 'trust' | 'support';

export type Admin = {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  status: 'active' | 'invited' | 'disabled';
  lastSignInAt?: string;
  /** Name of the admin who sent the invite. */
  invitedBy?: string;
  /** When an unaccepted invite (or an authenticator reset) stops working. */
  inviteExpiresAt?: string;
  createdAt?: string;
};

export type KycStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

/** One entry in the backend's admin audit log (`AdminAuditLog`). */
export type AuditEntry = {
  id: string;
  at: string;
  adminId: string;
  adminName: string;
  action: string;
  /** Lower case, e.g. event, user, host, order, payout, report, settings, admin, promo, content. */
  targetType: string;
  targetId: string;
  targetLabel: string;
  detail?: string;
  ip?: string;
};

/** A staff-only note on a user, host or order. Never shown to the customer. Notes can't be edited or deleted. */
export type Note = {
  id: string;
  targetType: 'user' | 'host' | 'order';
  targetId: string;
  adminId: string;
  adminName: string;
  body: string;
  at: string;
};

export type EmailKind = 'tickets' | 'receipt' | 'refund' | 'reminder' | 'host_broadcast' | 'sign_in' | 'payout' | 'event_cancelled' | 'privacy';

/** One email Velo sent, with what the email provider reported back. */
export type EmailLog = {
  id: string;
  to: string;
  userId?: string;
  orderId?: string;
  /** The order reference (`orderReference`), e.g. VLO-123456. */
  reference?: string;
  /** Free text on the backend, so it may be a kind the console has no label for. */
  kind: EmailKind;
  subject: string;
  sentAt: string;
  /** queued (sending) → sent (our mail server accepted it) or failed (never left) → delivered / opened / bounced / spam_complaint. */
  status: 'delivered' | 'opened' | 'bounced' | 'spam_complaint' | 'queued' | 'sent' | 'failed';
  /** Why it bounced, from the provider. */
  bounceReason?: string;
};

/** The provider stops sending to an address after a hard bounce or a spam complaint. */
export type SuppressedAddress = { email: string; reason: 'bounced' | 'spam_complaint'; since: string };
