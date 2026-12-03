'use server';

import { timingSafeEqual } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect, unstable_rethrow } from 'next/navigation';
import { demoEnabled } from '@/lib/demo';
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession } from '@/lib/session-token';
import type { Permission } from '@/lib/permissions';
import { currentAdmin, requirePermission } from './auth';
import { db } from './db';
import type { Admin, AdminRole, AuditEntry, EmailLog, Order, PromoCode } from './types';

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

// ---------- Sign-in ----------

const attempts = new Map<string, { count: number; until: number }>();
const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60_000;

function passwordMatches(input: string) {
  const expected = process.env.ADMIN_DEV_PASSWORD ?? '';
  if (expected.length < 12) return false;
  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function signIn(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  if (process.env.NODE_ENV === 'production') {
    return { ok: false, error: 'Dev sign-in is off in production. Connect the backend’s /admin/auth endpoints first.' };
  }
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  const lock = attempts.get(email);
  if (lock && lock.until > Date.now() && lock.count >= MAX_ATTEMPTS) {
    return { ok: false, error: 'Too many tries. Wait 15 minutes, then try again.' };
  }
  const admin = db().admins.find((a) => a.email === email && a.status === 'active');
  if (!admin || !passwordMatches(password)) {
    const count = (lock && lock.until > Date.now() ? lock.count : 0) + 1;
    attempts.set(email, { count, until: Date.now() + LOCK_MS });
    return { ok: false, error: 'That email and password don’t match a staff account.' };
  }
  attempts.delete(email);
  await startSession(admin, 'Signed in');
  redirect(safeNext(form.get('next')));
}

/** One-click demo sign-in as any active staff account; it skips the password. */
export async function demoSignIn(form: FormData) {
  if (!demoEnabled()) throw new Error('Demo sign-in is turned off. Set DEMO_MODE=true to turn it on.');
  const admin = db().admins.find((a) => a.id === String(form.get('adminId') ?? '') && a.status === 'active');
  if (!admin) throw new Error('That demo account doesn’t exist.');
  await startSession(admin, 'Signed in (demo)');
  redirect(safeNext(form.get('next')));
}

async function startSession(admin: Admin, action: string) {
  admin.lastSignInAt = new Date().toISOString();
  (await cookies()).set(SESSION_COOKIE, await signSession({ adminId: admin.id, exp: Date.now() + SESSION_TTL_SECONDS * 1000 }), {
    httpOnly: true,
    secure: process.env.NODE_ENV !== 'development',
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  log(admin, action, 'session', admin.id, admin.email);
}

function safeNext(value: FormDataEntryValue | null) {
  const next = String(value ?? '/');
  return next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

export async function signOut() {
  const admin = await currentAdmin();
  if (admin) log(admin, 'Signed out', 'session', admin.id, admin.email);
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/sign-in');
}

// ---------- Helpers ----------

function log(admin: Admin, action: string, targetType: AuditEntry['targetType'], targetId: string, targetLabel: string, detail?: string) {
  db().audit.unshift({
    id: `aud_${crypto.randomUUID().slice(0, 8)}`,
    at: new Date().toISOString(),
    adminId: admin.id,
    adminName: admin.name,
    action,
    targetType,
    targetId,
    targetLabel,
    detail,
  });
}

/** Runs a mutation with the permission check, error capture and cache refresh every action needs. */
async function mutate(permission: Permission, fn: (admin: Admin) => string | void): Promise<ActionResult> {
  let admin: Admin;
  try {
    admin = await requirePermission(permission);
  } catch (e) {
    unstable_rethrow(e); // let the signed-out redirect through
    return { ok: false, error: e instanceof Error ? e.message : 'Not allowed.' };
  }
  try {
    const message = fn(admin);
    revalidatePath('/', 'layout');
    return { ok: true, message: message || undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' };
  }
}

const field = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

function reasonFrom(form: FormData, required = true) {
  const reason = field(form, 'reason');
  if (required && reason.length < 5) throw new Error('Add a short reason (at least 5 characters). It goes in the audit log.');
  return reason;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Queues an email through the provider. Refuses addresses the provider has blocked, so staff fix the address first. */
function sendEmail(e: Omit<EmailLog, 'id' | 'sentAt' | 'status'>) {
  const blocked = db().suppressed.find((x) => x.email === e.to);
  if (blocked) {
    throw new Error(
      blocked.reason === 'bounced'
        ? `${e.to} bounced before, so the email provider won’t send to it. Check the address with the customer, then change it or unblock it.`
        : `${e.to} marked a Velo email as spam, so the email provider won’t send to it. Unblock it only if they ask you to.`,
    );
  }
  db().emails.unshift({ ...e, id: `eml_${crypto.randomUUID().slice(0, 8)}`, sentAt: new Date().toISOString(), status: 'queued' });
}

function find<T extends { id: string }>(list: T[], id: string, what: string): T {
  const item = list.find((x) => x.id === id);
  if (!item) throw new Error(`That ${what} no longer exists.`);
  return item;
}

// ---------- Events ----------

export async function suspendEvent(_p: ActionResult | null, form: FormData) {
  return mutate('events.moderate', (admin) => {
    const event = find(db().events, field(form, 'id'), 'event');
    if (event.status === 'suspended') throw new Error('This event is already suspended.');
    const reason = reasonFrom(form);
    event.status = 'suspended';
    event.suspendedReason = reason;
    event.featured = false;
    let held = 0;
    for (const p of db().payouts) {
      if (p.eventId === event.id && (p.status === 'scheduled' || p.status === 'processing')) {
        p.status = 'on_hold';
        p.holdReason = `Event suspended: ${reason}`;
        held++;
      }
    }
    log(admin, 'Suspended event', 'event', event.id, event.title, reason);
    return held ? `Event suspended and ${held} payout held.` : 'Event suspended.';
  });
}

export async function restoreEvent(_p: ActionResult | null, form: FormData) {
  return mutate('events.moderate', (admin) => {
    const event = find(db().events, field(form, 'id'), 'event');
    if (event.status !== 'suspended') throw new Error('Only suspended events can be restored.');
    const reason = reasonFrom(form);
    event.status = new Date(event.start).getTime() < Date.now() ? 'ended' : 'published';
    event.suspendedReason = undefined;
    for (const p of db().payouts) {
      if (p.eventId === event.id && p.status === 'on_hold') {
        p.status = 'scheduled';
        p.holdReason = undefined;
      }
    }
    log(admin, 'Restored event', 'event', event.id, event.title, reason);
    return 'Event is live again and its payout is back on schedule.';
  });
}

export async function toggleFeatured(_p: ActionResult | null, form: FormData) {
  return mutate('events.feature', (admin) => {
    const event = find(db().events, field(form, 'id'), 'event');
    if (!event.featured && event.status !== 'published') throw new Error('Only published events can be featured.');
    event.featured = !event.featured;
    log(admin, event.featured ? 'Featured event' : 'Unfeatured event', 'event', event.id, event.title);
    return event.featured ? 'Event is now featured on Discover.' : 'Event removed from featured.';
  });
}

// ---------- Users ----------

export async function suspendUser(_p: ActionResult | null, form: FormData) {
  return mutate('users.suspend', (admin) => {
    const user = find(db().users, field(form, 'id'), 'user');
    if (user.status === 'suspended') throw new Error('This account is already suspended.');
    const reason = reasonFrom(form);
    user.status = 'suspended';
    user.suspendedReason = reason;
    log(admin, 'Suspended user', 'user', user.id, user.name, reason);
    return 'Account suspended. They are signed out everywhere and can’t buy tickets.';
  });
}

export async function reactivateUser(_p: ActionResult | null, form: FormData) {
  return mutate('users.suspend', (admin) => {
    const user = find(db().users, field(form, 'id'), 'user');
    if (user.status === 'active') throw new Error('This account is already active.');
    const reason = reasonFrom(form);
    user.status = 'active';
    user.suspendedReason = undefined;
    log(admin, 'Reactivated user', 'user', user.id, user.name, reason);
    return 'Account reactivated.';
  });
}

// ---------- Hosts ----------

export async function reviewHost(_p: ActionResult | null, form: FormData) {
  return mutate('hosts.verify', (admin) => {
    const host = find(db().hosts, field(form, 'id'), 'host');
    const decision = field(form, 'decision');
    if (decision !== 'verified' && decision !== 'rejected') throw new Error('Pick approve or reject.');
    if (host.kyc !== 'pending') throw new Error('This host isn’t waiting for review.');
    const note = reasonFrom(form, decision === 'rejected');
    host.kyc = decision;
    host.kycNote = note || undefined;
    log(admin, decision === 'verified' ? 'Verified host' : 'Rejected host verification', 'host', host.id, host.name, note || undefined);
    return decision === 'verified' ? 'Host verified. They can sell paid tickets now.' : 'Verification rejected. The host is told why.';
  });
}

// ---------- Orders ----------

export async function refundOrder(_p: ActionResult | null, form: FormData) {
  return mutate('orders.refund', (admin) => {
    const order = find(db().orders, field(form, 'id'), 'order');
    if (order.status !== 'paid' && order.status !== 'refund_requested') throw new Error('Only paid orders can be refunded.');
    const reason = reasonFrom(form);
    refundOne(order, reason);
    log(admin, 'Refunded order', 'order', order.id, order.reference, reason);
    return 'Refund sent to Paystack. The tickets are cancelled.';
  });
}

export async function declineRefund(_p: ActionResult | null, form: FormData) {
  return mutate('orders.refund', (admin) => {
    const order = find(db().orders, field(form, 'id'), 'order');
    if (order.status !== 'refund_requested') throw new Error('There’s no refund request on this order.');
    const reason = reasonFrom(form);
    order.status = 'paid';
    log(admin, 'Declined refund request', 'order', order.id, order.reference, reason);
    return 'Refund request declined. The buyer is emailed the reason.';
  });
}

/**
 * Refund one order: void its tickets, take it out of the event's numbers, and take the host's
 * share out of the unpaid payout, or add it to what the host owes if the payout already went.
 */
function refundOne(order: Order, reason: string) {
  const { events, payouts, hosts } = db();
  order.status = 'refunded';
  order.refundReason = reason;
  order.refundedAt = new Date().toISOString();
  order.refundStatus = 'processing';
  for (const t of order.tickets) t.status = 'void';
  const event = events.find((e) => e.id === order.eventId);
  if (event) {
    event.sold = Math.max(0, event.sold - order.quantity);
    event.gross -= order.subtotal;
  }
  const unpaid = payouts.find((p) => p.eventId === order.eventId && p.status !== 'paid' && p.status !== 'cancelled');
  if (unpaid) unpaid.amount = Math.max(0, unpaid.amount - order.payout);
  else if (payouts.some((p) => p.eventId === order.eventId && p.status === 'paid')) {
    const host = hosts.find((h) => h.id === event?.hostId);
    if (host) host.balanceOwed += order.payout;
  }
}

// ---------- Payouts ----------

export async function holdPayout(_p: ActionResult | null, form: FormData) {
  return mutate('payouts.manage', (admin) => {
    const payout = find(db().payouts, field(form, 'id'), 'payout');
    if (payout.status !== 'scheduled' && payout.status !== 'processing') throw new Error('Only scheduled or processing payouts can be held.');
    const reason = reasonFrom(form);
    payout.status = 'on_hold';
    payout.holdReason = reason;
    log(admin, 'Held payout', 'payout', payout.id, `${payout.hostName} · ${payout.eventTitle}`, reason);
    return 'Payout held.';
  });
}

export async function releasePayout(_p: ActionResult | null, form: FormData) {
  return mutate('payouts.manage', (admin) => {
    const payout = find(db().payouts, field(form, 'id'), 'payout');
    if (payout.status !== 'on_hold' && payout.status !== 'failed') throw new Error('Only held or failed payouts can be released.');
    const event = db().events.find((e) => e.id === payout.eventId);
    if (event?.status === 'suspended') throw new Error('Restore the event before releasing its payout.');
    const host = db().hosts.find((h) => h.id === payout.hostId);
    if (host?.bankHistory.at(-1)?.verifiedBy === 'none' && host.bankHistory.at(-1)?.from) {
      throw new Error('The host changed bank accounts without confirming it. Confirm the change on their host page first.');
    }
    const reason = reasonFrom(form);
    const retry = payout.status === 'failed';
    payout.status = 'scheduled';
    payout.holdReason = undefined;
    payout.failureReason = undefined;
    payout.scheduledFor = new Date(Date.now() + 3600_000).toISOString();
    log(admin, retry ? 'Retried payout' : 'Released payout', 'payout', payout.id, `${payout.hostName} · ${payout.eventTitle}`, reason);
    return retry ? 'Payout queued to retry within the hour.' : 'Payout released. It goes out within the hour.';
  });
}

// ---------- Reports ----------

export async function closeReport(_p: ActionResult | null, form: FormData) {
  return mutate('reports.resolve', (admin) => {
    const report = find(db().reports, field(form, 'id'), 'report');
    if (report.status !== 'open') throw new Error('This report is already closed.');
    const decision = field(form, 'decision');
    if (decision !== 'resolved' && decision !== 'dismissed') throw new Error('Pick resolve or dismiss.');
    const reason = reasonFrom(form);
    report.status = decision;
    report.resolution = reason;
    report.resolvedBy = admin.name;
    log(admin, decision === 'resolved' ? 'Resolved report' : 'Dismissed report', 'report', report.id, report.targetLabel, reason);
    return decision === 'resolved' ? 'Report resolved.' : 'Report dismissed.';
  });
}

// ---------- Settings ----------

export async function updateSettings(_p: ActionResult | null, form: FormData) {
  return mutate('settings.edit', (admin) => {
    const commission = Number(field(form, 'commissionPercent'));
    const delay = Number(field(form, 'payoutDelayDays'));
    if (!Number.isFinite(commission) || commission < 0 || commission > 20) throw new Error('Commission must be between 0% and 20%.');
    if (!Number.isInteger(delay) || delay < 0 || delay > 30) throw new Error('Payout delay must be a whole number of days, 0 to 30.');
    const s = db().settings;
    const before = `${s.commissionPercent}% · ${s.payoutDelayDays}d · review ${s.reviewUnverifiedHosts ? 'on' : 'off'} · KYC ${s.requireKycForPaidEvents ? 'on' : 'off'}`;
    s.commissionPercent = commission;
    s.payoutDelayDays = delay;
    s.reviewUnverifiedHosts = form.get('reviewUnverifiedHosts') === 'on';
    s.requireKycForPaidEvents = form.get('requireKycForPaidEvents') === 'on';
    const after = `${s.commissionPercent}% · ${s.payoutDelayDays}d · review ${s.reviewUnverifiedHosts ? 'on' : 'off'} · KYC ${s.requireKycForPaidEvents ? 'on' : 'off'}`;
    log(admin, 'Changed platform settings', 'settings', 'platform', 'Platform settings', `${before} → ${after}`);
    return 'Settings saved. New orders use them right away.';
  });
}

// ---------- Event review ----------

export async function reviewEvent(_p: ActionResult | null, form: FormData) {
  return mutate('events.review', (admin) => {
    const event = find(db().events, field(form, 'id'), 'event');
    if (event.status !== 'in_review') throw new Error('This event isn’t waiting for review.');
    const decision = field(form, 'decision');
    if (decision !== 'approve' && decision !== 'reject') throw new Error('Pick approve or reject.');
    const reason = reasonFrom(form, decision === 'reject');
    event.status = decision === 'approve' ? 'published' : 'draft';
    event.reviewNote = decision === 'reject' ? reason : undefined;
    log(admin, decision === 'approve' ? 'Approved event' : 'Rejected event', 'event', event.id, event.title, reason || undefined);
    return decision === 'approve' ? 'Approved. The event is live and on sale.' : 'Sent back to the host as a draft with your note.';
  });
}

// ---------- Cancel and refund everyone ----------

export async function cancelEvent(_p: ActionResult | null, form: FormData) {
  return mutate('events.cancel', (admin) => {
    const { events, orders, payouts, hosts } = db();
    const event = find(events, field(form, 'id'), 'event');
    if (event.status === 'cancelled') throw new Error('This event is already cancelled.');
    if (field(form, 'confirm') !== event.title) throw new Error('Type the event name exactly to confirm.');
    const reason = reasonFrom(form);
    const mine = orders.filter((o) => o.eventId === event.id);
    const anyPaidOut = payouts.some((p) => p.eventId === event.id && p.status === 'paid');
    let refunded = 0;
    let amount = 0;
    for (const o of mine) {
      if (o.status === 'paid' || o.status === 'refund_requested') {
        // Every refund is its own Paystack call; the backend queues them and retries failures.
        o.status = 'refunded';
        o.refundReason = `Event cancelled: ${reason}`;
        o.refundedAt = new Date().toISOString();
        o.refundStatus = 'processing';
        refunded++;
        amount += o.subtotal;
      } else if (o.status === 'free') {
        o.status = 'cancelled';
      }
      for (const t of o.tickets) t.status = 'void';
    }
    const owed = anyPaidOut ? mine.filter((o) => o.refundReason?.startsWith('Event cancelled')).reduce((s, o) => s + o.payout, 0) : 0;
    for (const p of payouts) {
      if (p.eventId === event.id && p.status !== 'paid') {
        p.status = 'cancelled';
        p.holdReason = 'Event cancelled; buyers refunded.';
      }
    }
    if (owed) {
      const host = hosts.find((h) => h.id === event.hostId);
      if (host) host.balanceOwed += owed;
    }
    event.status = 'cancelled';
    event.cancelledReason = reason;
    event.featured = false;
    event.sold = 0;
    event.gross = 0;
    log(admin, 'Cancelled event and refunded everyone', 'event', event.id, event.title, `${refunded} refunds, ${amount.toLocaleString('en-NG')} naira. ${reason}`);
    return `Event cancelled. ${refunded} refund${refunded === 1 ? '' : 's'} queued with Paystack and every guest emailed.`;
  });
}

// ---------- Order support ----------

function findTicket(order: Order, code: string) {
  const t = order.tickets.find((x) => x.code === code);
  if (!t) throw new Error('That ticket isn’t on this order any more.');
  return t;
}

export async function resendTickets(_p: ActionResult | null, form: FormData) {
  return mutate('orders.support', (admin) => {
    const order = find(db().orders, field(form, 'id'), 'order');
    if (order.status === 'refunded' || order.status === 'cancelled') throw new Error('This order was refunded or cancelled, so there are no tickets to send.');
    sendEmail({ to: order.buyerEmail, userId: order.buyerId, orderId: order.id, eventId: order.eventId, kind: 'tickets', subject: `Your tickets for ${order.eventTitle}` });
    order.lastEmailedAt = new Date().toISOString();
    log(admin, 'Resent tickets', 'order', order.id, order.reference, `To ${order.buyerEmail}`);
    return `Tickets and receipt sent to ${order.buyerEmail}.`;
  });
}

export async function renameTicket(_p: ActionResult | null, form: FormData) {
  return mutate('orders.support', (admin) => {
    const order = find(db().orders, field(form, 'id'), 'order');
    const ticket = findTicket(order, field(form, 'code'));
    if (ticket.status !== 'valid') throw new Error('Only unused tickets can be changed.');
    const name = field(form, 'name');
    if (name.length < 2) throw new Error('Enter the guest’s full name.');
    const before = ticket.attendeeName;
    ticket.attendeeName = name;
    log(admin, 'Changed ticket name', 'order', order.id, order.reference, `${ticket.code}: ${before} → ${name}`);
    return 'Name updated. The ticket code stays the same.';
  });
}

export async function transferTicket(_p: ActionResult | null, form: FormData) {
  return mutate('orders.support', (admin) => {
    const order = find(db().orders, field(form, 'id'), 'order');
    const ticket = findTicket(order, field(form, 'code'));
    if (ticket.status !== 'valid') throw new Error('Only unused tickets can be moved to someone else.');
    const name = field(form, 'name');
    const email = field(form, 'email').toLowerCase();
    if (name.length < 2) throw new Error('Enter the new guest’s full name.');
    if (!EMAIL_RE.test(email)) throw new Error('Enter a valid email for the new guest.');
    const reason = reasonFrom(form);
    sendEmail({ to: email, orderId: order.id, eventId: order.eventId, kind: 'tickets', subject: `${order.buyerName} sent you a ticket for ${order.eventTitle}` });
    const old = ticket.code;
    ticket.replacedCode = old;
    ticket.code = `VELO-${crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
    ticket.attendeeName = name;
    ticket.attendeeEmail = email;
    log(admin, 'Moved ticket to someone else', 'order', order.id, order.reference, `${old} → ${ticket.code} for ${name}. ${reason}`);
    return `New ticket ${ticket.code} emailed to ${email}. The old code no longer works at the door.`;
  });
}

// ---------- Payment problems ----------

export async function settleAttempt(_p: ActionResult | null, form: FormData) {
  return mutate('payments.manage', (admin) => {
    const attempt = find(db().paymentAttempts, field(form, 'id'), 'checkout');
    if (attempt.status !== 'pending') throw new Error('This checkout is already settled.');
    const outcome = field(form, 'outcome');
    if (outcome === 'paid') {
      // Real backend: GET /transaction/verify/:reference, then run the same code as the success webhook.
      attempt.status = 'recovered';
      log(admin, 'Recovered stuck payment', 'payment', attempt.id, attempt.reference, `Paystack shows success. Tickets issued to ${attempt.buyerEmail}.`);
      return `Marked paid. Tickets issued to ${attempt.buyerEmail}.`;
    }
    attempt.status = 'abandoned';
    log(admin, 'Closed abandoned checkout', 'payment', attempt.id, attempt.reference, 'Paystack shows no successful charge.');
    return 'Closed as abandoned. Nothing was charged.';
  });
}

export async function replayWebhook(_p: ActionResult | null, form: FormData) {
  return mutate('payments.manage', (admin) => {
    const hook = find(db().webhooks, field(form, 'id'), 'webhook');
    if (hook.status !== 'failed') throw new Error('Only failed webhooks can be replayed.');
    hook.status = 'processed';
    hook.error = undefined;
    hook.attempts += 1;
    log(admin, 'Replayed webhook', 'payment', hook.id, `${hook.event} · ${hook.reference}`);
    return 'Webhook processed. Anything it should have done (like issuing tickets) is done now.';
  });
}

export async function retryRefund(_p: ActionResult | null, form: FormData) {
  return mutate('payments.manage', (admin) => {
    const order = find(db().orders, field(form, 'id'), 'order');
    if (order.refundStatus !== 'failed') throw new Error('This refund hasn’t failed.');
    const how = field(form, 'how');
    if (how === 'manual') {
      const reason = reasonFrom(form);
      order.refundStatus = 'processed';
      order.refundFailureReason = undefined;
      log(admin, 'Marked refund paid by bank transfer', 'order', order.id, order.reference, reason);
      return 'Marked as paid back by bank transfer.';
    }
    order.refundStatus = 'processing';
    order.refundFailureReason = undefined;
    log(admin, 'Retried refund', 'order', order.id, order.reference);
    return 'Refund sent to Paystack again.';
  });
}

export async function answerDispute(_p: ActionResult | null, form: FormData) {
  return mutate('payments.manage', (admin) => {
    const dispute = find(db().disputes, field(form, 'id'), 'dispute');
    if (dispute.status !== 'open') throw new Error('This dispute was already answered.');
    const decision = field(form, 'decision');
    const reason = reasonFrom(form);
    if (decision === 'contest') {
      dispute.status = 'contested';
      dispute.note = reason;
      log(admin, 'Contested chargeback', 'payment', dispute.id, dispute.reference, reason);
      return 'Evidence sent to Paystack. The bank decides, usually within 2 weeks.';
    }
    if (decision !== 'accept') throw new Error('Pick contest or accept.');
    dispute.status = 'accepted';
    dispute.note = reason;
    const order = db().orders.find((o) => o.id === dispute.orderId);
    if (order && order.status !== 'refunded') refundOne(order, `Chargeback accepted: ${reason}`);
    if (order) order.refundStatus = 'processed';
    log(admin, 'Accepted chargeback', 'payment', dispute.id, dispute.reference, reason);
    return 'Chargeback accepted. The order is refunded and its tickets voided.';
  });
}

// ---------- Hosts ----------

export async function confirmBankChange(_p: ActionResult | null, form: FormData) {
  return mutate('hosts.verify', (admin) => {
    const host = find(db().hosts, field(form, 'id'), 'host');
    const last = host.bankHistory.at(-1);
    if (!last || last.verifiedBy !== 'none') throw new Error('There’s no unconfirmed bank change.');
    const reason = reasonFrom(form);
    last.verifiedBy = 'support';
    log(admin, 'Confirmed bank change', 'host', host.id, host.name, reason);
    return 'Bank change confirmed. Payouts can go to the new account.';
  });
}

// ---------- Privacy requests ----------

export async function completePrivacyRequest(_p: ActionResult | null, form: FormData) {
  return mutate('privacy.handle', (admin) => {
    const { privacyRequests, users, orders, hosts } = db();
    const req = find(privacyRequests, field(form, 'id'), 'request');
    if (req.status !== 'pending') throw new Error('This request is already closed.');
    const decision = field(form, 'decision');
    if (decision === 'reject') {
      const reason = reasonFrom(form);
      req.status = 'rejected';
      req.note = reason;
      req.completedAt = new Date().toISOString();
      log(admin, 'Rejected privacy request', 'privacy', req.id, req.userName, reason);
      return 'Request rejected. The person is emailed your reason.';
    }
    if (req.type === 'export') {
      req.status = 'completed';
      req.completedAt = new Date().toISOString();
      log(admin, 'Sent data export', 'privacy', req.id, req.userName, `To ${req.email}`);
      return `Data export emailed to ${req.email}.`;
    }
    // Delete: anonymise the person. Orders stay (tax and accounting law) but no longer name them.
    const user = users.find((u) => u.id === req.userId);
    if (hosts.some((h) => h.userId === req.userId)) throw new Error('This person runs a host account. Close their events and settle payouts first.');
    const upcoming = orders.some((o) => o.buyerId === req.userId && o.tickets.some((t) => t.status === 'valid'));
    if (upcoming && form.get('confirmTickets') !== 'on') throw new Error('They still hold unused tickets. Tick the box to cancel them as part of the deletion.');
    const label = `deleted-${req.userId.slice(-4)}`;
    for (const o of orders) {
      if (o.buyerId !== req.userId) continue;
      o.buyerName = 'Deleted user';
      o.buyerEmail = `${label}@deleted.invalid`;
      for (const t of o.tickets) {
        if (t.status === 'valid') t.status = 'void';
        t.attendeeName = 'Deleted user';
        t.attendeeEmail = `${label}@deleted.invalid`;
      }
    }
    if (user) {
      user.name = 'Deleted user';
      user.email = `${label}@deleted.invalid`;
      user.phone = undefined;
      user.status = 'suspended';
      user.suspendedReason = 'Account deleted at the person’s request.';
    }
    req.status = 'completed';
    req.completedAt = new Date().toISOString();
    log(admin, 'Deleted account (privacy request)', 'privacy', req.id, label, 'Personal data removed; orders kept without the name for accounting.');
    req.userName = 'Deleted user';
    req.email = `${label}@deleted.invalid`;
    return 'Account deleted. Orders are kept for accounting without their name.';
  });
}

// ---------- Staff ----------

const roles: AdminRole[] = ['owner', 'finance', 'trust', 'support'];
const activeOwners = () => db().admins.filter((a) => a.role === 'owner' && a.status === 'active');

export async function inviteAdmin(_p: ActionResult | null, form: FormData) {
  return mutate('staff.manage', (admin) => {
    const name = field(form, 'name');
    const email = field(form, 'email').toLowerCase();
    const role = field(form, 'role') as AdminRole;
    if (name.length < 2) throw new Error('Enter their full name.');
    if (!/^[^\s@]+@velo\.events$/.test(email)) throw new Error('Staff need a @velo.events email.');
    if (!roles.includes(role)) throw new Error('Pick a role.');
    if (db().admins.some((a) => a.email === email)) throw new Error('Someone with that email is already on the team.');
    db().admins.push({ id: `adm_${crypto.randomUUID().slice(0, 8)}`, name, email, role, status: 'invited', invitedBy: admin.name, createdAt: new Date().toISOString() });
    log(admin, 'Invited staff', 'admin', email, name, `Role: ${role}`);
    return `Invite sent to ${email}. It expires in 72 hours.`;
  });
}

export async function changeAdminRole(_p: ActionResult | null, form: FormData) {
  return mutate('staff.manage', (admin) => {
    const target = find(db().admins, field(form, 'id'), 'staff member');
    const role = field(form, 'role') as AdminRole;
    if (!roles.includes(role)) throw new Error('Pick a role.');
    if (role === target.role) throw new Error('They already have that role.');
    if (target.role === 'owner' && target.status === 'active' && activeOwners().length === 1) throw new Error('There has to be at least one admin. Make someone else an admin first.');
    const reason = reasonFrom(form);
    const before = target.role;
    target.role = role;
    log(admin, 'Changed staff role', 'admin', target.id, target.name, `${before} → ${role}. ${reason}`);
    return `${target.name} is now ${role}.`;
  });
}

export async function setAdminStatus(_p: ActionResult | null, form: FormData) {
  return mutate('staff.manage', (admin) => {
    const target = find(db().admins, field(form, 'id'), 'staff member');
    const disable = field(form, 'status') === 'disabled';
    if (disable && target.id === admin.id) throw new Error('You can’t disable your own account.');
    if (disable && target.role === 'owner' && activeOwners().length === 1) throw new Error('There has to be at least one active admin.');
    const reason = reasonFrom(form);
    target.status = disable ? 'disabled' : 'active';
    log(admin, disable ? 'Disabled staff' : 'Re-enabled staff', 'admin', target.id, target.name, reason);
    return disable ? `${target.name} is signed out and can’t sign in.` : `${target.name} can sign in again.`;
  });
}

// ---------- Staff notes ----------

export async function addNote(_p: ActionResult | null, form: FormData) {
  return mutate('notes.write', (admin) => {
    const targetType = field(form, 'targetType');
    const targetId = field(form, 'targetId');
    const body = field(form, 'body');
    if (body.length < 3) throw new Error('Write the note first.');
    if (body.length > 2000) throw new Error('Keep notes under 2,000 characters.');
    const { users, hosts, orders } = db();
    const label =
      targetType === 'user' ? find(users, targetId, 'user').name
      : targetType === 'host' ? find(hosts, targetId, 'host').name
      : targetType === 'order' ? find(orders, targetId, 'order').reference
      : null;
    if (!label) throw new Error('Notes go on a user, host or order.');
    db().notes.push({ id: `not_${crypto.randomUUID().slice(0, 8)}`, targetType: targetType as 'user' | 'host' | 'order', targetId, adminId: admin.id, adminName: admin.name, body, at: new Date().toISOString() });
    log(admin, 'Added a note', targetType as 'user' | 'host' | 'order', targetId, label);
    return 'Note saved. Only staff can see it.';
  });
}

// ---------- Emails ----------

export async function unblockEmail(_p: ActionResult | null, form: FormData) {
  return mutate('emails.manage', (admin) => {
    const email = field(form, 'email').toLowerCase();
    const list = db().suppressed;
    const i = list.findIndex((x) => x.email === email);
    if (i < 0) throw new Error('That address isn’t blocked any more.');
    const reason = reasonFrom(form);
    const [removed] = list.splice(i, 1);
    log(admin, 'Unblocked email address', 'email', email, email, `Was blocked for ${removed!.reason === 'bounced' ? 'a bounce' : 'a spam complaint'}. ${reason}`);
    return `Velo can email ${email} again.`;
  });
}

/** Fix a mistyped buyer email, then resend the tickets to the new address. */
export async function changeOrderEmail(_p: ActionResult | null, form: FormData) {
  return mutate('orders.support', (admin) => {
    const order = find(db().orders, field(form, 'id'), 'order');
    const email = field(form, 'email').toLowerCase();
    if (!EMAIL_RE.test(email)) throw new Error('Enter a valid email.');
    if (email === order.buyerEmail) throw new Error('That’s already the email on the order.');
    const reason = reasonFrom(form);
    const before = order.buyerEmail;
    order.buyerEmail = email;
    for (const t of order.tickets) if (t.attendeeEmail === before) t.attendeeEmail = email;
    let sent = false;
    if (order.status === 'paid' || order.status === 'free' || order.status === 'refund_requested') {
      sendEmail({ to: email, userId: order.buyerId, orderId: order.id, eventId: order.eventId, kind: 'tickets', subject: `Your tickets for ${order.eventTitle}` });
      order.lastEmailedAt = new Date().toISOString();
      sent = true;
    }
    log(admin, 'Changed order email', 'order', order.id, order.reference, `${before} → ${email}. ${reason}`);
    return sent ? `Email changed and tickets sent to ${email}.` : `Email changed to ${email}.`;
  });
}

// ---------- Promo codes ----------

export async function createPromo(_p: ActionResult | null, form: FormData) {
  return mutate('promos.manage', (admin) => {
    const { promos, events } = db();
    const code = field(form, 'code').toUpperCase();
    if (!/^[A-Z0-9]{4,16}$/.test(code)) throw new Error('Codes are 4–16 letters or numbers, no spaces.');
    if (promos.some((p) => p.code === code)) throw new Error(`${code} already exists. Codes can’t be reused, even after they end.`);
    const kind = field(form, 'kind') === 'amount' ? 'amount' : 'percent';
    const value = Math.round(Number(field(form, 'value')));
    if (kind === 'percent' && !(value >= 1 && value <= 100)) throw new Error('Percent off must be between 1 and 100.');
    if (kind === 'amount' && !(value >= 100 && value <= 100_000)) throw new Error('Naira off must be between ₦100 and ₦100,000.');
    const maxRaw = field(form, 'maxDiscount');
    const maxDiscount = maxRaw ? Math.round(Number(maxRaw)) : undefined;
    if (kind === 'percent' && (!maxDiscount || maxDiscount < 100)) throw new Error('Set the most one order can save. It stops a 50% code wiping out a ₦200,000 table.');
    const limitRaw = field(form, 'usageLimit');
    const usageLimit = limitRaw ? Math.round(Number(limitRaw)) : undefined;
    if (usageLimit !== undefined && !(usageLimit >= 1)) throw new Error('Total uses must be 1 or more, or left empty for no limit.');
    const days = field(form, 'days');
    const expiresAt = days ? new Date(Date.now() + Number(days) * 86_400_000).toISOString() : undefined;
    if (days && !(Number(days) >= 1 && Number(days) <= 365)) throw new Error('Expiry must be between 1 and 365 days.');
    const eventId = field(form, 'eventId') || undefined;
    const event = eventId ? find(events, eventId, 'event') : undefined;
    const reason = reasonFrom(form);
    const promo: PromoCode = {
      id: `prm_${crypto.randomUUID().slice(0, 8)}`,
      code,
      kind,
      value,
      maxDiscount: kind === 'percent' ? maxDiscount : undefined,
      eventId: event?.id,
      eventTitle: event?.title,
      usageLimit,
      used: 0,
      discountGiven: 0,
      expiresAt,
      status: 'active',
      note: reason,
      createdBy: admin.name,
      createdAt: new Date().toISOString(),
    };
    promos.unshift(promo);
    log(admin, 'Created promo code', 'promo', promo.id, code, `${kind === 'percent' ? `${value}% off` : `₦${value.toLocaleString('en-NG')} off`}${event ? ` on ${event.title}` : ' on every paid event'}. ${reason}`);
    return `${code} is live. Buyers can use it at checkout now.`;
  });
}

export async function setPromoStatus(_p: ActionResult | null, form: FormData) {
  return mutate('promos.manage', (admin) => {
    const promo = find(db().promos, field(form, 'id'), 'promo code');
    const to = field(form, 'status');
    if (to !== 'active' && to !== 'paused' && to !== 'ended') throw new Error('Unknown status.');
    if (promo.status === 'ended') throw new Error('Ended codes can’t be turned back on. Make a new code instead.');
    if (to === 'active' && promo.usageLimit !== undefined && promo.used >= promo.usageLimit) throw new Error('This code has no uses left. Make a new code instead.');
    const reason = reasonFrom(form, to !== 'active');
    promo.status = to;
    const verb = { active: 'Turned on', paused: 'Paused', ended: 'Ended' }[to];
    log(admin, `${verb} promo code`, 'promo', promo.id, promo.code, reason || undefined);
    return { active: `${promo.code} works again.`, paused: `${promo.code} is paused. Checkout will say it isn’t valid right now.`, ended: `${promo.code} has ended for good.` }[to];
  });
}

// ---------- Posts other people can see ----------

export async function moderateContent(_p: ActionResult | null, form: FormData) {
  return mutate('content.moderate', (admin) => {
    const item = find(db().content, field(form, 'id'), 'post');
    const decision = field(form, 'decision');
    const label = `${item.kind === 'review' ? 'Review' : 'Question'} by ${item.authorName}`;
    if (decision === 'hide') {
      if (item.status === 'hidden') throw new Error('Already hidden.');
      const reason = reasonFrom(form);
      item.status = 'hidden';
      item.hiddenReason = reason;
      log(admin, item.kind === 'review' ? 'Hid review' : 'Hid question', 'content', item.id, label, `${item.eventTitle}. ${reason}`);
      return item.kind === 'review' ? 'Hidden from the host’s page. The rating no longer counts.' : 'Hidden from the live screen and the Q&A list.';
    }
    if (decision === 'restore') {
      if (item.status === 'visible') throw new Error('It’s already showing.');
      const reason = reasonFrom(form);
      item.status = 'visible';
      item.hiddenReason = undefined;
      item.flagsClearedBy = admin.name;
      log(admin, 'Restored post', 'content', item.id, label, reason);
      return 'Showing again.';
    }
    if (decision === 'keep') {
      const reason = reasonFrom(form, false);
      item.flagsClearedBy = admin.name;
      log(admin, 'Kept flagged post up', 'content', item.id, label, reason || undefined);
      return 'Left up and taken off the queue. New flags bring it back.';
    }
    throw new Error('Unknown decision.');
  });
}
