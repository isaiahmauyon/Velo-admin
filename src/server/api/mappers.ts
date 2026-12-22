import 'server-only';
import type { Admin, AuditEntry, EmailKind, EmailLog, KycStatus, Note, SuppressedAddress } from '../types';
import { toAdmin } from './admin-profile';
import { fromKobo } from './money';
import { enumValue, list, n, obj, personName, pickBool, pickKobo, pickNum, pickStr, type Raw } from './raw';

// Every mapper from backend payloads to the shapes the events, users and hosts pages render.
//
// Most of these responses are `Map<String,Object>` in openapi, so the field names below are
// best guesses from the guide (§4.3) and the entity schemas that do exist (`Event`, `User`,
// `Payout`, `ModerationReport`, `StaffNote`, `EmailLog`, `PayoutAccountDto`). Each mapper tries
// the likely names in order and leaves a field `undefined` when nothing matches, and the pages
// hide whatever is undefined. When real payloads arrive, fix the key lists here and nowhere else.

// ---------- Events ----------

export type EventView = {
  id: string;
  /** free | paid | … as sent (lower case). */
  ticketMode?: string;
  endsAt?: string;
  title: string;
  slug?: string;
  /** Lower case EventStatus: draft, scheduled, in_review, published, live, suspended, ended, cancelled. */
  status: string;
  featured: boolean;
  city?: string;
  category?: string;
  startsAt?: string;
  venue?: string;
  hostId?: string;
  hostName?: string;
  capacity?: number;
  sold?: number;
  /** Naira. */
  gross?: number;
  commission?: number;
  suspendedReason?: string;
  reviewNote?: string;
  cancelledReason?: string;
  createdAt?: string;
};

/**
 * `AdminEventSummary` `{ id, title, slug, status, featured, city, category, ticketMode, startsAt,
 * endsAt, createdAt, hostId, hostName, sold, capacity, grossKobo, commissionKobo }`, or a full
 * `Event` (nested in an order), hence the extra keys.
 */
export function toEvent(raw: unknown): EventView | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  if (!id) return null;
  const organizer = obj(r.organizer ?? r.host);
  return {
    id,
    title: pickStr(r, 'title', 'name') ?? 'Untitled event',
    slug: pickStr(r, 'slug'),
    status: enumValue(r.status) ?? 'draft',
    featured: r.featured === true,
    city: pickStr(r, 'city'),
    category: pickStr(r, 'category', 'categoryLabel', 'topic'),
    startsAt: pickStr(r, 'startsAt', 'startAt', 'start', 'startDate'),
    endsAt: pickStr(r, 'endsAt'),
    ticketMode: enumValue(r.ticketMode),
    venue: pickStr(r, 'venue', 'venueName'),
    hostId: pickStr(r, 'hostId', 'organizerId') ?? pickStr(organizer, 'id'),
    hostName: pickStr(r, 'hostName', 'organizerName') ?? personName(organizer),
    capacity: pickNum(r, 'capacity'),
    sold: pickNum(r, 'sold', 'ticketsSold'),
    gross: pickKobo(r, 'grossKobo'),
    commission: pickKobo(r, 'commissionKobo'),
    suspendedReason: pickStr(r, 'suspendedReason', 'suspensionReason'),
    reviewNote: pickStr(r, 'reviewNote'),
    cancelledReason: pickStr(r, 'cancelledReason', 'cancellationReason', 'cancelReason'),
    createdAt: pickStr(r, 'createdAt'),
  };
}

export type EventDetail = {
  event: EventView;
  host: { id?: string; name?: string; email?: string; kyc?: KycStatus } | null;
  /** The backend sends a count, not the orders themselves. */
  orderCount?: number;
  payouts: PayoutView[];
  reports: ReportView[];
};

/** `GET /events/{id}` → `{ event, host: { id, name, email }, orders: number, payouts: Payout[], reports: ModerationReport[] }`. */
export function toEventDetail(raw: unknown): EventDetail | null {
  const r = obj(raw);
  const event = toEvent(r.event ?? r);
  if (!event) return null;
  const h = obj(r.host);
  const hostId = pickStr(h, 'id') ?? event.hostId;
  const hostName = pickStr(h, 'name') ?? personName(h) ?? event.hostName;
  const kyc = h.kyc ?? h.kycStatus;
  return {
    event: { ...event, hostId, hostName },
    host: hostId || hostName ? { id: hostId, name: hostName, email: pickStr(h, 'email'), kyc: kyc === undefined ? undefined : toKyc(kyc) } : null,
    orderCount: Array.isArray(r.orders) ? r.orders.length : pickNum(r, 'orders', 'orderCount'),
    payouts: list(r.payouts).map(toPayout).filter((p): p is PayoutView => p !== null),
    reports: list(r.reports).map(toReport).filter((x): x is ReportView => x !== null),
  };
}

export type CancelPreview = { refundOrders: number; refundAmount: number; tickets: number; clawback: number; freeOrders?: number };

/** `GET /events/{id}/cancel-preview` → `{ refundOrders, refundAmount, tickets, clawback }`. Both amounts are kobo despite the names. */
export function toCancelPreview(raw: unknown): CancelPreview {
  const r = obj(raw);
  return {
    refundOrders: pickNum(r, 'refundOrders') ?? 0,
    refundAmount: pickKobo(r, 'refundAmountKobo', 'refundAmount') ?? 0,
    tickets: pickNum(r, 'tickets') ?? 0,
    clawback: pickKobo(r, 'clawbackKobo', 'clawback') ?? 0,
    freeOrders: pickNum(r, 'freeOrders'),
  };
}

// ---------- Payouts and reports (nested in event and host detail) ----------

export type PayoutView = {
  id: string;
  status: string;
  /** Naira. */
  amount: number;
  eventId?: string;
  eventTitle?: string;
  /** The organizer profile id (for /hosts/{id}): AdminPayoutSummary `hostProfileId`. */
  hostId?: string;
  /** The host's user id (for /users/{id} and the `hostId` filter): AdminPayoutSummary `hostId`, or `Payout.host.id`. */
  hostUserId?: string;
  hostName?: string;
  hostEmail?: string;
  /** Payment provider transfer code, once the transfer started. */
  transferCode?: string;
  createdAt?: string;
  scheduledFor?: string;
  paidAt?: string;
  holdReason?: string;
  failureReason?: string;
  bankLabel?: string;
};

/**
 * A payouts list row (`AdminPayoutSummary` `{ id, hostId, hostProfileId, hostName, hostEmail, eventId,
 * eventTitle, amountKobo, status, scheduledFor, paidAt, transferCode, holdReason, failureReason,
 * createdAt }`), or the `Payout` entity nested in event and host detail (`{ id, host: User, event:
 * Event, amountKobo, … }`).
 */
