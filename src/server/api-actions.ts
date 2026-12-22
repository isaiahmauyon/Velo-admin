'use server';

import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { roleLabels, type Permission } from '@/lib/permissions';
import type { ActionResult } from './action-result';
import { adminFetch } from './api/client';
import { ApiError, errorMessage } from './api/errors';
import { toPromo, toStaff, toVerifyResult } from './api/mappers';
import { isUuid, obj, pickStr } from './api/raw';
import type { Admin, AdminRole } from './types';
import { requirePermission } from './auth';
import { previewNotification, sendNotification, type NotificationAudience } from './api/notifications';

// Every mutation in the console, sent to the backend's Admin API (guide §4.2–§4.5). The backend
// checks the permission again, validates the reason and writes the audit log, so nothing is
// logged here. Sign-in and sign-out live in ./auth-actions.ts.

/** A problem with what the admin typed; its message is shown as is. */
class Invalid extends Error {}

/** Runs one backend mutation with the permission check, error capture and page refresh every action needs. */
async function call(permission: Permission, fn: (admin: Admin) => Promise<string>): Promise<ActionResult> {
  let admin: Admin;
  try {
    admin = await requirePermission(permission);
  } catch (e) {
    unstable_rethrow(e); // let the signed-out redirect through
    return { ok: false, error: e instanceof Error ? e.message : 'Not allowed.' };
  }
  try {
    const message = await fn(admin);
    revalidatePath('/', 'layout'); // the page and the sidebar badges
    return { ok: true, message };
  } catch (e) {
    unstable_rethrow(e); // adminFetch redirects to /sign-in when the session has expired
    if (e instanceof Invalid) return { ok: false, error: e.message };
    if (e instanceof ApiError && e.status === 403) return { ok: false, error: e.message || 'You don’t have permission to do that.' };
    return { ok: false, error: errorMessage(e) };
  }
}

const field = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

function idFrom(form: FormData, what: string) {
  const id = field(form, 'id');
  if (!isUuid(id)) throw new Invalid(`That ${what} no longer exists.`);
  return id;
}

/** The backend needs 5+ characters wherever a reason is required. */
function reasonFrom(form: FormData, required = true) {
  const reason = field(form, 'reason');
  if (required && reason.length < 5) throw new Invalid('Add a short reason (at least 5 characters). It goes in the audit log.');
  if (!required && reason && reason.length < 5) throw new Invalid('Make the note at least 5 characters, or leave it empty.');
  return reason;
}

const post = (path: string, body?: unknown, idempotencyKey?: string) => adminFetch<unknown>(path, { method: 'POST', body, idempotencyKey });
const patch = (path: string, body: unknown) => adminFetch<unknown>(path, { method: 'PATCH', body });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type NotificationPreviewResult =
  | { ok: true; recipients: number; withDevices: number }
  | { ok: false; error: string };

function notificationAudience(value: string): NotificationAudience {
  if (value === 'ALL' || value === 'ATTENDEES' || value === 'ORGANIZERS' || value === 'EVENT_GUESTS' || value === 'USERS') return value;
  throw new Invalid('Pick an audience.');
}

function notificationBody(form: FormData) {
  const audience = notificationAudience(field(form, 'audience'));
  const eventId = field(form, 'eventId');
  const userText = field(form, 'userIds');
  const userIds = userText
    ? userText.split(/[\n,\s]+/).map((id) => id.trim()).filter(Boolean)
    : undefined;

  if (audience === 'EVENT_GUESTS' && !isUuid(eventId)) throw new Invalid('Choose an event for event guests.');
  if (audience === 'USERS') {
    if (!userIds?.length) throw new Invalid('Add at least one user ID.');
    if (userIds.length > 500) throw new Invalid('Choose no more than 500 users.');
    if (userIds.some((id) => !isUuid(id))) throw new Invalid('Every user ID must be a valid UUID.');
  }
  return { audience, eventId: audience === 'EVENT_GUESTS' ? eventId : undefined, userIds: audience === 'USERS' ? userIds : undefined };
}

