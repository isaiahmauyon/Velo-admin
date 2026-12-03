import { formatNaira } from '@/lib/format';
import type { OrderView } from '@/server/api/mappers';

// Small pieces shared by the orders list and the order page.

export const channelLabels: Record<string, string> = { card: 'Card', bank_transfer: 'Bank transfer', ussd: 'USSD' };

/** What a refund does, using only the amounts the backend sent. */
export function RefundSummary({ order: o }: { order: OrderView }) {
  const who = o.buyerName ?? 'the buyer';
  const tickets = o.quantity === undefined ? 'Their tickets stop' : `Their ${o.quantity} ticket${o.quantity === 1 ? ' stops' : 's stop'}`;
  return (
    <>
      {o.subtotal !== undefined ? (
        <>
          <b className="text-white">{formatNaira(o.subtotal)}</b> goes back to {who}
        </>
      ) : (
        <>The ticket price goes back to {who}</>
      )}
      {o.fee !== undefined ? <> (the {formatNaira(o.fee)} service fee isn’t returned)</> : <> (the service fee isn’t returned)</>}. {tickets} working
      {o.payout !== undefined ? <>, and the host’s payout drops by {formatNaira(o.payout)}</> : <>, and the host’s payout drops by their share</>}. This can’t be undone.
    </>
  );
}