export function toPayout(raw: unknown): PayoutView | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  if (!id) return null;
  const event = obj(r.event);
  const host = obj(r.host);
  return {
    id,
    status: enumValue(r.status) ?? 'scheduled',
    amount: pickKobo(r, 'amountKobo') ?? 0,
    eventId: pickStr(r, 'eventId') ?? pickStr(event, 'id'),
    eventTitle: pickStr(r, 'eventTitle') ?? pickStr(event, 'title'),
    hostId: pickStr(r, 'hostProfileId'),
    // On AdminPayoutSummary `hostId` is the user; `hostProfileId` is the profile.
    hostUserId: pickStr(r, 'hostId') ?? pickStr(host, 'id'),
    hostName: pickStr(r, 'hostName') ?? personName(host),
    hostEmail: pickStr(r, 'hostEmail') ?? pickStr(host, 'email'),
    transferCode: pickStr(r, 'transferCode'),
    createdAt: pickStr(r, 'createdAt'),
    scheduledFor: pickStr(r, 'scheduledFor'),
    paidAt: pickStr(r, 'paidAt'),
    holdReason: pickStr(r, 'holdReason'),
    failureReason: pickStr(r, 'failureReason'),
    bankLabel: pickStr(r, 'bankLabel') ?? bankLabel(obj(r.bank ?? r.payoutAccount)),
  };
}

export type ReportView = {
  id: string;
  status: string;
  targetType?: string;
  targetId?: string;
  reason?: string;
  detail: string;
  /** Name of the reported event, user or host, when the backend sends one (the entity has none). */
  targetLabel?: string;
  reporterName?: string;
  resolution?: string;
  /** The staff member who closed it (`resolvedBy`, a name). */
  resolvedBy?: string;
  closedAt?: string;
  createdAt?: string;
};

/**
 * `AdminReportRow` `{ id, targetType, targetId, targetLabel, reason, detail, status, reporterId,
 * reporterName, resolutionNote, resolvedById, resolvedBy, closedAt, createdAt }`, or the
 * `ModerationReport` entity nested in event and user detail (`reporter: User`).
 */
export function toReport(raw: unknown): ReportView | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  if (!id) return null;
  return {
    id,
    status: enumValue(r.status) ?? 'open',
    targetType: enumValue(r.targetType),
    targetId: pickStr(r, 'targetId'),
    reason: enumValue(r.reason),
    detail: pickStr(r, 'detail') ?? '',
    targetLabel: pickStr(r, 'targetLabel'),
    reporterName: pickStr(r, 'reporterName') ?? personName(obj(r.reporter)),
    resolution: pickStr(r, 'resolutionNote', 'resolution'),
    resolvedBy: pickStr(r, 'resolvedBy'),
    closedAt: pickStr(r, 'closedAt'),
    createdAt: pickStr(r, 'createdAt'),
  };
}

// ---------- Users ----------

export type UserView = {
  id: string;
  name: string;
  email: string;
  role: 'attendee' | 'organizer';
  /** active | suspended (anything else is shown as sent). */
  status: string;
  phone?: string;
  city?: string;
  suspendedReason?: string;
  createdAt?: string;
  lastSeenAt?: string;
  ticketsBought?: number;
  /** How many orders they placed (`orders`). */
  orderCount?: number;
  /** Naira, from `spentKobo`. */
  spent?: number;
};

/**
 * `UserSummary` (Map<String,Object> in openapi; the December pass added `lastSeenAt`, `spentKobo`
 * and `orders`, a count), or the `User` entity.
 */
export function toUser(raw: unknown): UserView | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  if (!id) return null;
  const email = pickStr(r, 'email') ?? '';
  const role = enumValue(r.role);
  return {
    id,
    name: personName(r) ?? (email || 'No name'),
    email,
    role: role === 'organizer' || role === 'organiser' ? 'organizer' : 'attendee',
    status: enumValue(r.status) ?? 'active',
    phone: pickStr(r, 'phone'),
    city: pickStr(r, 'city'),
    suspendedReason: pickStr(r, 'suspendedReason'),
    createdAt: pickStr(r, 'createdAt', 'joinedAt'),
    lastSeenAt: pickStr(r, 'lastSeenAt'),
    ticketsBought: pickNum(r, 'ticketsBought', 'ticketCount', 'tickets'),
    orderCount: Array.isArray(r.orders) ? r.orders.length : pickNum(r, 'orders', 'orderCount'),
    spent: pickKobo(r, 'spentKobo'),
  };
}

export type UserDetail = { user: UserView; host: HostView | null; reports: ReportView[] };

/** `GET /users/{id}` → `{ user: UserSummary, host: OrganizerProfile | null, reports: ModerationReport[] }`. */
export function toUserDetail(raw: unknown): UserDetail | null {
  const r = obj(raw);
  const user = toUser(r.user);
  if (!user) return null;
  return {
    user,
    // The page links to a hosts search by name, so the profile's id isn't needed here.
    host: r.host ? toHost(r.host, { id: user.id, ownerId: user.id, ownerName: user.name }) : null,
    reports: list(r.reports).map(toReport).filter((x): x is ReportView => x !== null),
  };
}

// ---------- Hosts ----------

export type HostView = {
  id: string;
  name: string;
  /** The owner's user id, for the link to their account. */
  userId?: string;
  ownerName?: string;
  email?: string;
  city?: string;
  kyc: KycStatus;
  kycSubmittedAt?: string;
  /** What kind of document they sent, e.g. "NIN slip". */
  kycDocument?: string;
  kycNote?: string;
  bank?: { bankName: string; accountLast4?: string; accountName?: string };
  payoutAccount?: PayoutIdentityView;
  /** The list endpoint may flag an unconfirmed bank change; detail sends `bankRisk` instead. */
  bankUnconfirmed?: boolean;
  events?: number;
  /** Naira. */
  gross?: number;
  balanceOwed?: number;
  createdAt?: string;
  /** The owner's last activity, when the row carries it. */
  lastSeenAt?: string;
};

export type PayoutIdentityView = {
  legalName?: string; accountName?: string; bvnLast4?: string; identityVerifiedAt?: string;
  identityDueAt?: string; selfieVerifiedAt?: string; reviewStatus?: string; reviewNote?: string;
  frozen: boolean; pendingChange?: { bankName?: string; last4?: string; accountName?: string; requestedAt?: string; activatesAt?: string; needsReview: boolean };
};
export function toPayoutIdentity(raw: unknown): PayoutIdentityView | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = obj(raw); const pc = obj(r.pendingChange);
  return { legalName: pickStr(r,'legalName'), accountName: pickStr(r,'accountName'), bvnLast4: pickStr(r,'bvnLast4'), identityVerifiedAt: pickStr(r,'identityVerifiedAt'), identityDueAt: pickStr(r,'identityDueAt'), selfieVerifiedAt: pickStr(r,'selfieVerifiedAt'), reviewStatus: enumValue(r.reviewStatus), reviewNote: pickStr(r,'reviewNote'), frozen: pickBool(r,'frozen') ?? false, pendingChange: Object.keys(pc).length ? { bankName: pickStr(pc,'bankName'), last4: pickStr(pc,'last4'), accountName: pickStr(pc,'accountName'), requestedAt: pickStr(pc,'requestedAt'), activatesAt: pickStr(pc,'activatesAt'), needsReview: pickBool(pc,'needsReview') ?? false } : undefined };
}