export async function previewNotificationAction(_p: NotificationPreviewResult | null, form: FormData): Promise<NotificationPreviewResult> {
  try {
    await requirePermission('notifications.send');
    const body = notificationBody(form);
    const result = await previewNotification(body);
    return { ok: true, recipients: result.recipients, withDevices: result.withDevices };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof Invalid) return { ok: false, error: e.message };
    if (e instanceof ApiError && e.status === 403) return { ok: false, error: e.message || 'You don’t have permission to do that.' };
    return { ok: false, error: errorMessage(e) };
  }
}

export async function sendNotificationAction(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('notifications.send', async () => {
    const audienceBody = notificationBody(form);
    const title = field(form, 'title');
    const message = field(form, 'message');
    const actionUrl = field(form, 'actionUrl');
    const reason = reasonFrom(form);
    if (!title) throw new Invalid('Add a title.');
    if (title.length > 80) throw new Invalid('The title can be at most 80 characters.');
    if (!message) throw new Invalid('Add a message.');
    if (message.length > 300) throw new Invalid('The message can be at most 300 characters.');
    if (actionUrl && (!actionUrl.startsWith('/') || actionUrl.startsWith('//'))) throw new Invalid('The link must be a Velo path starting with /.');
    const push = field(form, 'push') === 'true';
    const result = await sendNotification({
      ...audienceBody,
      title,
      message,
      actionUrl: actionUrl || undefined,
      push,
      reason,
    });
    return `Notification queued for ${result.recipients} recipient${result.recipients === 1 ? '' : 's'}${result.push ? ' with push enabled' : ' without push'}.`;
  });
}

/** "4 Dec 2026, 14:30" in Lagos time, or undefined for a missing or bad date. */
const lagosDateTime = (iso: string | undefined) =>
  iso && !Number.isNaN(Date.parse(iso)) ? new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' }).format(new Date(iso)) : undefined;

/**
 * An Idempotency-Key for the @Idempotent endpoints, from the `nonce` the page made when it rendered
 * plus what was typed. A retry after a timeout replays the first request instead of acting twice,
 * while correcting the reason after an error gets a fresh key instead of IDEMPOTENCY_KEY_REUSED.
 */
function idempotencyKey(form: FormData, ...parts: string[]) {
  return createHash('sha256').update([field(form, 'nonce'), ...parts].join('\n')).digest('hex').slice(0, 40);
}

// ---------- Events ----------

export async function suspendEvent(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('events.moderate', async () => {
    const id = idFrom(form, 'event');
    await post(`/admin/v1/events/${id}/suspend`, { reason: reasonFrom(form) });
    return 'Event suspended. Sales stopped and its payout is held.';
  });
}

export async function restoreEvent(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('events.moderate', async () => {
    const id = idFrom(form, 'event');
    await post(`/admin/v1/events/${id}/restore`, { reason: reasonFrom(form) });
    return 'Event restored.';
  });
}

/** Fields: `id`, `featured` ("true" to feature, "false" to unfeature). */
export async function setEventFeatured(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('events.feature', async () => {
    const id = idFrom(form, 'event');
    const featured = field(form, 'featured') === 'true';
    const reason = field(form, 'reason');
    await post(`/admin/v1/events/${id}/feature`, reason ? { featured, reason } : { featured });
    return featured ? 'Event is now featured on Discover.' : 'Event removed from featured.';
  });
}

/** Fields: `id`, `decision` (approve | reject), `reason` (required to reject). */
export async function reviewEvent(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('events.review', async () => {
    const id = idFrom(form, 'event');
    const decision = field(form, 'decision');
    if (decision !== 'approve' && decision !== 'reject') throw new Invalid('Pick approve or reject.');
    const reason = reasonFrom(form, decision === 'reject');
    await post(`/admin/v1/events/${id}/review`, reason ? { decision, reason } : { decision });
    return decision === 'approve' ? 'Approved. The event is live and on sale.' : 'Sent back to the host as a draft with your note.';
  });
}

