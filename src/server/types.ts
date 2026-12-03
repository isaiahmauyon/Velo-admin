// Shapes the admin console works with. Most screens still read them from the mock db; see
// docs/backend-integration.md for how each maps to the backend's /admin/v1 API. Money is whole naira.

export type AdminRole = 'owner' | 'finance' | 'trust' | 'support';

export type Admin = {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  status: 'active' | 'invited' | 'disabled';
  lastSignInAt?: string;
  invitedBy?: string;
  /** Not in the backend's AdminProfile; only the mock staff list has it. */
  createdAt?: string;
};

export type UserStatus = 'active' | 'suspended';

export type User = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  city: string;
  role: 'attendee' | 'organizer';
  status: UserStatus;
  suspendedReason?: string;
  createdAt: string;
  lastSeenAt: string;
  ticketsBought: number;
  spent: number;
};

export type KycStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export type Host = {
  id: string;
  userId: string;
  name: string;
  ownerName: string;
  email: string;
  city: string;
  kyc: KycStatus;
  kycSubmittedAt?: string;
  kycDocument?: string;
  kycNote?: string;
  bank?: { bankName: string; accountLast4: string; accountName: string };
  bankHistory: BankChange[];
  /** Money the host owes Velo, e.g. refunds after their payout already went out. Taken from the next payout. */
  balanceOwed: number;
  createdAt: string;
};

export type BankChange = {
  at: string;
  from?: string;
  to: string;
  /** How the change was confirmed with the host. */
  verifiedBy: 'otp' | 'support' | 'none';
};

export type EventStatus = 'draft' | 'in_review' | 'published' | 'suspended' | 'ended' | 'cancelled';

export type Event = {
  id: string;
  title: string;
  hostId: string;
  hostName: string;
  city: string;
  venue: string;
  category: string;
  start: string;
  status: EventStatus;
  featured: boolean;
  capacity: number;
  sold: number;
  gross: number;
  suspendedReason?: string;
  /** Why a review was rejected; the host sees it. */
  reviewNote?: string;
  cancelledReason?: string;
  createdAt: string;
};

export type OrderStatus = 'paid' | 'free' | 'refund_requested' | 'refunded' | 'cancelled';

export type TicketScan = {
  at: string;
  gate: string;
  result: 'admitted' | 'already_used' | 'void' | 'wrong_event';
  scannedBy: string;
};

export type Ticket = {
  code: string;
  tierName: string;
  attendeeName: string;
  attendeeEmail: string;
  status: 'valid' | 'used' | 'void';
  /** Set when the ticket was moved to someone else; the old code stops working. */
  replacedCode?: string;
  scans: TicketScan[];
};

export type Order = {
  id: string;
  reference: string;
  eventId: string;
  eventTitle: string;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  quantity: number;
  subtotal: number;
  fee: number;
  total: number;
  commission: number;
  payout: number;
  status: OrderStatus;
  channel: 'card' | 'bank_transfer' | 'ussd' | 'free';
  refundReason?: string;
  refundedAt?: string;
  /** Where the Paystack refund is, once one was started. */
  refundStatus?: 'processing' | 'processed' | 'failed';
  refundFailureReason?: string;
  tickets: Ticket[];
  /** When tickets or the receipt were last emailed. */
  lastEmailedAt?: string;
  createdAt: string;
};

export type PayoutStatus = 'scheduled' | 'processing' | 'paid' | 'failed' | 'on_hold' | 'cancelled';

export type Payout = {
  id: string;
  hostId: string;
  hostName: string;
  eventId: string;
  eventTitle: string;
  amount: number;
  status: PayoutStatus;
  scheduledFor: string;
  paidAt?: string;
  failureReason?: string;
  holdReason?: string;
  bankLabel: string;
};

export type ReportTargetType = 'event' | 'user' | 'host';
export type ReportReason = 'scam' | 'inappropriate' | 'spam' | 'wrong_info' | 'other';
export type ReportStatus = 'open' | 'resolved' | 'dismissed';

export type Report = {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel: string;
  reason: ReportReason;
  detail: string;
  reporterName: string;
  status: ReportStatus;
  resolution?: string;
  resolvedBy?: string;
  createdAt: string;
};

