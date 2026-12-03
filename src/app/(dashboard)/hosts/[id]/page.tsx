import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionDialog } from '@/components/action-dialog';
import { NotesCard } from '@/components/staff-panels';
import { Card, CardHeader, Empty, Field, PageHeader, Pill, Status } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatDateTime, formatNaira, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { confirmBankChange, holdPayout, reviewHost } from '@/server/actions';
import { requireAdmin } from '@/server/auth';
import { getHost } from '@/server/queries';

export async function generateMetadata({ params }: PageProps<'/hosts/[id]'>) {
  return { title: getHost((await params).id)?.host.name ?? 'Host' };
}

export default async function HostPage({ params }: PageProps<'/hosts/[id]'>) {
  const admin = await requireAdmin();
  const data = getHost((await params).id);
  if (!data) notFound();
  const { host, owner, events, payouts, bankRisk, notes } = data;
  const verify = can(admin.role, 'hosts.verify') ? undefined : 'Your role can’t do this.';
  const managePayouts = can(admin.role, 'payouts.manage') ? undefined : 'Only finance and admins can hold payouts.';
  const lastChange = host.bankHistory.at(-1);
  const upcoming = payouts.filter((p) => p.status === 'scheduled' || p.status === 'processing');

  return (
    <>
      <PageHeader
        back={{ href: '/hosts', label: 'Hosts' }}
        title={host.name}
        description={
          <>
            <Status value={host.kyc} /> <span className="ml-2">Run by {owner ? <Link href={`/users/${owner.id}`} className="font-semibold text-white hover:text-lime">{host.ownerName}</Link> : host.ownerName} · {host.city} · on Velo since {formatDate(host.createdAt)}</span>
          </>
        }
        actions={
          host.kyc === 'pending' && (
            <>
              <ActionDialog action={reviewHost} fields={{ id: host.id, decision: 'rejected' }} tone="danger" label="Reject" title={`Reject ${host.name}’s verification?`} description="The host is emailed your reason and can submit again." disabledReason={verify} />
              <ActionDialog
                action={reviewHost}
                fields={{ id: host.id, decision: 'verified' }}
                label="Approve"
                title={`Verify ${host.name}?`}
                description={<>Check the document below matches <b className="text-white">{host.bank?.accountName ?? host.ownerName}</b>. They can sell paid tickets right after.</>}
                reason="optional"
                disabledReason={verify}
              />
            </>
          )
        }
      />

      {bankRisk && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber/30 bg-amber/10 px-4 py-3 text-sm text-amber">
          <span className="flex-1">
            <span className="font-semibold">Bank account changed {lastChange ? timeAgo(lastChange.at) : ''} without a one-time code,</span> and Velo still owes them money. Payouts won’t release until it’s confirmed. This is the most common way host accounts get taken over. Call the host on a number you already have before money goes out.
          </span>
          <span className="flex gap-1.5">
            {upcoming[0] && (
              <ActionDialog
                action={holdPayout}
                fields={{ id: upcoming[0].id }}
                tone="outline"
                label="Hold payout"
                title={`Hold ${formatNaira(upcoming[0].amount)}?`}
                description="Nothing goes out until someone releases it."
                disabledReason={managePayouts}
              />
            )}
            <ActionDialog
              action={confirmBankChange}
              fields={{ id: host.id }}
              label="Confirmed with host"
              title="Did the host confirm the new account?"
              description={`Only if you spoke to ${host.ownerName} on the phone number from sign-up and they confirmed ${lastChange?.to}.`}
              reasonPlaceholder="How you confirmed it, e.g. called the number on file at 3pm"
              disabledReason={verify}
            />
          </span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Payouts" />
            {payouts.length ? (
              <Table>
                <TableHeader>
                  <tr>
                    <TableHead>Event</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>When</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </tr>
                </TableHeader>
                <TableBody>
                  {payouts.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        <Link href={`/events/${p.eventId}`} className="font-medium hover:text-lime">{p.eventTitle}</Link>
                        <span className="block text-xs text-muted-foreground">{p.bankLabel}</span>
                      </TableCell>
                      <TableCell><Status value={p.status} /></TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(p.paidAt ?? p.scheduledFor)}</TableCell>
                      <TableCell className="text-right font-medium">{formatNaira(p.amount)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <Empty title="No payouts yet" />
            )}
          </Card>

          <Card>
            <CardHeader title={`Events (${events.length})`} />
            {events.length ? (
              <ul className="divide-y divide-white/[0.06]">
                {events.map((e) => (
                  <li key={e.id}>
                    <Link href={`/events/${e.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-white/[0.03]">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{e.title}</span>
                        <span className="block text-xs text-muted-foreground">{formatDate(e.start)} · {e.sold}/{e.capacity} sold</span>
                      </span>
                      <Status value={e.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="No events yet" />
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <NotesCard admin={admin} notes={notes} targetType="host" targetId={host.id} />
          <Card className="px-5 py-2">
            <dl className="divide-y divide-white/[0.06]">
              <Field label="Email">{host.email}</Field>
              <Field label="Payout account">{host.bank ? `${host.bank.bankName} ••${host.bank.accountLast4}` : '—'}</Field>
              <Field label="Account name">{host.bank?.accountName ?? '—'}</Field>
              <Field label="Owes Velo">{host.balanceOwed ? <span className="text-amber">{formatNaira(host.balanceOwed)}</span> : '—'}</Field>
              <Field label="Host ID"><code className="text-xs">{host.id}</code></Field>
            </dl>
            {host.balanceOwed > 0 && <p className="pb-3 text-xs text-muted-foreground">Refunds made after their payout went out. It comes off their next payout.</p>}
          </Card>

          <Card>
            <CardHeader title="Verification document" />
            {host.kycDocument ? (
              <div className="p-5 text-sm">
                <p className="font-semibold">{host.kycDocument}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Submitted {host.kycSubmittedAt ? timeAgo(host.kycSubmittedAt) : ''}</p>
                <p className="mt-3 rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-4 py-8 text-center text-xs leading-relaxed text-muted-foreground">
                  The file opens here from a short-lived signed link once the backend’s <code>/hosts/:id/kyc-document</code> endpoint exists.
                </p>
                {host.kycNote && <p className="mt-3 text-xs text-[#ff8a8a]">{host.kycNote}</p>}
              </div>
            ) : (
              <Empty title="Not submitted yet">They can’t sell paid tickets until they do.</Empty>
            )}
          </Card>

          <Card>
            <CardHeader title="Bank account history" />
            {host.bankHistory.length ? (
              <ol className="divide-y divide-white/[0.06]">
                {[...host.bankHistory].reverse().map((b) => (
                  <li key={b.at} className="px-5 py-3 text-sm">
                    <p className="font-medium">{b.from ? <>{b.from} → {b.to}</> : <>Added {b.to}</>}</p>
                    <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                      {formatDateTime(b.at)}
                      {b.verifiedBy === 'none' ? <Pill tone="amber">Not confirmed</Pill> : <Pill tone="gray">{b.verifiedBy === 'otp' ? 'Confirmed by code' : 'Confirmed by support'}</Pill>}
                    </p>
                  </li>
                ))}
              </ol>
            ) : (
              <Empty title="No bank account yet" />
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