/** Fields: `id`, `title` (to check `confirm` before sending), `confirm`, `reason`, `nonce` (see idempotencyKey). */
export async function cancelEvent(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('events.cancel', async () => {
    const id = idFrom(form, 'event');
    const confirm = field(form, 'confirm');
    const title = field(form, 'title');
    if (title && confirm !== title) throw new Invalid('Type the event name exactly to confirm.');
    const reason = reasonFrom(form);
    const result = await post(`/admin/v1/events/${id}/cancel`, { reason, confirm }, idempotencyKey(form, id, confirm, reason));
    const refunded = typeof (result as { refunded?: unknown })?.refunded === 'number' ? (result as { refunded: number }).refunded : null;
    return refunded === null
      ? 'Event cancelled. Refunds are queued with the payment provider and every guest is emailed.'
      : `Event cancelled. ${refunded} refund${refunded === 1 ? '' : 's'} queued with the payment provider and every guest emailed.`;
  });
}

// ---------- Users ----------

export async function suspendUser(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('users.suspend', async () => {
    const id = idFrom(form, 'account');
    await post(`/admin/v1/users/${id}/suspend`, { reason: reasonFrom(form) });
    return 'Account suspended. They are signed out everywhere and can’t buy tickets.';
  });
}

export async function reactivateUser(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('users.suspend', async () => {
    const id = idFrom(form, 'account');
    await post(`/admin/v1/users/${id}/reactivate`, { reason: reasonFrom(form) });
    return 'Account reactivated.';
  });
}

// ---------- Hosts ----------

/** Fields: `id`, `decision` (verified | rejected), `reason` (required to reject). */
export async function reviewHost(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('hosts.verify', async () => {
    const id = idFrom(form, 'host');
    const decision = field(form, 'decision');
    if (decision !== 'verified' && decision !== 'rejected') throw new Invalid('Pick approve or reject.');
    const reason = reasonFrom(form, decision === 'rejected');
    await post(`/admin/v1/hosts/${id}/kyc`, reason ? { decision, reason } : { decision });
    return decision === 'verified' ? 'Host verified. They can sell paid tickets now.' : 'Verification rejected. The host is told why.';
  });
}

export async function confirmBankChange(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('hosts.verify', async () => {
    const id = idFrom(form, 'host');
    await post(`/admin/v1/hosts/${id}/bank/confirm`, { reason: reasonFrom(form) });
    return 'Bank change confirmed. Payouts can go to the new account.';
  });
}

// ---------- Payouts ----------

export async function holdPayout(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('payouts.manage', async () => {
    const id = idFrom(form, 'payout');
    await post(`/admin/v1/payouts/${id}/hold`, { reason: reasonFrom(form) });
    return 'Payout held. Nothing goes out until someone releases it.';
  });
}

/** Releases a held payout or retries a failed one. Fields: `id`, `reason`, `nonce`, `retry` ("true" for a failed one). */
export async function releasePayout(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('payouts.manage', async () => {
    const id = idFrom(form, 'payout');
    const reason = reasonFrom(form);
    await post(`/admin/v1/payouts/${id}/release`, { reason }, idempotencyKey(form, id, reason));
    return field(form, 'retry') === 'true' ? 'Payout queued to try again.' : 'Payout released.';
  });
}

// ---------- Orders and tickets ----------

/** Fields: `id`, `reason`, `nonce`. Idempotent, like cancelling an event. */
export async function refundOrder(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('orders.refund', async () => {
    const id = idFrom(form, 'order');
    const reason = reasonFrom(form);
    await post(`/admin/v1/orders/${id}/refund`, { reason }, idempotencyKey(form, id, reason));
    return 'Refund sent to the payment provider. The tickets are cancelled.';
  });
}

export async function declineRefund(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('orders.refund', async () => {
    const id = idFrom(form, 'order');
    await post(`/admin/v1/orders/${id}/refund/decline`, { reason: reasonFrom(form) });
    return 'Refund request declined. The buyer is emailed the reason.';
  });
}

/** Marks a failed refund as paid back by hand (bank transfer). Needs `payments.manage`. */
export async function manualRefund(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('payments.manage', async () => {
    const id = idFrom(form, 'order');
    await post(`/admin/v1/orders/${id}/refund/manual`, { reason: reasonFrom(form) });
    return 'Marked as paid back by bank transfer.';
  });
}

/** Fields: `id`, `email` (shown in the message only). */
export async function resendTickets(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('orders.support', async () => {
    const id = idFrom(form, 'order');
    await post(`/admin/v1/orders/${id}/resend`);
    const email = field(form, 'email');
    return email ? `Tickets and receipt sent to ${email}.` : 'Tickets and receipt sent again.';
  });
}