export function toKyc(v: unknown): KycStatus {
  const k = enumValue(v);
  if (k === 'verified' || k === 'approved') return 'verified';
  if (k === 'pending' || k === 'submitted' || k === 'in_review' || k === 'under_review') return 'pending';
  if (k === 'rejected' || k === 'declined') return 'rejected';
  return 'unverified';
}

function bankLabel(b: Raw): string | undefined {
  const name = pickStr(b, 'bankName', 'bank');
  const last4 = pickStr(b, 'last4', 'accountLast4', 'accountNumberLast4') ?? pickStr(b, 'accountNumber')?.slice(-4);
  if (!name && !last4) return pickStr(b, 'label', 'accountName');
  return [name, last4 && `••${last4}`].filter(Boolean).join(' ');
}

function toBank(raw: Raw): HostView['bank'] {
  // Nested (`bank`, `payoutAccount` as PayoutAccountDto) or flattened onto the host.
  const b = obj(raw.bank ?? raw.payoutAccount ?? raw.bankAccount);
  const src = Object.keys(b).length ? b : raw;
  const bankName = pickStr(src, 'bankName');
  if (!bankName) return undefined;
  return {
    bankName,
    accountLast4: pickStr(src, 'last4', 'accountLast4', 'accountNumberLast4') ?? pickStr(src, 'accountNumber')?.slice(-4),
    accountName: pickStr(src, 'accountName'),
  };
}

/** A hosts list row `{ id, name, email, kyc, events, balanceOwed }`, or an `OrganizerProfile` (shape not published). */
export function toHost(raw: unknown, fallback: { ownerId?: string; ownerName?: string; id?: string } = {}): HostView | null {
  const r = obj(raw);
  const owner = obj(r.owner ?? r.user);
  const id = pickStr(r, 'id') ?? fallback.id;
  if (!id) return null;
  return {
    id,
    name: pickStr(r, 'name', 'displayName', 'businessName') ?? fallback.ownerName ?? 'Unnamed host',
    userId: pickStr(r, 'userId', 'ownerId') ?? pickStr(owner, 'id') ?? fallback.ownerId,
    ownerName: pickStr(r, 'ownerName') ?? personName(owner) ?? fallback.ownerName,
    email: pickStr(r, 'email') ?? pickStr(owner, 'email'),
    city: pickStr(r, 'city'),
    kyc: toKyc(r.kyc ?? r.kycStatus ?? (pickBool(r, 'verified') ? 'verified' : undefined)),
    kycSubmittedAt: pickStr(r, 'kycSubmittedAt'),
    kycDocument: pickStr(r, 'kycDocument', 'kycDocumentType', 'documentType'),
    kycNote: pickStr(r, 'kycNote', 'kycReason', 'kycRejectionReason'),
    bank: toBank(r),
    payoutAccount: toPayoutIdentity(r.payoutAccount),
    bankUnconfirmed: pickBool(r, 'bankUnconfirmed', 'bankRisk'),
    events: Array.isArray(r.events) ? r.events.length : pickNum(r, 'events', 'eventsCount', 'eventCount'),
    gross: pickKobo(r, 'grossKobo'),
    // The guide lists the hosts row as `balanceOwed` with no unit. Read as kobo, the backend's default.
    balanceOwed: pickKobo(r, 'balanceOwedKobo', 'balanceOwed'),
    createdAt: pickStr(r, 'createdAt'),
    lastSeenAt: pickStr(r, 'lastSeenAt') ?? pickStr(owner, 'lastSeenAt'),
  };
}

/**
 * One entry of `bankHistory` on `GET /hosts/{id}`: `AdminBankChange`. The audit names the type but
 * openapi doesn't publish its fields, so these are the expected names; toBankChange still reads the
 * older `BankAccountHistory` keys as a fallback.
 */
export type AdminBankChange = {
  id?: string;
  bankName?: string;
  accountName?: string;
  accountLast4?: string;
  previousBankName?: string;
  previousAccountLast4?: string;
  changedAt?: string;
  /** otp | support, or null while unconfirmed. */
  verifiedBy?: string | null;
  confirmedAt?: string | null;
  /** The staff member who confirmed it by phone, for `support`. */
  confirmedByName?: string | null;
};

export type BankChangeView = {
  at?: string;
  from?: string;
  to: string;
  accountName?: string;
  confirmed: boolean;
  /** How it was confirmed, when the backend says. */
  method?: 'otp' | 'support';
  confirmedAt?: string;
  confirmedBy?: string;
};

const joinBank = (name?: string, last4?: string) => (name || last4 ? [name, last4 && `••${last4}`].filter(Boolean).join(' ') : undefined);

/** `AdminBankChange` (see above), or the older `BankAccountHistory` shape. */
export function toBankChange(raw: unknown): BankChangeView | null {
  const r = obj(raw) as Raw & AdminBankChange;
  const label = (v: unknown) => (typeof v === 'string' ? v.trim() || undefined : v && typeof v === 'object' ? bankLabel(obj(v)) : undefined);
  const to = joinBank(pickStr(r, 'bankName'), pickStr(r, 'accountLast4', 'last4')) ?? label(r.to ?? r.newAccount ?? r.account) ?? bankLabel(r);
  if (!to) return null;
  const by = enumValue(r.verifiedBy ?? r.confirmedBy ?? r.verification ?? r.method);
  const method = by === 'otp' ? 'otp' : by === 'support' || by === 'staff' || by === 'admin' ? 'support' : undefined;
  const flag = pickBool(r, 'confirmed', 'verified');
  const confirmedAt = pickStr(r, 'confirmedAt', 'verifiedAt');
  return {
    at: pickStr(r, 'changedAt', 'at', 'createdAt'),
    from: joinBank(pickStr(r, 'previousBankName'), pickStr(r, 'previousAccountLast4')) ?? label(r.from ?? r.previousAccount ?? r.oldAccount),
    to,
    accountName: pickStr(r, 'accountName'),
    confirmed: method !== undefined || flag === true || (flag === undefined && !!confirmedAt),
    method,
    confirmedAt,
    confirmedBy: pickStr(r, 'confirmedByName'),
  };
}

export type HostDetail = {
  host: HostView;
  owner: UserView | null;
  /** The backend sends a count, not the events themselves. */
  eventCount?: number;
  payouts: PayoutView[];
  /** Oldest first. */
  bankHistory: BankChangeView[];
  bankRisk: boolean;
  payoutAccount?: PayoutIdentityView;
};

