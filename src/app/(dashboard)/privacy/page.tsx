import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { Card, Empty, PageHeader, Pill, Status } from '@/components/ui-bits';
import { formatDate, hoursUntil, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { completePrivacyRequest } from '@/server/actions';
import { requireAdmin } from '@/server/auth';
import { listPrivacy } from '@/server/queries';

export const metadata: Metadata = { title: 'Privacy requests' };

export default async function PrivacyPage() {
  const admin = await requireAdmin();
  const requests = listPrivacy();
  const noRole = can(admin.role, 'privacy.handle') ? undefined : 'Only support and owners handle these.';

  return (
    <>
      <PageHeader
        title="Privacy requests"
        description="People asking for a copy of their data, or for their account to be deleted. The Nigeria Data Protection Act gives Velo 30 days to answer. Check it’s really them (reply from the email on the account) before you act."
      />
      <Card>
        {requests.length ? (
          <ul className="divide-y divide-white/[0.06]">
            {requests.map((r) => {
              const daysLeft = Math.ceil(hoursUntil(r.dueBy) / 24);
              return (
                <li key={r.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="flex flex-wrap items-center gap-2">
                      <Status value={r.status} />
                      <Pill tone={r.type === 'delete' ? 'red' : 'sky'}>{r.type === 'delete' ? 'Delete account' : 'Copy of data'}</Pill>
                      <Link href={`/users/${r.userId}`} className="font-semibold hover:text-lime">{r.userName}</Link>
                      <span className="text-xs text-muted-foreground">{r.email}</span>
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Received {timeAgo(r.receivedAt)}
                      {r.status === 'pending' ? (
                        <span className={`ml-1 font-semibold ${daysLeft <= 5 ? 'text-[#ff8a8a]' : 'text-amber'}`}>· due {formatDate(r.dueBy)} ({daysLeft} days left)</span>
                      ) : (
                        r.completedAt && <> · closed {formatDate(r.completedAt)}</>
                      )}
                      {r.note && <> · {r.note}</>}
                    </p>
                  </div>
                  {r.status === 'pending' && (
                    <span className="flex shrink-0 flex-wrap gap-1.5">
                      <ActionDialog action={completePrivacyRequest} fields={{ id: r.id, decision: 'reject' }} tone="outline" label="Reject" title="Reject this request?" description="Only when you can’t confirm it’s really them, or the law lets Velo keep the data. They’re emailed your reason." disabledReason={noRole} />
                      {r.type === 'export' ? (
                        <>
                          <a href={`/api/privacy/${r.id}/export`} className="inline-flex h-8 items-center rounded-lg border border-input px-3 text-sm font-medium hover:bg-white/[0.06]">
                            Download JSON
                          </a>
                          <ActionDialog action={completePrivacyRequest} fields={{ id: r.id, decision: 'complete' }} label="Mark as sent" title="Mark the export as sent?" description={`Send the file to ${r.email} from the privacy inbox first, then close the request here.`} reason="none" disabledReason={noRole} />
                        </>
                      ) : (
                        <ActionDialog
                          action={completePrivacyRequest}
                          fields={{ id: r.id, decision: 'complete' }}
                          tone="danger"
                          label="Delete account"
                          title={`Delete ${r.userName}’s account?`}
                          description="Their name, email and phone are removed everywhere and they can’t sign in. Orders stay for tax records but no longer name them. Any unused tickets are cancelled without a refund. This can’t be undone."
                          reason="none"
                          confirmLabel="Delete for good"
                          disabledReason={noRole}
                        >
                          <label className="flex items-start gap-2 text-sm">
                            <input type="checkbox" name="confirmTickets" className="mt-0.5 size-4 accent-[#c6f24e]" />
                            <span className="text-white/80">I’ve told them any unused tickets will be cancelled.</span>
                          </label>
                        </ActionDialog>
                      )}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty title="No privacy requests" />
        )}
      </Card>
    </>
  );
}