function codeFrom(form: FormData) {
  const code = field(form, 'code');
  if (!code) throw new Invalid('That ticket isn’t on this order any more.');
  return encodeURIComponent(code);
}

/** Fields: `id`, `code`, `name`. */
export async function renameTicket(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('orders.support', async () => {
    const id = idFrom(form, 'order');
    const code = codeFrom(form);
    const name = field(form, 'name');
    if (name.length < 2) throw new Invalid('Enter the guest’s full name.');
    await patch(`/admin/v1/orders/${id}/tickets/${code}`, { attendeeName: name });
    return 'Name updated. The ticket code stays the same.';
  });
}

/** Fields: `id`, `code`, `name`, `email`, `reason`. */
export async function transferTicket(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('orders.support', async () => {
    const id = idFrom(form, 'order');
    const code = codeFrom(form);
    const name = field(form, 'name');
    const email = field(form, 'email').toLowerCase();
    if (name.length < 2) throw new Invalid('Enter the new guest’s full name.');
    if (!EMAIL_RE.test(email)) throw new Invalid('Enter a valid email for the new guest.');
    await post(`/admin/v1/orders/${id}/tickets/${code}/transfer`, { name, email, reason: reasonFrom(form) });
    return `Ticket moved and emailed to ${email}. The old code no longer works at the door.`;
  });
}

/** Fields: `id`, `email`, `reason`. */
export async function changeOrderEmail(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('orders.support', async () => {
    const id = idFrom(form, 'order');
    const email = field(form, 'email').toLowerCase();
    if (!EMAIL_RE.test(email)) throw new Invalid('Enter a valid email address.');
    await patch(`/admin/v1/orders/${id}/email`, { email, reason: reasonFrom(form) });
    return `Email changed to ${email}.`;
  });
}

// ---------- Payment checks ----------

export async function replayWebhook(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('payments.manage', async () => {
    const id = idFrom(form, 'webhook');
    await post(`/admin/v1/payments/webhooks/${id}/replay`);
    return 'Webhook processed again. Anything it should have done (like issuing tickets) is done now.';
  });
}

/** Asks the payment provider whether a checkout was paid, and issues the tickets if it was. Field: `id`. */
export async function verifyPayment(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('payments.manage', async () => {
    const id = idFrom(form, 'checkout');
    const r = toVerifyResult(await post(`/admin/v1/payments/attempts/${id}/verify`));
    if (r.message) return r.message;
    if (r.tickets) return `The provider confirmed payment. ${r.tickets} ticket${r.tickets === 1 ? '' : 's'} issued.`;
    return r.status ? `Payment status: ${r.status.replace(/_/g, ' ')}.` : 'Payment checked.';
  });
}

/** Fields: `id`, `decision` (contest | accept), `reason`. */
export async function respondToDispute(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('payments.manage', async () => {
    const id = idFrom(form, 'chargeback');
    const decision = field(form, 'decision');
    if (decision !== 'contest' && decision !== 'accept') throw new Invalid('Pick contest or accept.');
    await post(`/admin/v1/disputes/${id}/respond`, { decision, reason: reasonFrom(form) });
    return decision === 'contest' ? 'Evidence sent to the payment provider. The bank decides, usually within 2 weeks.' : 'Chargeback accepted. The order is refunded and its tickets voided.';
  });
}

// ---------- Staff notes and emails ----------

/** Fields: `targetType` (user | host | order), `targetId`, `body` (3–2,000 characters). */
export async function addNote(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('notes.write', async () => {
    const targetType = field(form, 'targetType');
    const targetId = field(form, 'targetId');
    const body = field(form, 'body');
    if (targetType !== 'user' && targetType !== 'host' && targetType !== 'order') throw new Invalid('Notes go on a user, host or order.');
    if (!isUuid(targetId)) throw new Invalid(`That ${targetType} no longer exists.`);
    if (body.length < 3) throw new Invalid('Write the note first.');
    if (body.length > 2000) throw new Invalid('Keep notes under 2,000 characters.');
    await post('/admin/v1/notes', { targetType: targetType.toUpperCase(), targetId, body });
    return 'Note saved. Only staff can see it.';
  });
}

