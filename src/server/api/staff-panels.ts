import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import type { EmailLog, Note, SuppressedAddress } from '../types';
import { adminFetch } from './client';
import { toEmail, toNote, toSuppressed } from './mappers';
import { list, obj, s, type Raw } from './raw';

// Side panels on the user and host pages: staff notes (GET /admin/v1/notes) and emails sent
// (GET /admin/v1/emails, /emails/suppressed). Guide §4.5.

/** Staff notes on a user, host or order, newest first. */
export async function fetchNotes(targetType: 'user' | 'host' | 'order', targetId: string): Promise<Note[]> {
  const raw = await adminFetch<unknown>('/admin/v1/notes', { query: { targetType: targetType.toUpperCase(), targetId } });
  return list(raw)
    .map(toNote)
    .filter((x): x is Note => x !== null)
    .sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * The latest emails to one address and whether the provider has blocked it. The email log has no
 * user filter, so this searches by address and keeps exact recipient matches. Returns null if
 * either call fails, so the page hides the panel instead of showing "no emails" wrongly.
 */
export async function fetchEmailsTo(email: string): Promise<{ emails: EmailLog[]; suppressed: SuppressedAddress | null } | null> {
  if (!email) return null;
  const target = email.toLowerCase();
  return searchEmails(email, target, (r) => s(r.recipient ?? r.to).toLowerCase() === target);
}

/**
 * Emails about one order: searches the log by the order reference and keeps the ones whose
 * `orderReference` matches (or every hit, if the backend doesn't send `orderReference`), plus
 * whether the buyer's address is blocked. Null if a call fails, like fetchEmailsTo.
 */
export async function fetchOrderEmails(reference: string, buyerEmail: string | undefined) {
  if (!reference) return null;
  return searchEmails(reference, buyerEmail?.toLowerCase(), (r) => {
    const ref = s(r.orderReference);
    return !ref || ref === reference;
  });
}

async function searchEmails(q: string, blockedAddress: string | undefined, keep: (r: Raw) => boolean) {
  try {
    const [page, suppressed] = await Promise.all([
      adminFetch<unknown>('/admin/v1/emails', { query: { q, page: 1, pageSize: 50 } }),
      adminFetch<unknown>('/admin/v1/emails/suppressed'),
    ]);
    const items = obj(page).items ?? page;
    return {
      emails: list(items)
        .filter(keep)
        .map(toEmail)
        .filter((e): e is EmailLog => e !== null)
        .slice(0, 15),
      suppressed: blockedAddress ? (list(suppressed).map(toSuppressed).find((x) => x?.email.toLowerCase() === blockedAddress) ?? null) : null,
    };
  } catch (e) {
    unstable_rethrow(e);
    return null;
  }
}