/** `GET /hosts/{id}` → `{ host: OrganizerProfile | null, owner: UserSummary, events: number, payouts, bankHistory, bankRisk }`. */
export function toHostDetail(raw: unknown, id: string): HostDetail | null {
  const r = obj(raw);
  const owner = toUser(r.owner);
  const host = toHost(r.host ?? {}, { id, ownerId: owner?.id, ownerName: owner?.name });
  if (!host || (!r.host && !owner)) return null;
  const bankHistory = list(r.bankHistory)
    .map(toBankChange)
    .filter((b): b is BankChangeView => b !== null)
    .sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  return {
    host: { ...host, email: host.email ?? owner?.email },
    owner,
    eventCount: Array.isArray(r.events) ? r.events.length : (pickNum(r, 'events', 'eventCount') ?? host.events),
    payouts: list(r.payouts)
      .map(toPayout)
      .filter((p): p is PayoutView => p !== null)
      .sort((a, b) => (b.scheduledFor ?? '').localeCompare(a.scheduledFor ?? '')),
    bankHistory,
    bankRisk: r.bankRisk === true,
    payoutAccount: toPayoutIdentity(r.payoutAccount),
  };
}

// ---------- Staff notes and emails ----------

/** `StaffNote` `{ id, targetType, targetId, adminId, adminName, body, createdAt }`. */
export function toNote(raw: unknown): Note | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  const body = pickStr(r, 'body');
  if (!id || !body) return null;
  const type = enumValue(r.targetType);
  return {
    id,
    targetType: type === 'host' || type === 'order' ? type : 'user',
    targetId: pickStr(r, 'targetId') ?? '',
    adminId: pickStr(r, 'adminId') ?? '',
    adminName: pickStr(r, 'adminName') ?? 'Staff',
    body,
    at: pickStr(r, 'createdAt', 'at') ?? new Date(0).toISOString(),
  };
}

const EMAIL_STATUSES: EmailLog['status'][] = ['delivered', 'opened', 'bounced', 'spam_complaint', 'queued', 'sent', 'failed'];

/** `EmailLog` `{ id, recipient, subject, kind, orderReference, status, bounceReason, createdAt }`. */
export function toEmail(raw: unknown): EmailLog | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  if (!id) return null;
  const status = enumValue(r.status) as EmailLog['status'] | undefined;
  return {
    id,
    to: pickStr(r, 'recipient', 'to') ?? '',
    // Free text on the backend; the card falls back to the raw value for kinds it has no label for.
    kind: (enumValue(r.kind) ?? 'receipt') as EmailKind,
    subject: pickStr(r, 'subject') ?? '(no subject)',
    sentAt: pickStr(r, 'createdAt', 'sentAt') ?? new Date(0).toISOString(),
    status: status && EMAIL_STATUSES.includes(status) ? status : 'queued',
    bounceReason: pickStr(r, 'bounceReason'),
    reference: pickStr(r, 'orderReference', 'reference'),
    userId: pickStr(r, 'userId'),
    orderId: pickStr(r, 'orderId'),
  };
}

/** `SuppressedEmail` `{ email, reason, createdAt }`; `reason` is free text. */
export function toSuppressed(raw: unknown): SuppressedAddress | null {
  const r = obj(raw);
  const email = pickStr(r, 'email');
  if (!email) return null;
  return {
    email,
    reason: /spam|complain/i.test(pickStr(r, 'reason') ?? '') ? 'spam_complaint' : 'bounced',
    since: pickStr(r, 'createdAt', 'since') ?? new Date(0).toISOString(),
  };
}

// ---------- Orders and tickets (guide §4.4) ----------
//
// List rows are the typed `AdminOrderSummary`; order detail is still `Map<String,Object>`. The keys
// below cover that flattened summary (`eventId`, `buyerName`, `subtotalKobo` …) and the `TicketOrder` entity
// (`event: Event`, `buyer: User`, `code`, `reference`, `subtotalKobo`, `feeKobo`, `totalKobo`,
// `earningsKobo`, `channel`, `status`, `refundedAt`, `lines`), whichever arrives.

/**
 * What the console shows: paid, free, refund_requested, refunded, cancelled, failed, expired,
 * awaiting_payment (TicketOrder `PENDING`). `SETTLED` (paid out to the host) shows as paid.
 */
export type OrderStatusView = string;

export type OrderView = {
  id: string;
  /** The payment provider reference, or the order code when there's no reference. */
  reference: string;
  status: OrderStatusView;
  eventId?: string;
  eventTitle?: string;
  buyerId?: string;
  buyerName?: string;
  buyerEmail?: string;
  quantity?: number;
  /** card | bank_transfer | ussd (free orders have none). */
  channel?: string;
  /** Naira. */
  subtotal?: number;
  fee?: number;
  total?: number;
  commission?: number;
  /** What the host gets (`earningsKobo`). */
  payout?: number;
  refunded?: number;
  refundReason?: string;
  refundedAt?: string;
  /** processing | processed | failed, when the backend says where the provider refund is. */
  refundStatus?: string;
  refundFailureReason?: string;
  lastEmailedAt?: string;
  createdAt?: string;
  paidAt?: string;
  /** The nested `Event` when the payload has one, for the event card on the order page. */
  event?: EventView;
};

const CHANNELS: Record<string, string> = { card: 'card', bank_transfer: 'bank_transfer', bank: 'bank_transfer', transfer: 'bank_transfer', ussd: 'ussd' };

function orderStatus(r: Raw, total: number | undefined): OrderStatusView {
  const raw = enumValue(r.status);
  const refundRequested = pickBool(r, 'refundRequested') === true || enumValue(obj(r.refundRequest ?? r.refund).status) === 'requested';
  if (raw === 'refund_requested' || (refundRequested && (raw === 'paid' || raw === 'settled'))) return 'refund_requested';
  if (raw === 'paid' || raw === 'settled' || raw === 'confirmed' || raw === 'completed') return total === 0 ? 'free' : 'paid';
  if (raw === 'pending') return 'awaiting_payment';
  if (raw === 'canceled') return 'cancelled';
  return raw ?? 'unknown';
}