/** Fields: `email`, `reason`. `DELETE /emails/suppressed/{email}` with a `{ reason }` body. */
export async function unblockEmail(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('emails.manage', async () => {
    const email = field(form, 'email').toLowerCase();
    if (!email.includes('@')) throw new Invalid('That address isn’t blocked any more.');
    await adminFetch(`/admin/v1/emails/suppressed/${encodeURIComponent(email)}`, { method: 'DELETE', body: { reason: reasonFrom(form) } });
    return `Velo can email ${email} again.`;
  });
}

// ---------- Reports ----------

/** Fields: `id`, `decision` (resolved | dismissed), `reason`. */
export async function closeReport(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('reports.resolve', async () => {
    const id = idFrom(form, 'report');
    const decision = field(form, 'decision');
    if (decision !== 'resolved' && decision !== 'dismissed') throw new Invalid('Pick resolve or dismiss.');
    await post(`/admin/v1/reports/${id}/close`, { decision, reason: reasonFrom(form) });
    return decision === 'resolved' ? 'Report resolved.' : 'Report dismissed.';
  });
}

// ---------- Privacy requests ----------

/**
 * Fields: `id`, `decision` (complete | reject), `reason` (required to reject), `type` (export |
 * delete, for the message), `email`, `confirmTickets` ("on" when ticked, delete requests only).
 */
export async function completePrivacyRequest(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('privacy.handle', async () => {
    const id = idFrom(form, 'request');
    const decision = field(form, 'decision');
    if (decision !== 'complete' && decision !== 'reject') throw new Invalid('Pick complete or reject.');
    if (decision === 'reject') {
      await post(`/admin/v1/privacy-requests/${id}/complete`, { decision, reason: reasonFrom(form) });
      return 'Request rejected. The person is emailed your reason.';
    }
    const isDelete = field(form, 'type') === 'delete';
    await post(`/admin/v1/privacy-requests/${id}/complete`, isDelete ? { decision, confirmTickets: form.get('confirmTickets') === 'on' } : { decision });
    if (isDelete) return 'Account deleted. Orders are kept for accounting without their name.';
    const email = field(form, 'email');
    return email ? `Export marked as sent to ${email}.` : 'Export marked as sent.';
  });
}

// ---------- Posts ----------

/** Fields: `id`, `decision` (hide | restore | keep), `kind` (question | review, for the message), `reason` (required to hide or restore). */
export async function moderateContent(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('content.moderate', async () => {
    const id = idFrom(form, 'post');
    const decision = field(form, 'decision');
    if (decision !== 'hide' && decision !== 'restore' && decision !== 'keep') throw new Invalid('Pick hide, show again or keep up.');
    const reason = reasonFrom(form, decision !== 'keep');
    await post(`/admin/v1/content/${id}/moderate`, reason ? { decision, reason } : { decision });
    if (decision === 'keep') return 'Left up and taken off the queue. New flags bring it back.';
    if (decision === 'restore') return 'Showing again.';
    return field(form, 'kind') === 'review' ? 'Hidden from the host’s page. The rating no longer counts.' : 'Hidden from the live screen and the Q&A list.';
  });
}

// ---------- Promo codes ----------

const intFrom = (form: FormData, name: string) => {
  const raw = field(form, name);
  return raw ? Math.round(Number(raw)) : undefined;
};

/**
 * Fields: `code`, `kind` (percent | amount), `value` (percent, or naira off), `maxDiscount`
 * (naira), `usageLimit`, `eventId`, `days` (ends after), `reason`. Money goes up in kobo.
 */