export type AuditEntry = {
  id: string;
  at: string;
  adminId: string;
  adminName: string;
  action: string;
  targetType: 'event' | 'user' | 'host' | 'order' | 'payout' | 'report' | 'settings' | 'session' | 'admin' | 'payment' | 'privacy' | 'promo' | 'email' | 'content';
  targetId: string;
  targetLabel: string;
  detail?: string;
};

export type WebhookLog = {
  id: string;
  event: 'charge.success' | 'refund.processed' | 'refund.failed' | 'transfer.success' | 'transfer.failed' | 'charge.dispute.create';
  reference: string;
  receivedAt: string;
  status: 'processed' | 'failed';
  error?: string;
  attempts: number;
};

/** A checkout that started but never got a success webhook. */
export type PaymentAttempt = {
  id: string;
  reference: string;
  eventId: string;
  eventTitle: string;
  buyerName: string;
  buyerEmail: string;
  amount: number;
  createdAt: string;
  status: 'pending' | 'abandoned' | 'recovered';
};

export type Dispute = {
  id: string;
  orderId: string;
  reference: string;
  eventTitle: string;
  buyerName: string;
  amount: number;
  reason: string;
  openedAt: string;
  /** Paystack closes it against Velo if there's no answer by then. */
  dueBy: string;
  status: 'open' | 'contested' | 'accepted' | 'won' | 'lost';
  note?: string;
};

/** Data-subject requests under the Nigeria Data Protection Act. */
export type PrivacyRequest = {
  id: string;
  userId: string;
  userName: string;
  email: string;
  type: 'export' | 'delete';
  receivedAt: string;
  dueBy: string;
  status: 'pending' | 'completed' | 'rejected';
  completedAt?: string;
  note?: string;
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
  eventId?: string;
  kind: EmailKind;
  subject: string;
  sentAt: string;
  status: 'delivered' | 'opened' | 'bounced' | 'spam_complaint' | 'queued';
  /** Why it bounced, from the provider. */
  bounceReason?: string;
};

/** The provider stops sending to an address after a hard bounce or a spam complaint. */
export type SuppressedAddress = { email: string; reason: 'bounced' | 'spam_complaint'; since: string };

/** A discount code paid for by Velo. The host still gets the full ticket price. */
export type PromoCode = {
  id: string;
  code: string;
  kind: 'percent' | 'amount';
  /** Percent off (1–100) or naira off. */
  value: number;
  /** Most naira one order can save, for percent codes. */
  maxDiscount?: number;
  /** Only for this event; every paid event when unset. */
  eventId?: string;
  eventTitle?: string;
  /** Total uses allowed across everyone. */
  usageLimit?: number;
  used: number;
  discountGiven: number;
  expiresAt?: string;
  status: 'active' | 'paused' | 'ended';
  note?: string;
  createdBy: string;
  createdAt: string;
};

/** Something an attendee wrote that other people can see. */
export type ContentItem = {
  id: string;
  kind: 'question' | 'review';
  eventId: string;
  eventTitle: string;
  hostId: string;
  hostName: string;
  userId?: string;
  authorName: string;
  text: string;
  /** Reviews only. */
  stars?: number;
  createdAt: string;
  /** How many people flagged it, and why. */
  flags: number;
  flagReasons: string[];
  status: 'visible' | 'hidden';
  hiddenReason?: string;
  /** Set when staff looked at the flags and left it up. */
  flagsClearedBy?: string;
};

export type PlatformSettings = {
  /** Velo's commission on paid tickets, as a percentage of the ticket price. */
  commissionPercent: number;
  /** Days after an event ends before its payout is released. */
  payoutDelayDays: number;
  /** New events from unverified hosts must wait for review before going live. */
  reviewUnverifiedHosts: boolean;
  /** Paid ticket sales need a verified host. */
  requireKycForPaidEvents: boolean;
};

export type Database = {
  admins: Admin[];
  users: User[];
  hosts: Host[];
  events: Event[];
  orders: Order[];
  payouts: Payout[];
  reports: Report[];
  audit: AuditEntry[];
  webhooks: WebhookLog[];
  paymentAttempts: PaymentAttempt[];
  disputes: Dispute[];
  privacyRequests: PrivacyRequest[];
  notes: Note[];
  emails: EmailLog[];
  suppressed: SuppressedAddress[];
  promos: PromoCode[];
  content: ContentItem[];
  settings: PlatformSettings;
};