/** One row of `GET /orders` or the `order` of `GET /orders/{id}`. */
export function toOrder(raw: unknown): OrderView | null {
  const r = obj(raw);
  const id = pickStr(r, 'id', 'orderId');
  if (!id) return null;
  const eventRaw = obj(r.event);
  const buyer = obj(r.buyer ?? r.user);
  const refund = obj(r.refundRequest ?? r.refund);
  const lines = list(r.lines);
  const lineQty = lines.reduce((sum, l) => sum + (pickNum(l, 'quantity', 'qty') ?? 0), 0);
  const total = pickKobo(r, 'totalKobo');
  const event = typeof r.event === 'object' && pickStr(eventRaw, 'id') ? (toEvent(eventRaw) ?? undefined) : undefined;
  const channel = enumValue(r.channel);
  return {
    id,
    reference: pickStr(r, 'reference', 'code', 'ref') ?? id.slice(0, 8).toUpperCase(),
    status: orderStatus(r, total),
    eventId: pickStr(r, 'eventId') ?? event?.id,
    eventTitle: pickStr(r, 'eventTitle') ?? (typeof r.event === 'string' ? (r.event as string) : event?.title),
    buyerId: pickStr(r, 'buyerId', 'userId') ?? pickStr(buyer, 'id'),
    buyerName: pickStr(r, 'buyerName') ?? personName(buyer),
    buyerEmail: pickStr(r, 'buyerEmail', 'email') ?? pickStr(buyer, 'email'),
    quantity: pickNum(r, 'quantity', 'ticketCount', 'ticketsCount') ?? (typeof r.tickets === 'number' ? r.tickets : Array.isArray(r.tickets) ? r.tickets.length : lineQty || undefined),
    channel: channel ? (CHANNELS[channel] ?? channel) : undefined,
    // `AdminOrderSummary` money is all `…Kobo`. The unsuffixed `subtotal` / `fee` / `total` are
    // deprecated and going away, so they're never read.
    subtotal: pickKobo(r, 'subtotalKobo'),
    fee: pickKobo(r, 'feeKobo'),
    total,
    commission: pickKobo(r, 'commissionKobo'),
    payout: pickKobo(r, 'earningsKobo'),
    refunded: pickKobo(r, 'refundedKobo'),
    refundReason: pickStr(r, 'refundReason') ?? pickStr(refund, 'reason'),
    refundedAt: pickStr(r, 'refundedAt') ?? pickStr(refund, 'refundedAt', 'processedAt'),
    refundStatus: refundStage(enumValue(r.refundStatus) ?? enumValue(refund.status)),
    refundFailureReason: pickStr(r, 'refundFailureReason') ?? pickStr(refund, 'failureReason', 'lastError', 'error'),
    lastEmailedAt: pickStr(r, 'lastEmailedAt', 'ticketsSentAt'),
    createdAt: pickStr(r, 'createdAt'),
    paidAt: pickStr(r, 'paidAt'),
    event,
  };
}

/** Badge key for a refund stage (see `refundStage`). A refund keeps the order `paid`, so this sits next to the order status. */
export const refundBadge = (stage: string | undefined): string | undefined =>
  stage === 'requested' ? 'refund_requested' : stage === 'failed' ? 'refund_failed' : stage === 'processed' ? 'refunded' : undefined;

/**
 * Latest refund's status, as the backend sends it: `requested` (sent to the payment provider, waiting for it to
 * confirm), `processed` (confirmed) or `failed` (`refundFailureReason` says why). Undefined when null.
 */
function refundStage(v: string | undefined): 'requested' | 'processed' | 'failed' | undefined {
  return v === 'requested' || v === 'processed' || v === 'failed' ? v : undefined;
}

export type TicketView = {
  id?: string;
  code: string;
  attendeeName?: string;
  attendeeEmail?: string;
  /** valid | used | transferred | refunded | cancelled | transfer_pending | unconfirmed */
  status: string;
  tierName?: string;
  replacedCode?: string;
};

/** `{ id, code, attendeeName, attendeeEmail, status }` from `GET /orders/{id}`. */
export function toTicket(raw: unknown): TicketView | null {
  const r = obj(raw);
  const code = pickStr(r, 'code', 'ticketCode', 'ticketNumber');
  if (!code) return null;
  const status = enumValue(r.status) ?? 'valid';
  return {
    id: pickStr(r, 'id', 'ticketId'),
    code,
    attendeeName: pickStr(r, 'attendeeName', 'attendee', 'name') ?? personName(obj(r.holder)),
    attendeeEmail: pickStr(r, 'attendeeEmail', 'email'),
    status: status === 'pending' ? 'unconfirmed' : status === 'checked_in' ? 'used' : status,
    tierName: pickStr(r, 'tierName', 'tier') ?? pickStr(obj(r.tier), 'name'),
    replacedCode: pickStr(r, 'replacedCode', 'previousCode'),
  };
}

export type ScanView = {
  /** admitted | already_used | void | wrong_event, or the raw value. */
  result: string;
  at?: string;
  gate?: string;
  scannedBy?: string;
  ticketId?: string;
  ticketCode?: string;
};

const SCAN_RESULTS: Record<string, string> = {
  ok: 'admitted', admitted: 'admitted', success: 'admitted', valid: 'admitted', checked_in: 'admitted',
  already: 'already_used', already_used: 'already_used', duplicate: 'already_used', used: 'already_used',
  invalid: 'void', void: 'void', rejected: 'void',
  wrong_event: 'wrong_event',
};

/** `TicketScan` (not published). Check-in answers `ok | already | invalid`, so those are mapped too. */
export function toScan(raw: unknown): ScanView | null {
  const r = obj(raw);
  const ticket = obj(r.ticket);
  const result = enumValue(r.result ?? r.outcome ?? r.status);
  const at = pickStr(r, 'scannedAt', 'at', 'createdAt', 'checkedInAt');
  if (!result && !at) return null;
  return {
    result: (result && SCAN_RESULTS[result]) ?? result ?? 'admitted',
    at,
    gate: pickStr(r, 'gate', 'door', 'device'),
    scannedBy: pickStr(r, 'scannedBy', 'scannedByName', 'staffName', 'checkerName') ?? personName(obj(r.scanner ?? r.staff)),
    ticketId: pickStr(r, 'ticketId') ?? pickStr(ticket, 'id'),
    ticketCode: pickStr(r, 'ticketCode', 'code') ?? pickStr(ticket, 'code'),
  };
}

export type DisputeView = {
  id: string;
  /** open | contested | accepted | won | lost */
  status: string;
  orderId?: string;
  reference?: string;
  eventTitle?: string;
  buyerName?: string;
  /** Naira. */
  amount?: number;
  reason?: string;
  openedAt?: string;
  dueBy?: string;
  resolvedAt?: string;
  note?: string;
};

/** The `Dispute` entity `{ id, providerId, order: TicketOrder, amountKobo, reason, status, dueBy, resolvedAt, createdAt }`. */
export function toDispute(raw: unknown): DisputeView | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  if (!id) return null;
  const order = toOrder(r.order);
  return {
    id,
    status: enumValue(r.status) ?? 'open',
    orderId: pickStr(r, 'orderId') ?? order?.id,
    reference: pickStr(r, 'reference', 'orderReference') ?? order?.reference,
    eventTitle: pickStr(r, 'eventTitle') ?? order?.eventTitle,
    buyerName: pickStr(r, 'buyerName') ?? order?.buyerName,
    amount: pickKobo(r, 'amountKobo'),
    reason: pickStr(r, 'reason'),
    openedAt: pickStr(r, 'createdAt', 'openedAt'),
    dueBy: pickStr(r, 'dueBy'),
    resolvedAt: pickStr(r, 'resolvedAt'),
    note: pickStr(r, 'note', 'response', 'responseNote', 'resolutionNote'),
  };
}

export type OrderDetail = { order: OrderView; tickets: TicketView[]; scans: ScanView[]; disputes: DisputeView[] };

