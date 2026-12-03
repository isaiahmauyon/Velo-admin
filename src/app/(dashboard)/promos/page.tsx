import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { Card, Empty, PageHeader, SelectField, Status, TextField } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCount, formatDate, formatNaira, hoursUntil } from '@/lib/format';
import { can } from '@/lib/permissions';
import { createPromo, setPromoStatus } from '@/server/api-actions';
import type { PromoView } from '@/server/api/mappers';
import { fetchPromoEventOptions, fetchPromos } from '@/server/api/promos';
import { requireAdmin } from '@/server/auth';

export const metadata: Metadata = { title: 'Promo codes' };

const offLabel = (p: PromoView) =>
  p.kind === 'percent' ? `${p.value}% off${p.maxDiscount ? `, up to ${formatNaira(p.maxDiscount)}` : ''}` : `${formatNaira(p.value)} off`;

export default async function PromosPage() {
  const admin = await requireAdmin();
  const noRole = can(admin.role, 'promos.manage') ? undefined : 'Only finance and admins manage promo codes.';
  const [{ items, totals }, eventOptions] = await Promise.all([fetchPromos(), noRole ? Promise.resolve<[string, string][]>([]) : fetchPromoEventOptions()]);
  const eventTitles = new Map(eventOptions);

  return (
    <>
      <PageHeader
        title="Promo codes"
        description="Discount codes buyers type at checkout. Velo pays the discount: the host still gets the full ticket price, so every code is a marketing cost."
        actions={
          <ActionDialog
            action={createPromo}
            fields={{}}
            label="New code"
            size="default"
            title="Create a promo code"
            description="It works as soon as you save it. One use per buyer. Free tickets can’t use codes."
            confirmLabel="Create code"
            reasonPlaceholder="What it’s for, e.g. December campaign with Pulse NG"
            disabledReason={noRole}
          >
            <TextField label="Code" name="code" required pattern="[A-Za-z0-9]{4,16}" placeholder="DETTY10" className="uppercase" hint="4–16 letters or numbers. Hard to guess beats short." />
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="Discount type" name="kind" options={[['percent', 'Percent off'], ['amount', 'Naira off']]} />
              <TextField label="Amount" name="value" type="number" min={1} required placeholder="10" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Most one order saves (₦)" name="maxDiscount" type="number" min={100} placeholder="2000" hint="Needed for percent codes." />
              <TextField label="Total uses" name="usageLimit" type="number" min={1} placeholder="No limit" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="Event" name="eventId" options={[['', 'Every paid event'], ...eventOptions]} />
              <TextField label="Ends after (days)" name="days" type="number" min={1} max={365} placeholder="Never" />
            </div>
          </ActionDialog>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
        {[
          ['Active codes', formatCount(totals.active)],
          ['Times used', formatCount(totals.used)],
          ['Velo has paid', formatNaira(totals.given)],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-2xl border border-white/[0.06] bg-card p-3 sm:p-4">
            <p className="truncate text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 truncate font-display text-sm font-bold sm:text-2xl">{value}</p>
          </div>
        ))}
      </div>

      <Card>
        {items.length ? (
          <Table>
            <TableHeader>
              <tr>
                <TableHead>Code</TableHead>
                <TableHead>Where</TableHead>
                <TableHead>Used</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Velo paid</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {items.map((p) => {
                const full = p.usageLimit !== undefined && p.used >= p.usageLimit;
                const expired = p.expiresAt && hoursUntil(p.expiresAt) < 0;
                return (
                  <TableRow key={p.id}>
                    <TableCell>
                      <code className="text-sm font-bold">{p.code}</code>
                      <span className="block text-xs text-muted-foreground">{offLabel(p)}</span>
                      {p.note && <span className="block max-w-56 truncate text-xs text-muted-foreground" title={p.note}>{p.note}</span>}
                    </TableCell>
                    <TableCell className="text-sm">
                      {p.eventId ? (
                        <Link href={`/events/${p.eventId}`} className="hover:text-lime">
                          {p.eventTitle ?? eventTitles.get(p.eventId) ?? 'One event'}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">Every paid event</span>
                      )}
                      {p.expiresAt && <span className="block text-xs text-muted-foreground">{expired ? 'Expired' : 'Ends'} {formatDate(p.expiresAt)}</span>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatCount(p.used)}
                      {p.usageLimit !== undefined && <span className="text-muted-foreground"> / {formatCount(p.usageLimit)}</span>}
                      {full && p.status !== 'ended' && <span className="block text-xs text-amber">All used up</span>}
                    </TableCell>
                    <TableCell><Status value={p.status} /></TableCell>
                    <TableCell className="text-right">{formatNaira(p.discountGiven)}</TableCell>
                    <TableCell className="text-right">
                      {p.status !== 'ended' && (
                        <span className="inline-flex gap-1.5">
                          {p.status === 'active' ? (
                            <ActionDialog
                              action={setPromoStatus}
                              fields={{ id: p.id, code: p.code, status: 'paused' }}
                              tone="outline"
                              label="Pause"
                              title={`Pause ${p.code}?`}
                              description="Checkout says the code isn’t valid right now. You can turn it back on."
                              reasonPlaceholder="e.g. Shared on a coupon site"
                              disabledReason={noRole}
                            />
                          ) : (
                            <ActionDialog
                              action={setPromoStatus}
                              fields={{ id: p.id, code: p.code, status: 'active' }}
                              label="Turn on"
                              title={`Turn ${p.code} back on?`}
                              description="Buyers can use it again straight away."
                              reason="optional"
                              disabledReason={noRole ?? (full ? 'No uses left. Make a new code.' : undefined)}
                            />
                          )}
                          <ActionDialog
                            action={setPromoStatus}
                            fields={{ id: p.id, code: p.code, status: 'ended' }}
                            tone="danger"
                            label="End"
                            title={`End ${p.code} for good?`}
                            description="It stops working and can’t be turned back on. Codes are never reused, so nobody can get an old discount by accident."
                            confirmLabel="End code"
                            disabledReason={noRole}
                          />
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <Empty title="No promo codes yet" />
        )}
      </Card>
    </>
  );
}
