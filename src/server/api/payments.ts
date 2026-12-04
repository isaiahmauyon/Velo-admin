import 'server-only';
import { adminFetch } from './client';
import { toDispute, toPaymentProblems, toWebhook, type DisputeView, type PaymentProblems, type WebhookView } from './mappers';
import { PAGE_SIZE, toPage, type AdminPage } from './raw';

// Payment checks: GET /admin/v1/payments/problems, /payments/webhooks and /disputes (guide §4.4).

export async function fetchPaymentProblems(): Promise<PaymentProblems> {
  return toPaymentProblems(await adminFetch<unknown>('/admin/v1/payments/problems'));
}

export type WebhookStatus = 'failed' | 'processed';

/** Paystack webhooks Velo received, newest first (the backend's order). `status` is a free string on the backend. */
export async function fetchWebhooks(f: { status?: WebhookStatus; page?: number } = {}): Promise<AdminPage<WebhookView>> {
  return toPage(await adminFetch<unknown>('/admin/v1/payments/webhooks', { query: { status: f.status, page: f.page ?? 1, pageSize: PAGE_SIZE } }), toWebhook);
}

export type DisputeStatus = 'open' | 'contested' | 'accepted' | 'won' | 'lost';

/**
 * Chargebacks, one page at a time. Passing `page` makes the backend answer with an AdminPage
 * (without it, a plain list). `status` goes up as the Java enum name (OPEN, CONTESTED, …).
 */
export async function fetchDisputes(f: { status?: DisputeStatus; page?: number } = {}): Promise<AdminPage<DisputeView>> {
  const raw = await adminFetch<unknown>('/admin/v1/disputes', { query: { status: f.status?.toUpperCase(), page: f.page ?? 1, pageSize: PAGE_SIZE } });
  // toPage also copes with a bare array, in case an older backend ignores `page`.
  return toPage(Array.isArray(raw) ? { items: raw } : raw, toDispute);
}