/** `GET /orders/{id}` and `GET /tickets/{code}` → `{ order, tickets, scans, disputes }`. */
export function toOrderDetail(raw: unknown): OrderDetail | null {
  const r = obj(raw);
  const order = toOrder(r.order);
  if (!order) return null;
  const tickets = list(r.tickets).map(toTicket).filter((t): t is TicketView => t !== null);
  return {
    order: { ...order, quantity: order.quantity ?? (tickets.length || undefined) },
    tickets,
    scans: list(r.scans)
      .map(toScan)
      .filter((x): x is ScanView => x !== null)
      .sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')),
    disputes: list(r.disputes).map(toDispute).filter((d): d is DisputeView => d !== null),
  };
}

export type TicketLookup =
  | { kind: 'order'; detail: OrderDetail; code: string }
  /** A free or RSVP ticket with no order: `{ ticketId, code, eventId }`. */
  | { kind: 'ticket'; ticketId?: string; code: string; eventId?: string };

/** `GET /tickets/{code}`: an order detail, or `{ ticketId, code, eventId }` for free/RSVP tickets. */
export function toTicketLookup(raw: unknown, code: string): TicketLookup | null {
  const r = obj(raw);
  const detail = r.order ? toOrderDetail(r) : null;
  if (detail) return { kind: 'order', detail, code };
  const ticketId = pickStr(r, 'ticketId', 'id');
  const eventId = pickStr(r, 'eventId');
  if (!ticketId && !eventId) return null;
  return { kind: 'ticket', ticketId, code: pickStr(r, 'code') ?? code, eventId };
}

// ---------- Event attendees ----------

export type AttendeeView = {
  ticketId: string;
  code?: string;
  name?: string;
  email?: string;
  userId?: string;
  tier?: string;
  /** valid | used | transferred | refunded | cancelled | unconfirmed …, as toTicket normalises them. */
  status: string;
  /** Null for free RSVPs, which have no order. */
  orderId?: string;
  orderReference?: string;
  registeredAt?: string;
  checkedInAt?: string;
};

/** `AdminAttendee` `{ ticketId, code, name, email, userId, tierId, tier, status, orderId, orderReference, registeredAt, checkedInAt }`. */
export function toAttendee(raw: unknown): AttendeeView | null {
  const r = obj(raw);
  const ticketId = pickStr(r, 'ticketId');
  if (!ticketId) return null;
  const status = enumValue(r.status) ?? 'valid';
  const checkedInAt = pickStr(r, 'checkedInAt');
  return {
    ticketId,
    code: pickStr(r, 'code'),
    name: pickStr(r, 'name'),
    email: pickStr(r, 'email'),
    userId: pickStr(r, 'userId'),
    tier: pickStr(r, 'tier'),
    status: status === 'pending' ? 'unconfirmed' : status === 'checked_in' || (status === 'valid' && checkedInAt) ? 'used' : status,
    orderId: pickStr(r, 'orderId'),
    orderReference: pickStr(r, 'orderReference'),
    registeredAt: pickStr(r, 'registeredAt'),
    checkedInAt,
  };
}

// ---------- Payouts list ----------

export type PayoutTotals = Record<'scheduled' | 'processing' | 'paid' | 'failed' | 'on_hold' | 'cancelled', number | undefined>;

/**
 * `GET /payouts/totals` → `{ scheduled, processing, paid, failed, on_hold, cancelled }` (Map<String,Long>).
 * Every value is a kobo sum (no suffix on the keys). A status the backend leaves out stays undefined
 * and its tile shows a dash.
 */
export function toPayoutTotals(raw: unknown): PayoutTotals {
  const r = obj(raw);
  const read = (...keys: string[]) => {
    for (const k of keys) {
      const m = pickKobo(r, k);
      if (m !== undefined) return m;
    }
    return undefined;
  };
  return {
    scheduled: read('scheduled', 'SCHEDULED'),
    processing: read('processing', 'PROCESSING'),
    paid: read('paid', 'PAID'),
    failed: read('failed', 'FAILED'),
    on_hold: read('on_hold', 'onHold', 'ON_HOLD'),
    cancelled: read('cancelled', 'CANCELLED'),
  };
}

// ---------- Payment checks ----------

export type WebhookView = {
  id: string;
  event: string;
  reference?: string;
  receivedAt?: string;
  /** failed when `lastError` is set, otherwise processed. `PaymentEvent` has no status of its own. */
  status: 'processed' | 'failed';
  error?: string;
  attempts?: number;
  signatureValid?: boolean;
};

/** `PaymentEvent` `{ id, eventKey, eventType, reference, payload, signatureValid, attempts, lastError, receivedAt }`. */
export function toWebhook(raw: unknown): WebhookView | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  if (!id) return null;
  const error = pickStr(r, 'lastError', 'error');
  const st = enumValue(r.status);
  return {
    id,
    event: pickStr(r, 'eventType', 'event', 'type') ?? 'unknown',
    reference: pickStr(r, 'reference'),
    receivedAt: pickStr(r, 'receivedAt', 'createdAt'),
    status: st === 'failed' || (!st && error) ? 'failed' : 'processed',
    error,
    attempts: pickNum(r, 'attempts'),
    signatureValid: pickBool(r, 'signatureValid'),
  };
}

export type FailedRefundView = {
  id: string;
  orderId?: string;
  reference?: string;
  buyerName?: string;
  /** Naira. */
  amount?: number;
  failureReason?: string;
  createdAt?: string;
};

/** `RefundRequest` (not published): `{ id, order | orderId, amountKobo, status, reason, failureReason, createdAt }` guessed. */
export function toFailedRefund(raw: unknown): FailedRefundView | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  if (!id) return null;
  const order = r.order && typeof r.order === 'object' ? toOrder(r.order) : null;
  return {
    id,
    orderId: pickStr(r, 'orderId') ?? order?.id,
    reference: pickStr(r, 'reference', 'orderReference') ?? order?.reference,
    buyerName: pickStr(r, 'buyerName') ?? order?.buyerName ?? personName(obj(r.user ?? r.requester)),
    amount: pickKobo(r, 'amountKobo') ?? order?.subtotal,
    failureReason: pickStr(r, 'failureReason', 'lastError', 'error', 'providerMessage'),
    createdAt: pickStr(r, 'createdAt', 'failedAt'),
  };
}

/**
 * One of `stuckCheckouts` on `GET /payments/problems`: a payment attempt that started but never
 * heard back from the payment provider. openapi types the response as a map, so the keys are expected names.
 * `id` is the attempt id that `POST /payments/attempts/{id}/verify` takes.
 */
export type StuckCheckoutView = {
  id: string;
  reference?: string;
  orderId?: string;
  eventId?: string;
  eventTitle?: string;
  buyerName?: string;
  buyerEmail?: string;
  /** Naira. */
  amount?: number;
  startedAt?: string;
};

