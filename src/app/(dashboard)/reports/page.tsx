import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { Card, Empty, PageHeader, Pagination, Pill, Status, num, pickParam } from '@/components/ui-bits';
import { formatDateTime, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { closeReport } from '@/server/api-actions';
import { fetchReports } from '@/server/api/reports';
import { requireAdmin } from '@/server/auth';

export const metadata: Metadata = { title: 'Reports' };

const reasons: Record<string, string> = { scam: 'Scam or fraud', fraud: 'Scam or fraud', inappropriate: 'Inappropriate', spam: 'Spam', wrong_info: 'Wrong info', other: 'Other' };
const reasonLabel = (r?: string) => (r ? (reasons[r] ?? r.charAt(0).toUpperCase() + r.slice(1).replace(/_/g, ' ')) : 'Other');

/** Where to look at the reported thing. Hosts are reported by their host id (assumed; the guide doesn't say). */
const targetHref = (type?: string, id?: string) => (!id ? undefined : type === 'event' ? `/events/${id}` : type === 'host' ? `/hosts/${id}` : type === 'user' ? `/users/${id}` : undefined);
const targetNoun = (type?: string) => (type === 'event' || type === 'host' || type === 'user' ? type : 'item');
const tabs = [
  [undefined, 'All'],
  ['open', 'Open'],
  ['resolved', 'Resolved'],
  ['dismissed', 'Dismissed'],
] as const;

export default async function ReportsPage({ searchParams }: PageProps<'/reports'>) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = pickParam(sp.status, ['open', 'resolved', 'dismissed'] as const);
  const result = await fetchReports({ status, page: num(sp.page) });
  const noRole = can(admin.role, 'reports.resolve') ? undefined : 'Your role can’t do this.';

  return (
    <>
      <PageHeader title="Reports" description="Things attendees flagged. Look at the event or person, act on it from their page, then close the report here with what you did." />
      <nav aria-label="Report status" className="mb-4 flex gap-1">
        {tabs.map(([value, label]) => (
          <Link
            key={label}
            href={value ? `/reports?status=${value}` : '/reports'}
            aria-current={status === value ? 'page' : undefined}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${status === value ? 'bg-lime text-[#0b0b0c]' : 'text-white/60 hover:bg-white/[0.06] hover:text-white'}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <Card>
        {result.items.length ? (
          <ul className="divide-y divide-white/[0.06]">
            {result.items.map((r) => {
              const href = targetHref(r.targetType, r.targetId);
              const label = r.targetLabel ?? `Open the ${targetNoun(r.targetType)}`;
              return (
              <li key={r.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Status value={r.status} />
                    <Pill tone={r.reason === 'scam' || r.reason === 'fraud' ? 'red' : 'gray'}>{reasonLabel(r.reason)}</Pill>
                    <span className="text-xs text-muted-foreground">
                      {targetNoun(r.targetType)} ·{' '}
                      {href ? (
                        <Link href={href} className="font-semibold text-white hover:text-lime">
                          {label}
                        </Link>
                      ) : (
                        <span className="font-semibold text-white">{r.targetLabel ?? 'Unknown'}</span>
                      )}
                    </span>
                  </div>
                  {r.detail && <p className="mt-2 text-sm text-white/85">“{r.detail}”</p>}
                  <p className="mt-1 text-xs text-muted-foreground">
                    Reported by {r.reporterName ?? 'someone'}
                    {r.createdAt && <> · {timeAgo(r.createdAt)}</>}
                  </p>
                  {r.status !== 'open' && (r.resolvedBy || r.closedAt) && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {r.status === 'dismissed' ? 'Dismissed' : 'Resolved'}
                      {r.resolvedBy && <> by <span className="font-semibold text-white/70">{r.resolvedBy}</span></>}
                      {r.closedAt && <span title={formatDateTime(r.closedAt)}> · {timeAgo(r.closedAt)}</span>}
                    </p>
                  )}
                  {r.resolution && <p className="mt-1 text-xs text-white/70">{r.resolution}</p>}
                </div>
                {r.status === 'open' && (
                  <div className="flex shrink-0 gap-1.5">
                    <ActionDialog
                      action={closeReport}
                      fields={{ id: r.id, decision: 'dismissed' }}
                      tone="outline"
                      label="Dismiss"
                      title="Dismiss this report?"
                      description="Use this when nothing breaks the rules. The reporter isn’t told who closed it."
                      reasonPlaceholder="Why no action is needed"
                      disabledReason={noRole}
                    />
                    <ActionDialog
                      action={closeReport}
                      fields={{ id: r.id, decision: 'resolved' }}
                      label="Resolve"
                      title="Mark as resolved?"
                      description={<>Do the actual fix first (suspend the {targetNoun(r.targetType)}, refund, contact the host), then note what you did here.</>}
                      reasonPlaceholder="What you did about it"
                      disabledReason={noRole}
                    />
                  </div>
                )}
              </li>
              );
            })}
          </ul>
        ) : (
          <Empty title={status === 'open' ? 'No open reports' : 'No reports'}>{status === 'open' ? 'Everything flagged has been handled.' : undefined}</Empty>
        )}
        <Pagination page={result.page} pages={result.pages} total={result.total} params={{ status }} />
      </Card>
    </>
  );
}
