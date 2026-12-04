import 'server-only';
import type { EmailLog, SuppressedAddress } from '../types';
import { adminFetch } from './client';
import { toEmail, toSuppressed } from './mappers';
import { PAGE_SIZE, list, obj, toPage, type AdminPage } from './raw';

// Email log: GET /admin/v1/emails and /emails/suppressed (guide §4.5).

/** `recipient` is an exact address; `orderId` and `userId` are UUIDs. */
export type EmailFilter = { q?: string; status?: EmailLog['status']; kind?: string; recipient?: string; orderId?: string; userId?: string; page?: number; pageSize?: number };

/** `status` goes up as the openapi enum (QUEUED | DELIVERED | ...); `kind` is free text on the backend. */
export async function fetchEmails(f: EmailFilter): Promise<AdminPage<EmailLog>> {
  const raw = await adminFetch<unknown>('/admin/v1/emails', {
    query: {
      q: f.q,
      status: f.status?.toUpperCase(),
      kind: f.kind,
      recipient: f.recipient,
      orderId: f.orderId,
      userId: f.userId,
      page: f.page ?? 1,
      pageSize: f.pageSize ?? PAGE_SIZE,
    },
  });
  return toPage(raw, toEmail);
}

/** Addresses the provider won't send to, newest first. */
export async function fetchSuppressed(): Promise<SuppressedAddress[]> {
  const raw = await adminFetch<unknown>('/admin/v1/emails/suppressed');
  return list(Array.isArray(raw) ? raw : obj(raw).items)
    .map(toSuppressed)
    .filter((x): x is SuppressedAddress => x !== null)
    .sort((a, b) => b.since.localeCompare(a.since));
}