export function toStuckCheckout(raw: unknown): StuckCheckoutView | null {
  const r = obj(raw);
  const id = pickStr(r, 'id', 'attemptId');
  if (!id) return null;
  const order = r.order && typeof r.order === 'object' ? toOrder(r.order) : null;
  return {
    id,
    reference: pickStr(r, 'reference', 'orderReference') ?? order?.reference,
    orderId: pickStr(r, 'orderId') ?? order?.id,
    eventId: pickStr(r, 'eventId') ?? order?.eventId,
    eventTitle: pickStr(r, 'eventTitle') ?? order?.eventTitle,
    buyerName: pickStr(r, 'buyerName') ?? order?.buyerName,
    buyerEmail: pickStr(r, 'buyerEmail', 'email') ?? order?.buyerEmail,
    amount: pickKobo(r, 'amountKobo') ?? order?.total,
    startedAt: pickStr(r, 'createdAt', 'startedAt', 'initializedAt'),
  };
}

export type PaymentProblems = {
  /** A count: the webhook list below has the rows. */
  failedWebhooks: number;
  /** How many checkouts are stuck; `stuckCheckouts` lists them when the backend sends the list. */
  stuck: number;
  stuckCheckouts: StuckCheckoutView[];
  openDisputes: DisputeView[];
  failedRefunds: FailedRefundView[];
};

/**
 * `GET /payments/problems` → `{ failedWebhooks: number, stuck: number, stuckCheckouts: [...],
 * openDisputes: Dispute[], failedRefunds: RefundRequest[] }`.
 */
export function toPaymentProblems(raw: unknown): PaymentProblems {
  const r = obj(raw);
  const count = (v: unknown) => (Array.isArray(v) ? v.length : (pickNum({ v }, 'v') ?? 0));
  const stuckCheckouts = list(r.stuckCheckouts).map(toStuckCheckout).filter((x): x is StuckCheckoutView => x !== null);
  return {
    failedWebhooks: count(r.failedWebhooks),
    stuck: Math.max(count(r.stuck ?? r.stuckCheckouts), stuckCheckouts.length),
    stuckCheckouts,
    openDisputes: list(r.openDisputes).map(toDispute).filter((d): d is DisputeView => d !== null),
    failedRefunds: list(r.failedRefunds).map(toFailedRefund).filter((x): x is FailedRefundView => x !== null),
  };
}

/** `VerifyResponse` `{ status, reference, orderId, ticketIds, amountKobo, message }`. */
export function toVerifyResult(raw: unknown): { status?: string; message?: string; orderId?: string; tickets: number } {
  const r = obj(raw);
  return { status: enumValue(r.status), message: pickStr(r, 'message'), orderId: pickStr(r, 'orderId'), tickets: Array.isArray(r.ticketIds) ? r.ticketIds.length : 0 };
}

// ---------- Privacy requests (guide §4.4) ----------

export type PrivacyView = {
  id: string;
  userId?: string;
  userName: string;
  email?: string;
  type: 'export' | 'delete';
  /** `OPEN` on the backend shows as pending. */
  status: 'pending' | 'completed' | 'rejected';
  receivedAt?: string;
  /** The legal deadline. When the backend leaves it out, 30 days after `receivedAt` (NDPA). */
  dueBy?: string;
  completedAt?: string;
  note?: string;
};

const DAY_MS = 86_400_000;

/** `PrivacyRequest` `{ id, user: User, kind: EXPORT|DELETE, status: OPEN|COMPLETED|REJECTED, receivedAt, dueBy, completedAt, resolutionNote }`. */
export function toPrivacyRequest(raw: unknown): PrivacyView | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  if (!id) return null;
  const user = obj(r.user);
  const kind = enumValue(r.kind ?? r.type);
  const status = enumValue(r.status);
  const receivedAt = pickStr(r, 'receivedAt', 'createdAt');
  const received = receivedAt ? Date.parse(receivedAt) : NaN;
  return {
    id,
    userId: pickStr(r, 'userId') ?? pickStr(user, 'id'),
    userName: pickStr(r, 'userName') ?? personName(user) ?? pickStr(r, 'email') ?? pickStr(user, 'email') ?? 'Unknown person',
    email: pickStr(r, 'email') ?? pickStr(user, 'email'),
    type: kind === 'delete' || kind === 'deletion' ? 'delete' : 'export',
    status: status === 'completed' || status === 'done' ? 'completed' : status === 'rejected' ? 'rejected' : 'pending',
    receivedAt,
    dueBy: pickStr(r, 'dueBy') ?? (Number.isFinite(received) ? new Date(received + 30 * DAY_MS).toISOString() : undefined),
    completedAt: pickStr(r, 'completedAt'),
    note: pickStr(r, 'resolutionNote', 'note'),
  };
}

// ---------- Posts: Q&A questions and host reviews (guide §4.5) ----------

export type ContentView = {
  id: string;
  kind: 'question' | 'review';
  text: string;
  hidden: boolean;
  flags: number;
  flagReasons: string[];
  stars?: number;
  createdAt?: string;
  authorName?: string;
  userId?: string;
  eventId?: string;
  eventTitle?: string;
  hostId?: string;
  hostName?: string;
  hiddenReason?: string;
  /** Set when staff looked at the flags and kept it up ("keep"). */
  flagsClearedBy?: string;
  flagsCleared: boolean;
};

/**
 * Guide: `{ id, kind, text, hidden, flagCount, createdAt }`. Everything else (author, event, host,
 * stars, flag reasons) is read in case the backend sends it, and hidden when it doesn't.
 */
export function toContent(raw: unknown): ContentView | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  if (!id) return null;
  const event = obj(r.event);
  const host = obj(r.host ?? event.organizer);
  const author = obj(r.author ?? r.user);
  const status = enumValue(r.status);
  const reasons = Array.isArray(r.flagReasons) ? r.flagReasons : Array.isArray(r.flags) ? r.flags : [];
  const flagReasons = reasons.map((x) => (typeof x === 'string' ? x : pickStr(obj(x), 'reason', 'label') ?? '')).filter(Boolean);
  const clearedBy = pickStr(r, 'flagsClearedBy', 'keptBy');
  const stars = pickNum(r, 'stars', 'rating');
  return {
    id,
    kind: enumValue(r.kind ?? r.type) === 'review' ? 'review' : 'question',
    text: pickStr(r, 'text', 'body', 'comment', 'question') ?? '',
    hidden: pickBool(r, 'hidden') ?? status === 'hidden',
    flags: pickNum(r, 'flagCount', 'flags') ?? flagReasons.length,
    flagReasons,
    stars: stars === undefined ? undefined : Math.max(0, Math.min(5, Math.round(stars))),
    createdAt: pickStr(r, 'createdAt'),
    authorName: pickStr(r, 'authorName') ?? (pickBool(r, 'anonymous') ? 'Anonymous' : personName(author)),
    userId: pickStr(r, 'userId', 'authorId') ?? pickStr(author, 'id'),
    eventId: pickStr(r, 'eventId') ?? pickStr(event, 'id'),
    eventTitle: pickStr(r, 'eventTitle') ?? pickStr(event, 'title'),
    hostId: pickStr(r, 'hostId') ?? pickStr(host, 'id'),
    hostName: pickStr(r, 'hostName') ?? pickStr(host, 'name') ?? personName(host),
    hiddenReason: pickStr(r, 'hiddenReason', 'moderationNote'),
    flagsClearedBy: clearedBy,
    flagsCleared: pickBool(r, 'flagsCleared', 'kept') ?? Boolean(clearedBy ?? pickStr(r, 'flagsClearedAt')),
  };
}

