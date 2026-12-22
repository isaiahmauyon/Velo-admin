import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionDialog } from '@/components/action-dialog';
import { NotesCard } from '@/components/staff-panels';
import { Card, CardHeader, Empty, Field, PageHeader, Pill, Status } from '@/components/ui-bits';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatDateTime, formatNaira, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { addNote, confirmBankChange, holdPayout, payoutAccountAction, reviewHost } from '@/server/api-actions';
import { fetchHost } from '@/server/api/hosts';
import { fetchNotes } from '@/server/api/staff-panels';
import { requireAdmin } from '@/server/auth';

export async function generateMetadata({ params }: PageProps<'/hosts/[id]'>) {
  const data = await fetchHost((await params).id).catch(() => null);
  return { title: data?.host.name ?? 'Host' };
}

export default async function HostPage({ params }: PageProps<'/hosts/[id]'>) {
  const admin = await requireAdmin();
  const data = await fetchHost((await params).id);
  if (!data) notFound();
  const { host, owner, eventCount, payouts, bankHistory, bankRisk, payoutAccount } = data;
  const notes = await fetchNotes('host', host.id);
  const mayVerify = can(admin.role, 'hosts.verify');
  const verify = mayVerify ? undefined : 'Your role can’t do this.';
  const managePayouts = can(admin.role, 'payouts.manage') ? undefined : 'Only finance and admins can hold payouts.';
  const lastChange = bankHistory.at(-1);
  const upcoming = payouts.filter((p) => p.status === 'scheduled' || p.status === 'processing');
  const ownerName = owner?.name ?? host.ownerName;
  const bank = host.bank ? `${host.bank.bankName}${host.bank.accountLast4 ? ` ••${host.bank.accountLast4}` : ''}` : undefined;
  const hasDocument = host.kyc !== 'unverified' || !!host.kycDocument;
  // The events and payouts lists filter by the host's user id (`hostId`), not the profile id.
  const hostUserId = owner?.id ?? host.userId;
  const lastSeenAt = owner?.lastSeenAt ?? host.lastSeenAt;

  return (
    <>
      <PageHeader
        back={{ href: '/hosts', label: 'Hosts' }}
        title={host.name}
        description={
          <>
            <Status value={host.kyc} />{' '}
            <span className="ml-2">
              {ownerName && <>Run by {owner ? <Link href={`/users/${owner.id}`} className="font-semibold text-white hover:text-lime">{ownerName}</Link> : ownerName}</>}
              {host.city && <> · {host.city}</>}
              {host.createdAt && <> · on Velo since {formatDate(host.createdAt)}</>}
            </span>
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
                description={<>Check the document below matches <b className="text-white">{host.bank?.accountName ?? ownerName ?? host.name}</b>. They can sell paid tickets right after.</>}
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
            <span className="font-semibold">Bank account changed {lastChange?.at ? timeAgo(lastChange.at) : ''} without a one-time code,</span> and Velo still owes them money. Payouts won’t release until it’s confirmed. This is the most common way host accounts get taken over. Call the host on a number you already have before money goes out.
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
              description={`Only if you spoke to ${ownerName ?? 'the host'} on the phone number from sign-up and they confirmed ${lastChange?.to ?? 'the new account'}.`}
              reasonPlaceholder="How you confirmed it, e.g. called the number on file at 3pm"
              disabledReason={verify}
            />
          </span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Payouts" action={hostUserId && payouts.length > 0 && <Link href={`/payouts?hostId=${hostUserId}`} className="text-xs font-semibold text-lime hover:underline">In payouts</Link>} />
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
                  {payouts.map((p) => {
                    const when = p.paidAt ?? p.scheduledFor;
                    return (
                      <TableRow key={p.id}>
                        <TableCell>
                          {p.eventId ? (
                            <Link href={`/events/${p.eventId}`} className="font-medium hover:text-lime">{p.eventTitle ?? 'Event'}</Link>
                          ) : (
                            <span className="font-medium">{p.eventTitle ?? '—'}</span>
                          )}
                          {p.bankLabel && <span className="block text-xs text-muted-foreground">{p.bankLabel}</span>}
                        </TableCell>
                        <TableCell>
                          <Status value={p.status} />
                          {(p.failureReason || p.holdReason) && <span className="mt-1 block max-w-56 text-xs text-muted-foreground">{p.failureReason ?? p.holdReason}</span>}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{when ? formatDateTime(when) : '—'}</TableCell>
                        <TableCell className="text-right font-medium">{formatNaira(p.amount)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            ) : (
              <Empty title="No payouts yet" />
            )}
          </Card>

          {eventCount !== undefined && (
            <Card>
              {/* GET /hosts/{id} gives a count, not the events, so link to the filtered events list instead. */}
              <CardHeader
                title={`Events (${eventCount})`}
                action={
                  eventCount > 0 && (
                    <Link href={hostUserId ? `/events?hostId=${hostUserId}` : `/events?q=${encodeURIComponent(host.name)}`} className="text-xs font-semibold text-lime hover:underline">
                      See their events
                    </Link>
                  )
                }
              />
              {eventCount === 0 && <Empty title="No events yet" />}
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <NotesCard admin={admin} notes={notes} targetType="host" targetId={host.id} save={addNote} />
          <Card className="px-5 py-2">
            <dl className="divide-y divide-white/[0.06]">
              <Field label="Email">{host.email ?? '—'}</Field>
              {lastSeenAt && <Field label="Last seen">{timeAgo(lastSeenAt)}</Field>}
              {owner?.orderCount !== undefined && <Field label="Orders as a buyer"><Link href={`/orders?userId=${owner.id}`} className="hover:text-lime">{owner.orderCount}</Link></Field>}
              {owner?.spent !== undefined && <Field label="Spent as a buyer">{formatNaira(owner.spent)}</Field>}
              <Field label="Payout account">{bank ?? '—'}</Field>
              <Field label="Account name">{host.bank?.accountName ?? '—'}</Field>
              {host.balanceOwed !== undefined && <Field label="Owes Velo">{host.balanceOwed ? <span className="text-amber">{formatNaira(host.balanceOwed)}</span> : '—'}</Field>}
              <Field label="Host ID"><code className="text-xs">{host.id}</code></Field>
            </dl>
            {!!host.balanceOwed && <p className="pb-3 text-xs text-muted-foreground">Refunds made after their payout went out. It comes off their next payout.</p>}
          </Card>

          <Card>
            <CardHeader title="Payout identity" />
            {payoutAccount ? <div className="space-y-3 p-5 text-sm">
              <dl className="grid gap-2 sm:grid-cols-2">
                <Field label="BVN name">{payoutAccount.legalName ?? '—'}</Field>
                <Field label="Bank account name">{payoutAccount.pendingChange?.needsReview ? payoutAccount.pendingChange.accountName ?? '—' : payoutAccount.accountName ?? '—'}</Field>
                <Field label="BVN ending">{payoutAccount.bvnLast4 ? `•••• ${payoutAccount.bvnLast4}` : '—'}</Field>
                <Field label="Identity verified">{payoutAccount.identityVerifiedAt ? formatDateTime(payoutAccount.identityVerifiedAt) : 'Not verified'}</Field>
                <Field label="Review status">{payoutAccount.reviewStatus ?? '—'}</Field>
                <Field label="Payouts">{payoutAccount.frozen ? 'Frozen' : 'Active'}</Field>
              </dl>
              {payoutAccount.reviewNote && <p className="text-muted-foreground">{payoutAccount.reviewNote}</p>}
              {payoutAccount.pendingChange && <p className="rounded-lg bg-amber/10 p-3 text-amber">Pending bank change: {payoutAccount.pendingChange.bankName} ••{payoutAccount.pendingChange.last4}{payoutAccount.pendingChange.activatesAt ? ` · activates ${formatDateTime(payoutAccount.pendingChange.activatesAt)}` : ''}{payoutAccount.pendingChange.needsReview ? ' · needs review' : ''}</p>}
              {can(admin.role, 'payouts.manage') && <div className="flex flex-wrap gap-2">
                {payoutAccount.reviewStatus === 'pending' && <><ActionDialog action={payoutAccountAction} fields={{ id: host.id, action: 'approve' }} label="Approve payout account" title="Approve payout account?" description="Confirm the bank account matches the verified identity." /><ActionDialog action={payoutAccountAction} fields={{ id: host.id, action: 'reject' }} label="Reject" tone="danger" title="Reject payout account?" description="Payouts remain held while the organizer corrects their account." /></>}
                <ActionDialog action={payoutAccountAction} fields={{ id: host.id, action: payoutAccount.frozen ? 'unfreeze' : 'freeze' }} label={payoutAccount.frozen ? 'Unfreeze payouts' : 'Freeze payouts'} tone={payoutAccount.frozen ? 'default' : 'danger'} title={payoutAccount.frozen ? 'Resume payouts?' : 'Freeze payouts?'} description={payoutAccount.frozen ? 'Payouts will resume for this organizer.' : 'Emergency action: all payouts stop and any waiting bank change is cancelled.'} />
              </div>}
            </div> : <Empty title="No payout identity details" />}
          </Card>

          <Card>
            <CardHeader title="Verification document" />
            {hasDocument ? (
              <div className="p-5 text-sm">
                {host.kycDocument && <p className="font-semibold">{host.kycDocument}</p>}
                {host.kycSubmittedAt && <p className="mt-0.5 text-xs text-muted-foreground">Submitted {timeAgo(host.kycSubmittedAt)}</p>}
                {mayVerify ? (
                  <Button asChild variant="outline" className="mt-3 h-9 px-4">
                    {/* Our route asks the backend for a short-lived signed link and redirects to it. */}
                    <a href={`/api/hosts/${host.id}/kyc-document`} target="_blank" rel="noopener noreferrer">
                      Open document
                    </a>
                  </Button>
                ) : (
                  <p className="mt-3 text-xs text-muted-foreground">Only trust & safety and admins can open verification documents.</p>
                )}
                {host.kycNote && <p className="mt-3 text-xs text-[#ff8a8a]">{host.kycNote}</p>}
              </div>
            ) : (
              <Empty title="Not submitted yet">They can’t sell paid tickets until they do.</Empty>
            )}
          </Card>

          <Card>
            <CardHeader title="Bank account history" />
            {bankHistory.length ? (
              <ol className="divide-y divide-white/[0.06]">
                {[...bankHistory].reverse().map((b, i) => (
                  <li key={`${b.at ?? ''}-${i}`} className="px-5 py-3 text-sm">
                    <p className="font-medium">{b.from ? <>{b.from} → {b.to}</> : <>Added {b.to}</>}</p>
                    {b.accountName && <p className="text-xs text-muted-foreground">{b.accountName}</p>}
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {b.at && formatDateTime(b.at)}
                      {!b.confirmed ? (
                        <Pill tone="amber">Not confirmed</Pill>
                      ) : (
                        <Pill tone="gray">{b.method === 'otp' ? 'Confirmed by code' : b.method === 'support' ? `Confirmed by ${b.confirmedBy ?? 'support'}` : 'Confirmed'}</Pill>
                      )}
                      {b.confirmed && b.confirmedAt && b.confirmedAt !== b.at && <span>{formatDateTime(b.confirmedAt)}</span>}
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
