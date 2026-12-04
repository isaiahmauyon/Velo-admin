import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import type { EmailLog, Note, SuppressedAddress } from '../types';
import { adminFetch } from './client';
import { fetchEmails, fetchSuppressed } from './emails';
import { toNote } from './mappers';
import { list } from './raw';

// Side panels on the user, host and order pages: staff notes (GET /admin/v1/notes) and emails
// sent (GET /admin/v1/emails?userId|orderId, /emails/suppressed). Guide §4.5.

/** Staff notes on a user, host or order, newest first. */
export async function fetchNotes(targetType: 'user' | 'host' | 'order', targetId: string): Promise<Note[]> {
  const raw = await adminFetch<unknown>('/admin/v1/notes', { query: { targetType: targetType.toUpperCase(), targetId } });
  return list(raw)
    .map(toNote)
    .filter((x): x is Note => x !== null)
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** How many emails the user and order pages show; the rest are a click away in the email log. */
const PANEL_EMAILS = 15;

/**
 * The latest emails to one person (`?userId=`) and whether the provider has blocked their address.
 * Returns null if either call fails, so the page hides the panel instead of wrongly showing "no emails".
 */
export function fetchUserEmails(userId: string, email: string | undefined) {
  return emailPanel({ userId }, email);
}

/** The latest emails about one order (`?orderId=`) and whether the buyer's address is blocked. Null if a call fails. */
export function fetchOrderEmails(orderId: string, buyerEmail: string | undefined) {
  return emailPanel({ orderId }, buyerEmail);
}

async function emailPanel(filter: { userId?: string; orderId?: string }, address: string | undefined): Promise<{ emails: EmailLog[]; suppressed: SuppressedAddress | null } | null> {
  const blocked = address?.toLowerCase();
  try {
    const [page, suppressed] = await Promise.all([fetchEmails({ ...filter, page: 1, pageSize: PANEL_EMAILS }), fetchSuppressed()]);
    return {
      emails: page.items,
      suppressed: blocked ? (suppressed.find((x) => x.email.toLowerCase() === blocked) ?? null) : null,
    };
  } catch (e) {
    unstable_rethrow(e);
    return null;
  }
}