// ---------- Promo codes (guide §4.5) ----------

export type PromoView = {
  id: string;
  code: string;
  kind: 'percent' | 'amount';
  /** Percent off (1–100), or naira off for `amount` codes. */
  value: number;
  /** Naira. Most one order can save, for percent codes. */
  maxDiscount?: number;
  eventId?: string;
  eventTitle?: string;
  usageLimit?: number;
  used: number;
  /** Naira Velo has paid in discounts. */
  discountGiven: number;
  expiresAt?: string;
  status: 'active' | 'paused' | 'ended';
  note?: string;
  createdBy?: string;
  createdAt?: string;
};

/**
 * `PromoCode` `{ id, code, kind: PERCENT|AMOUNT, value, maxDiscountKobo, eventId, usageLimit,
 * usedCount, discountGivenKobo, expiresAt, status, createdAt }`. An `amount` code's `value` is
 * kobo like every other amount (assumed; the entity doesn't say).
 */
export function toPromo(raw: unknown): PromoView | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  const code = pickStr(r, 'code');
  if (!id || !code) return null;
  const kind = enumValue(r.kind) === 'amount' ? 'amount' : 'percent';
  const value = pickNum(r, 'value') ?? 0;
  const status = enumValue(r.status);
  const event = obj(r.event);
  return {
    id,
    code,
    kind,
    value: kind === 'amount' ? fromKobo(value) : value,
    maxDiscount: pickKobo(r, 'maxDiscountKobo'),
    eventId: pickStr(r, 'eventId') ?? pickStr(event, 'id'),
    eventTitle: pickStr(r, 'eventTitle') ?? pickStr(event, 'title'),
    usageLimit: pickNum(r, 'usageLimit'),
    used: pickNum(r, 'usedCount', 'used') ?? 0,
    discountGiven: pickKobo(r, 'discountGivenKobo') ?? 0,
    expiresAt: pickStr(r, 'expiresAt'),
    status: status === 'paused' || status === 'ended' ? status : 'active',
    note: pickStr(r, 'note', 'reason'),
    createdBy: pickStr(r, 'createdByName', 'createdBy'),
    createdAt: pickStr(r, 'createdAt'),
  };
}

export type PromoList = { items: PromoView[]; totals: { active: number; used: number; given: number } };

/** `GET /promos` → `{ items: PromoCode[], active, used, discountGiven }`; totals fall back to summing the items. */
export function toPromoList(raw: unknown): PromoList {
  const r = obj(raw);
  const items = list(Array.isArray(raw) ? raw : r.items)
    .map(toPromo)
    .filter((p): p is PromoView => p !== null);
  const given = pickNum(r, 'discountGivenKobo');
  return {
    items,
    totals: {
      active: pickNum(r, 'active') ?? items.filter((p) => p.status === 'active').length,
      used: pickNum(r, 'used') ?? items.reduce((sum, p) => sum + p.used, 0),
      given: given === undefined ? items.reduce((sum, p) => sum + p.discountGiven, 0) : fromKobo(given),
    },
  };
}

// ---------- Platform settings (guide §4.5) ----------

export type SettingsView = {
  /** Whole percent, 0–20 (the backend stores an integer). */
  commissionPercent: number;
  payoutDelayDays: number;
  reviewUnverifiedHosts: boolean;
  requireKycForPaidEvents: boolean;
  selfieThresholdKobo: number;
  bankChangeHoldHours: number;
  identityGraceDays: number;
  updatedAt?: string;
  /**
   * False when the backend response was missing any of the four settings. The form then refuses to
   * save, so a changed or broken response can't write 0% commission and safety toggles off platform-wide.
   */
  complete: boolean;
};

/** `PlatformSettings` `{ id, commissionPercent, payoutDelayDays, reviewUnverifiedHosts, requireKycForPaidEvents, updatedAt }`. */
export function toSettings(raw: unknown): SettingsView {
  const r = obj(raw);
  const commission = pickNum(r, 'commissionPercent');
  const delay = pickNum(r, 'payoutDelayDays');
  const review = pickBool(r, 'reviewUnverifiedHosts');
  const kyc = pickBool(r, 'requireKycForPaidEvents');
  const threshold = pickNum(r, 'selfieThresholdKobo');
  const hold = pickNum(r, 'bankChangeHoldHours');
  const grace = pickNum(r, 'identityGraceDays');
  return {
    commissionPercent: n(commission),
    payoutDelayDays: n(delay),
    reviewUnverifiedHosts: review ?? false,
    requireKycForPaidEvents: kyc ?? false,
    selfieThresholdKobo: threshold ?? 50000000,
    bankChangeHoldHours: hold ?? 48,
    identityGraceDays: grace ?? 14,
    updatedAt: pickStr(r, 'updatedAt'),
    complete: commission !== undefined && delay !== undefined && review !== undefined && kyc !== undefined && threshold !== undefined && hold !== undefined && grace !== undefined,
  };
}

// ---------- Staff and audit (guide §4.2, §4.5) ----------

/**
 * `AdminProfile` `{ id, name, email, role, status, lastSignInAt, createdAt, invitedById, invitedBy,
 * inviteExpiresAt }`; null for a role the console doesn't know.
 */
export function toStaff(raw: unknown): Admin | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  const email = pickStr(r, 'email');
  if (!id || !email) return null;
  return toAdmin({
    id,
    email,
    name: pickStr(r, 'name') ?? email,
    role: pickStr(r, 'role') ?? '',
    status: pickStr(r, 'status') ?? '',
    lastSignInAt: pickStr(r, 'lastSignInAt'),
    createdAt: pickStr(r, 'createdAt'),
    invitedBy: pickStr(r, 'invitedBy'),
    inviteExpiresAt: pickStr(r, 'inviteExpiresAt'),
  });
}

/** `AdminAuditLog` `{ id, at, adminId, adminName, action, targetType, targetId, targetLabel, detail, ip, userAgent }`. */
export function toAuditEntry(raw: unknown): AuditEntry | null {
  const r = obj(raw);
  const id = pickStr(r, 'id');
  if (!id) return null;
  return {
    id,
    at: pickStr(r, 'at', 'createdAt') ?? new Date(0).toISOString(),
    adminId: pickStr(r, 'adminId') ?? '',
    adminName: pickStr(r, 'adminName') ?? pickStr(r, 'adminEmail') ?? 'Someone',
    action: pickStr(r, 'action') ?? 'Changed something',
    targetType: enumValue(r.targetType) ?? '',
    targetId: pickStr(r, 'targetId') ?? '',
    targetLabel: pickStr(r, 'targetLabel') ?? pickStr(r, 'targetId') ?? '',
    detail: pickStr(r, 'detail', 'details'),
    ip: pickStr(r, 'ip', 'ipAddress'),
  };
}