export async function createPromo(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('promos.manage', async () => {
    const code = field(form, 'code').toUpperCase();
    if (!/^[A-Z0-9]{4,16}$/.test(code)) throw new Invalid('Codes are 4–16 letters or numbers, no spaces.');
    const kind = field(form, 'kind') === 'amount' ? 'amount' : 'percent';
    const value = intFrom(form, 'value') ?? NaN;
    if (kind === 'percent' && !(value >= 1 && value <= 100)) throw new Invalid('Percent off must be between 1 and 100.');
    if (kind === 'amount' && !(value >= 100 && value <= 100_000)) throw new Invalid('Naira off must be between ₦100 and ₦100,000.');
    const maxDiscount = intFrom(form, 'maxDiscount');
    if (kind === 'percent' && !(maxDiscount !== undefined && maxDiscount >= 100)) throw new Invalid('Set the most one order can save (₦100 or more). It stops a 50% code wiping out a ₦200,000 table.');
    const usageLimit = intFrom(form, 'usageLimit');
    if (usageLimit !== undefined && !(usageLimit >= 1)) throw new Invalid('Total uses must be 1 or more, or left empty for no limit.');
    const days = intFrom(form, 'days');
    if (days !== undefined && !(days >= 1 && days <= 365)) throw new Invalid('Expiry must be between 1 and 365 days.');
    const eventId = field(form, 'eventId') || undefined;
    if (eventId && !isUuid(eventId)) throw new Invalid('That event no longer exists.');
    const reason = reasonFrom(form);
    const created = toPromo(
      await post('/admin/v1/promos', {
        code,
        kind,
        value: kind === 'amount' ? value * 100 : value,
        ...(kind === 'percent' ? { maxDiscount: maxDiscount! * 100 } : {}),
        ...(eventId ? { eventId } : {}),
        ...(usageLimit !== undefined ? { usageLimit } : {}),
        ...(days !== undefined ? { expiresAt: new Date(Date.now() + days * 86_400_000).toISOString() } : {}),
        reason,
      }),
    );
    return `${created?.code ?? code} is live. Buyers can use it at checkout now.`;
  });
}

/** Fields: `id`, `code` (for the message), `status` (active | paused | ended), `reason` (required unless turning on). */
export async function setPromoStatus(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('promos.manage', async () => {
    const id = idFrom(form, 'promo code');
    const to = field(form, 'status');
    if (to !== 'active' && to !== 'paused' && to !== 'ended') throw new Invalid('Unknown status.');
    const reason = reasonFrom(form, to !== 'active');
    await patch(`/admin/v1/promos/${id}/status`, reason ? { status: to, reason } : { status: to });
    const code = field(form, 'code') || 'The code';
    return { active: `${code} works again.`, paused: `${code} is paused. Checkout will say it isn’t valid right now.`, ended: `${code} has ended for good.` }[to];
  });
}

// ---------- Settings ----------

/** Fields: `commissionPercent` (whole number 0–20), `payoutDelayDays` (0–30), and the two checkboxes. */
export async function updateSettings(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('settings.edit', async () => {
    const commission = Number(field(form, 'commissionPercent'));
    const delay = Number(field(form, 'payoutDelayDays'));
    const selfieThresholdNaira = Number(field(form, 'selfieThresholdNaira'));
    const bankChangeHoldHours = Number(field(form, 'bankChangeHoldHours'));
    const identityGraceDays = Number(field(form, 'identityGraceDays'));
    if (!Number.isInteger(commission) || commission < 0 || commission > 20) throw new Invalid('Commission must be a whole number between 0% and 20%.');
    if (!Number.isInteger(delay) || delay < 0 || delay > 30) throw new Invalid('Payout delay must be a whole number of days, 0 to 30.');
    if (!Number.isSafeInteger(selfieThresholdNaira) || selfieThresholdNaira < 0) throw new Invalid('Selfie threshold must be zero or more naira.');
    if (!Number.isInteger(bankChangeHoldHours) || bankChangeHoldHours < 0 || bankChangeHoldHours > 168) throw new Invalid('Bank change hold must be 0 to 168 hours.');
    if (!Number.isInteger(identityGraceDays) || identityGraceDays < 0 || identityGraceDays > 90) throw new Invalid('Identity grace period must be 0 to 90 days.');
    await patch('/admin/v1/settings', {
      commissionPercent: commission,
      payoutDelayDays: delay,
      reviewUnverifiedHosts: form.get('reviewUnverifiedHosts') === 'on',
      requireKycForPaidEvents: form.get('requireKycForPaidEvents') === 'on',
      selfieThresholdKobo: selfieThresholdNaira * 100,
      bankChangeHoldHours,
      identityGraceDays,
    });
    return 'Settings saved. New orders use them right away.';
  });
}

