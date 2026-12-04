/**
 * The console shows whole naira. The backend mostly sends kobo, and since the December 2026 pass
 * every kobo field is named `…Kobo` (`amountKobo`, `totalKobo`, `revenueKobo`, …). The exceptions:
 *
 * - Kobo without the suffix: `GET /payouts/totals` values, `cancel-preview` `refundAmount` and
 *   `clawback`, and a `PromoCode`'s `value` when `kind` is AMOUNT.
 * - Naira: the overview headline numbers `gmv`, `commission`, `avgOrder` and `pendingPayouts`.
 *
 * So read each field with the helper that names its unit, never by guessing.
 */
export const fromKobo = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value / 100 : 0);

/** A naira amount as sent, or 0 when it isn't a number. */
export const fromNaira = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
