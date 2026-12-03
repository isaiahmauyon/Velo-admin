import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { Card, Empty, Filters, PageHeader, Pagination, Pill, Status, num, pickParam, str } from '@/components/ui-bits';
import { timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { moderateContent } from '@/server/api-actions';
import { fetchAttention } from '@/server/api/overview';
import { fetchContent } from '@/server/api/reports';
import { requireAdmin } from '@/server/auth';

export const metadata: Metadata = { title: 'Posts' };

const views = [
  ['flagged', 'Flagged'],
  ['hidden', 'Hidden'],
  ['all', 'Everything'],
] as const;

/** "Spam or scam ×3, Harassment" */
function summarise(reasons: string[]) {
  const counts = new Map<string, number>();
  for (const r of reasons) counts.set(r, (counts.get(r) ?? 0) + 1);
  return [...counts].map(([r, n]) => (n > 1 ? `${r} ×${n}` : r)).join(', ');
}

export default async function ContentPage({ searchParams }: PageProps<'/content'>) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const q = str(sp.q);
  const view = pickParam(sp.view, ['flagged', 'hidden', 'all'] as const) ?? 'flagged';
  const kind = pickParam(sp.kind, ['question', 'review'] as const);
  const [result, attention] = await Promise.all([fetchContent({ q, view, kind, page: num(sp.page) }), fetchAttention()]);
  const flaggedCount = attention.content;
  const noRole = can(admin.role, 'content.moderate') ? undefined : 'Only trust & safety, support and admins moderate posts.';

  return (
    <>
      <PageHeader
        title="Posts"
        description="Things attendees write that other people see: questions on the live Q&A screen, and reviews on a host’s public page. Hide anything with personal details, threats, scams or hate. Bad reviews that are honest stay up."
      />

      <nav aria-label="Post views" className="mb-3 flex gap-1.5">
        {views.map(([v, label]) => (
          <Link
            key={v}
            href={`/content?view=${v}${kind ? `&kind=${kind}` : ''}`}
            aria-current={view === v ? 'page' : undefined}
            className={cn(
              'inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold',
              view === v ? 'bg-white text-[#0b0b0c]' : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.1]',
            )}
          >
            {label}
            {v === 'flagged' && flaggedCount > 0 && <span className="rounded-full bg-pink px-1.5 text-[11px] text-[#0b0b0c]">{flaggedCount}</span>}
          </Link>
        ))}
      </nav>

      <Filters
        q={q}
        placeholder="Search text, author, event or host"
        hidden={{ view }}
        selects={[{ name: 'kind', value: kind, label: 'Type', options: [['question', 'Live Q&A questions'], ['review', 'Host reviews']] }]}
      />

      <Card>
        {result.items.length ? (
          <ul className="divide-y divide-white/[0.06]">
            {result.items.map((c) => {
              const flagged = !c.hidden && c.flags > 0 && !c.flagsCleared;
              const byline = [
                c.authorName &&
                  (c.userId ? (
                    <Link key="a" href={`/users/${c.userId}`} className="font-semibold text-white/80 hover:text-lime">
                      {c.authorName}
                    </Link>
                  ) : (
                    <span key="a">{c.authorName}</span>
                  )),
                c.eventTitle &&
                  (c.eventId ? (
                    <Link key="e" href={`/events/${c.eventId}`} className="hover:text-lime">
                      {c.eventTitle}
                    </Link>
                  ) : (
                    <span key="e">{c.eventTitle}</span>
                  )),
                c.hostName &&
                  (c.hostId ? (
                    <Link key="h" href={`/hosts/${c.hostId}`} className="hover:text-lime">
                      {c.hostName}
                    </Link>
                  ) : (
                    <span key="h">{c.hostName}</span>
                  )),
                c.createdAt && <span key="t">{timeAgo(c.createdAt)}</span>,
              ].filter(Boolean);
              return (
                <li key={c.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="flex flex-wrap items-center gap-2">
                      <Pill tone={c.kind === 'review' ? 'violet' : 'sky'}>{c.kind === 'review' ? 'Review' : 'Q&A question'}</Pill>
                      {c.stars !== undefined && (
                        <span className="text-xs text-amber" aria-label={`${c.stars} out of 5 stars`}>
                          {'★'.repeat(c.stars)}
                          <span className="text-white/20">{'★'.repeat(5 - c.stars)}</span>
                        </span>
                      )}
                      {c.hidden && <Status value="hidden" />}
                      {flagged && <Pill tone="pink">Flagged by {c.flags}</Pill>}
                      {c.flagsCleared && !c.hidden && <span className="text-xs text-muted-foreground">Kept up{c.flagsClearedBy ? ` by ${c.flagsClearedBy}` : ''}</span>}
                    </p>
                    <p className="mt-2 leading-relaxed text-white/90">“{c.text}”</p>
                    {byline.length > 0 && (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        {byline.map((part, i) => (
                          <span key={i}>
                            {i > 0 && ' · '}
                            {part}
                          </span>
                        ))}
                      </p>
                    )}
                    {c.flagReasons.length > 0 && <p className="mt-1 text-xs text-pink">Flags: {summarise(c.flagReasons)}</p>}
                    {c.hiddenReason && <p className="mt-1 text-xs text-muted-foreground">Hidden: {c.hiddenReason}</p>}
                  </div>
                  <span className="flex shrink-0 flex-wrap gap-1.5">
                    {!c.hidden ? (
                      <>
                        {flagged && (
                          <ActionDialog
                            action={moderateContent}
                            fields={{ id: c.id, decision: 'keep', kind: c.kind }}
                            tone="outline"
                            label="Keep up"
                            title="Leave this up?"
                            description="It’s fine: an honest complaint or a harmless question. It leaves the queue, and comes back if someone new flags it."
                            reason="optional"
                            disabledReason={noRole}
                          />
                        )}
                        <ActionDialog
                          action={moderateContent}
                          fields={{ id: c.id, decision: 'hide', kind: c.kind }}
                          tone="danger"
                          label="Hide"
                          title={c.kind === 'review' ? 'Hide this review?' : 'Hide this question?'}
                          description={
                            c.kind === 'review'
                              ? 'It disappears from the host’s public page and stops counting in their rating. The author isn’t told.'
                              : 'It disappears from the live screen and the Q&A list for everyone, including the host.'
                          }
                          reasonPlaceholder="Which rule it breaks, e.g. shares a phone number"
                          disabledReason={noRole}
                        />
                      </>
                    ) : (
                      <ActionDialog
                        action={moderateContent}
                        fields={{ id: c.id, decision: 'restore', kind: c.kind }}
                        tone="outline"
                        label="Show again"
                        title="Show this again?"
                        description="It goes back where it was. Do this when it was hidden by mistake."
                        reasonPlaceholder="Why it was OK after all"
                        disabledReason={noRole}
                      />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty title={view === 'flagged' ? 'Nothing flagged' : view === 'hidden' ? 'Nothing hidden' : 'No posts match'}>
            {view === 'flagged' ? 'When attendees flag a question or review, it shows up here.' : undefined}
          </Empty>
        )}
      </Card>
      <Pagination page={result.page} pages={result.pages} total={result.total} params={{ q, view, kind }} />
    </>
  );
}