export async function payoutAccountAction(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  const action = field(form, 'action');
  const apiAction = ['approve', 'reject', 'freeze', 'unfreeze'].includes(action) ? action : '';
  return call('payouts.manage', async () => {
    const hostId = idFrom(form, 'host');
    const reason = reasonFrom(form);
    if (!apiAction) throw new Invalid('Choose a valid payout account action.');
    await post(`/admin/v1/hosts/${hostId}/payout-account/${apiAction}`, { reason });
    revalidatePath('/hosts');
    revalidatePath(`/hosts/${hostId}`);
    revalidatePath('/payout-reviews');
    return ({ approve: 'Payout account approved.', reject: 'Payout account rejected.', freeze: 'Payouts frozen.', unfreeze: 'Payouts resumed.' } as Record<string,string>)[apiAction];
  });
}

// ---------- Staff ----------

const ROLES: AdminRole[] = ['owner', 'finance', 'trust', 'support'];

function roleFrom(form: FormData): AdminRole {
  const role = field(form, 'role') as AdminRole;
  if (!ROLES.includes(role)) throw new Invalid('Pick a role.');
  return role;
}

/** Fields: `name`, `email` (any address; access comes from the role and the authenticator set up on accepting), `role`. The backend emails the invite. */
export async function inviteAdmin(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('staff.manage', async () => {
    const name = field(form, 'name');
    const email = field(form, 'email').toLowerCase();
    if (name.length < 2) throw new Invalid('Enter their full name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Invalid('Enter a valid email address.');
    const result = obj(await post('/admin/v1/admins', { name, email, role: roleFrom(form) }));
    const when = lagosDateTime(pickStr(result, 'inviteExpiresAt'));
    return when ? `Invite sent to ${email}. It expires ${when}.` : `Invite sent to ${email}.`;
  });
}

/** Fields: `id`, `name` (for the message), `role`, `reason`. The backend refuses to remove the last admin. */
export async function changeAdminRole(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('staff.manage', async () => {
    const id = idFrom(form, 'staff member');
    const role = roleFrom(form);
    const updated = toStaff(await patch(`/admin/v1/admins/${id}/role`, { role, reason: reasonFrom(form) }));
    return `${updated?.name ?? (field(form, 'name') || 'They')} now has the ${roleLabels[role].name} role.`;
  });
}

/** Fields: `id`, `name` (for the message), `status` (active | disabled), `reason`. */
export async function setAdminStatus(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('staff.manage', async (admin) => {
    const id = idFrom(form, 'staff member');
    const status = field(form, 'status');
    if (status !== 'active' && status !== 'disabled') throw new Invalid('Unknown status.');
    if (status === 'disabled' && id === admin.id) throw new Invalid('You can’t disable your own account.');
    await patch(`/admin/v1/admins/${id}/status`, { status, reason: reasonFrom(form) });
    const name = field(form, 'name') || 'They';
    return status === 'disabled' ? `${name} is signed out and can’t sign in.` : `${name} can sign in again.`;
  });
}

/** Fields: `id`, `name`, `email` (for the message). Sends a fresh invite link; the old one stops working. */
export async function resendStaffInvite(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('staff.manage', async () => {
    const id = idFrom(form, 'staff member');
    const updated = toStaff(await post(`/admin/v1/admins/${id}/invite/resend`));
    const email = updated?.email ?? field(form, 'email');
    const when = lagosDateTime(updated?.inviteExpiresAt);
    return `New invite sent${email ? ` to ${email}` : ''}.${when ? ` It expires ${when}.` : ''}`;
  });
}

/**
 * Fields: `id`, `name`, `reason`. Removes their authenticator and emails a link to set a new
 * password and enrol again; they can't sign in until they do.
 */
export async function resetStaffAuthenticator(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return call('staff.manage', async (admin) => {
    const id = idFrom(form, 'staff member');
    if (id === admin.id) throw new Invalid('Ask another admin to reset your authenticator.');
    const updated = toStaff(await post(`/admin/v1/admins/${id}/mfa/reset`, { reason: reasonFrom(form) }));
    const name = updated?.name ?? (field(form, 'name') || 'They');
    const when = lagosDateTime(updated?.inviteExpiresAt);
    return `${name} is signed out and has been emailed a link to set up a new authenticator${when ? ` (valid until ${when})` : ''}.`;
  });
}
