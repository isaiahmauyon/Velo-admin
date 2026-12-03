import 'server-only';
import { adminFetch } from './client';
import { toDispute, toPaymentProblems, toWebhook, type DisputeView, type PaymentProblems, type WebhookView } from './mappers';
import { PAGE_SIZE, list, obj, toPage, type AdminPage } from './raw';

// Payment checks: GET /admin/v1/payments/problems, /payments/webhooks and /disputes (guide §4.4).

export async function fetchPaymentProblems(): Promise<PaymentProblems> {
  return toPaymentProblems(await adminFetch<unknown>('/admin/v1/payments/problems'));
}

/** Every Paystack webhook Velo received, newest first (the backend's order). */
export async function fetchWebhooks(page = 1): Promise<AdminPage<WebhookView>> {
  return toPage(await adminFetch<unknown>('/admin/v1/payments/webhooks', { query: { page, pageSize: PAGE_SIZE } }), toWebhook);
}

/** All chargebacks, open ones first, then newest first. */
export async function fetchDisputes(): Promise<DisputeView[]> {
  const rank = (s: string) => (s === 'open' ? 0 : 1);
  const raw = await adminFetch<unknown>('/admin/v1/disputes');
  return list(obj(raw).items ?? raw)
    .map(toDispute)
    .filter((d): d is DisputeView => d !== null)
    .sort((a, b) => rank(a.status) - rank(b.status) || (b.openedAt ?? '').localeCompare(a.openedAt ?? ''));
}
