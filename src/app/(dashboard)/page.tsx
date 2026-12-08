import Link from 'next/link';
import { ArrowDown, ArrowRight2, ArrowUp } from 'iconsax-reactjs';
import { OverviewFilters } from '@/components/overview-filters';
import { SalesChart } from '@/components/sales-chart';
import { Card, CardHeader, PageHeader, pickParam, str } from '@/components/ui-bits';
import { formatCount, formatDate, formatNaira, formatNairaCompact, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';
import { requireAdmin } from '@/server/auth';
import { fetchFilterOptions, fetchOverview, type OverviewFilter } from '@/server/api/overview';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function Change({ value, period }: { value: number | null; period: string }) {
  if (value === null) return <span className="text-muted-foreground">Nothing in the {period} before</span>;
  const pct = Math.round(value * 100);
  if (pct === 0) return <span className="text-muted-foreground">Same as the {period} before</span>;
  const up = pct > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span className="inline-flex items-center gap-1">
      <span className={cn('inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold', up ? 'bg-emerald/12 text-emerald' : 'bg-[#ff6b6b]/12 text-[#ff8a8a]')}>
        <Icon size={11} />
        {Math.abs(pct)}%
      </span>
      <span className="text-muted-foreground">vs {period} before</span>
    </span>
  );
}

/** Horizontal bars for a share-of-total breakdown. Clicking a row filters the whole dashboard. */
function Breakdown({ title, rows, hrefFor, active }: { title: string; rows: { label: string; value: number }[]; hrefFor: (label: string) => string; active?: string }) {
  const total = rows.reduce((s, r) => s + r.value, 0);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const shown = rows.slice(0, 6);
  const rest = rows.slice(6).reduce((s, r) => s + r.value, 0);
  return (
    <Card>
      <CardHeader title={title} action={active && <span className="text-xs text-muted-foreground">Click again to clear</span>} />
      {shown.length ? (
        <ul className="space-y-1 p-3">
          {shown.map((r) => (
            <li key={r.label}>
              <Link
                href={hrefFor(r.label)}
                scroll={false}
                aria-current={active === r.label ? 'true' : undefined}
                className={cn('block rounded-lg px-2 py-1.5 hover:bg-white/[0.04]', active === r.label && 'bg-white/[0.06]')}
              >
                <span className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate font-medium">{r.label}</span>
                  <span className="shrink-0 tabular-nums">
                    {formatNairaCompact(r.value)} <span className="text-xs text-muted-foreground">{total ? Math.round((r.value / total) * 100) : 0}%</span>
                  </span>
                </span>
                <span className="mt-1.5 block h-1.5 rounded-full bg-white/[0.05]">
                  <span className="block h-full rounded-full bg-lime/80" style={{ width: `${(r.value / max) * 100}%` }} />
                </span>
              </Link>
            </li>
          ))}
          {rest > 0 && <li className="px-2 pt-1 text-xs text-muted-foreground">Everything else: {formatNairaCompact(rest)}</li>}
        </ul>
      ) : (
        <p className="px-5 py-8 text-center text-sm text-muted-foreground">No sales in this period.</p>
      )}
    </Card>
  );
}

export default async function OverviewPage({ searchParams }: PageProps<'/'>) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const from = str(sp.from);
  const to = str(sp.to);
  const filter: OverviewFilter = {
    range: pickParam(sp.range, ['7', '30', '90', '365', 'custom'] as const) ?? '30',
    from: from && DATE_RE.test(from) ? from : undefined,
    to: to && DATE_RE.test(to) ? to : undefined,
    city: str(sp.city),
    category: str(sp.category),
    metric: pickParam(sp.metric, ['revenue', 'tickets'] as const) ?? 'revenue',
  };
  const [o, options] = await Promise.all([fetchOverview(filter), fetchFilterOptions()]);
  const first = admin.name.split(' ')[0];

  const periodWord = o.period.custom ? `${o.period.days} days` : filter.range === '365' ? '12 months' : `${filter.range} days`;
  const periodText = `${formatDate(o.period.start)} – ${formatDate(o.period.end)}`;
  const categoryLabel = options.categories.find((c) => c.value === filter.category)?.label ?? filter.category;
  const scope = [filter.city, categoryLabel].filter(Boolean).join(' · ');

  const qs = (next: Partial<Record<keyof OverviewFilter, string | undefined>>) => {
    const p = new URLSearchParams();
    const merged = { ...filter, ...next };
    for (const [k, v] of Object.entries(merged)) {
      if (!v || (k === 'range' && v === '30') || (k === 'metric' && v === 'revenue')) continue;
      if ((k === 'from' || k === 'to') && merged.range !== 'custom') continue;
      p.set(k, v);
    }
    const s = p.toString();
    return s ? `/?${s}` : '/';
  };

  // `change`, `series`, `byCity`, `byCategory` and `topEvents` are newer additions to the overview.
  // Each section is left out when its data is missing.
  const stats = [
    { label: 'Ticket sales', value: formatNairaCompact(o.gmv), title: formatNaira(o.gmv), change: o.change?.gmv },
    { label: 'Velo commission', value: formatNairaCompact(o.commission), title: formatNaira(o.commission), change: o.change?.commission },
    { label: 'Tickets sold', value: formatCount(o.tickets), title: `${formatCount(o.orders)} paid orders`, change: o.change?.tickets },
    { label: 'Average order', value: formatNaira(o.avgOrder), title: 'Ticket price only, before the service fee', change: o.change?.avgOrder },
  ];

  const groups = [
    {
      title: 'Money',
      items: [
        { count: o.attention.payments, label: 'Payment problems', href: '/payments', urgent: true },
        // Older backends only send the combined count.
        ...(o.attention.payoutsFailed !== undefined || o.attention.payoutsHeld !== undefined
          ? [
              { count: o.attention.payoutsFailed ?? 0, label: 'Payouts failed', href: '/payouts?status=failed', urgent: true },
              { count: o.attention.payoutsHeld ?? 0, label: 'Payouts on hold', href: '/payouts?status=on_hold', urgent: true },
            ]
          : [{ count: o.attention.payouts, label: 'Payouts failed or on hold', href: '/payouts', urgent: true }]),
        { count: o.attention.orders, label: 'Refund requests', href: '/orders?status=refund_requested' },
      ],
    },
    {
      title: 'Trust & safety',
      items: [
        { count: o.attention.reports, label: 'Open reports', href: '/reports?status=open', urgent: true },
        { count: o.attention.content, label: 'Flagged posts', href: '/content' },
        { count: o.attention.events, label: 'Events to review', href: '/events?status=in_review' },
        { count: o.attention.hosts, label: 'Hosts to verify', href: '/hosts?kyc=pending' },
      ],
    },
    {
      title: 'Legal deadlines',
      items: [{ count: o.attention.privacy, label: 'Privacy requests', href: '/privacy', urgent: true }],
    },
  ]
    .map((g) => ({ ...g, items: g.items.filter((i) => i.count > 0) }))
    .filter((g) => g.items.length);
  const waiting = groups.reduce((s, g) => s + g.items.reduce((t, i) => t + i.count, 0), 0);
  const hasSales = !!o.series?.some((p) => p.revenue > 0 || p.tickets > 0);
  const hasBreakdowns = !!(o.byCity || o.byCategory || o.topEvents);

  return (
    <>
      <PageHeader
        title={`Hi ${first}`}
        description={
          <>
            {periodText}
            {scope && (
              <>
                {' · '}
                <span className="text-white">{scope}</span>
              </>
            )}
          </>
        }
      />

      <OverviewFilters
        range={filter.range!}
        from={filter.from}
        to={filter.to}
        city={filter.city}
        category={filter.category}
        metric={filter.metric!}
        cities={options.cities}
        categories={options.categories}
        today={o.period.today}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="min-w-0 p-4 sm:p-5">
            <p className="text-xs font-medium text-muted-foreground">{s.label}</p>
            <p className="mt-2 truncate font-display text-xl font-bold tracking-tight sm:text-[28px]" title={s.title}>
              {s.value}
            </p>
            {s.change !== undefined && (
              <p className="mt-2 text-xs">
                <Change value={s.change} period={periodWord} />
              </p>
            )}
          </Card>
        ))}
      </div>

      <div className={cn('mt-4 grid items-start gap-4', o.series ? 'lg:grid-cols-[minmax(0,1fr)_320px]' : 'lg:grid-cols-2')}>
        {o.series && (
        <Card className="relative">
          <CardHeader
            title={filter.metric === 'tickets' ? 'Tickets sold' : 'Ticket sales'}
            action={
              <div role="group" aria-label="Chart shows" className="flex rounded-full bg-white/[0.05] p-0.5 text-xs font-semibold">
                {(
                  [
                    ['revenue', 'Naira'],
                    ['tickets', 'Tickets'],
                  ] as const
                ).map(([m, label]) => (
                  <Link
                    key={m}
                    href={qs({ metric: m })}
                    scroll={false}
                    aria-current={filter.metric === m ? 'true' : undefined}
                    className={cn('rounded-full px-3 py-1', filter.metric === m ? 'bg-white text-[#0b0b0c]' : 'text-white/70 hover:text-white')}
                  >
                    {label}
                  </Link>
                ))}
              </div>
            }
          />
          <div className="px-4 pb-4 pt-5 sm:px-5">
            {hasSales ? (
              <SalesChart points={o.series} unit={o.period.unit ?? 'day'} metric={filter.metric!} />
            ) : (
              <p className="py-24 text-center text-sm text-muted-foreground">No ticket sales match these filters.</p>
            )}
          </div>
        </Card>
        )}

        <div className={cn('space-y-4', !o.series && 'contents')}>
          <Card className="grid grid-cols-2 divide-x divide-white/[0.06]">
            <Link href="/payouts?status=scheduled" className="rounded-l-2xl p-4 hover:bg-white/[0.03]">
              <p className="text-xs text-muted-foreground">Owed to hosts</p>
              <p className="mt-1 font-display text-lg font-bold" title={formatNaira(o.pendingPayouts)}>{formatNairaCompact(o.pendingPayouts)}</p>
              <p className="text-[11px] text-muted-foreground">Right now</p>
            </Link>
            <Link href="/events?status=published" className="rounded-r-2xl p-4 hover:bg-white/[0.03]">
              <p className="text-xs text-muted-foreground">Live events</p>
              <p className="mt-1 font-display text-lg font-bold">{formatCount(o.liveEvents)}</p>
              <p className="text-[11px] text-muted-foreground">{formatCount(o.newUsers)} new accounts</p>
            </Link>
          </Card>

          <Card>
            <CardHeader title="Needs attention" action={waiting > 0 && <span className="rounded-full bg-pink/15 px-2 py-0.5 text-xs font-bold text-pink">{waiting}</span>} />
            {groups.length ? (
              <div className="py-1">
                {groups.map((g) => (
                  <div key={g.title} className="px-2 py-1.5">
                    <p className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/70">{g.title}</p>
                    <ul>
                      {g.items.map((a) => (
                        <li key={a.href}>
                          <Link href={a.href} className="group flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-white/[0.04]">
                            <span className={cn('size-1.5 shrink-0 rounded-full', a.urgent ? 'bg-[#ff6b6b]' : 'bg-amber')} aria-hidden />
                            <span className="flex-1 text-white/85">{a.label}</span>
                            <span className="min-w-6 rounded-md bg-white/[0.06] px-1.5 text-center text-xs font-bold tabular-nums">{a.count}</span>
                            <ArrowRight2 size={14} className="text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="px-5 py-10 text-center text-sm text-muted-foreground">Nothing waiting. Nice.</p>
            )}
          </Card>
        </div>
      </div>

      {hasBreakdowns && (
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {o.byCity && <Breakdown title="Sales by city" rows={o.byCity} active={filter.city} hrefFor={(c) => qs({ city: filter.city === c ? undefined : c })} />}
        {o.byCategory && <Breakdown title="Sales by category" rows={o.byCategory} active={filter.category} hrefFor={(c) => qs({ category: filter.category === c ? undefined : c })} />}

        {o.topEvents && (
        <Card className="md:col-span-2 xl:col-span-1">
          <CardHeader title="Top events" action={<span className="text-xs text-muted-foreground">Sales in this period</span>} />
          {o.topEvents.length ? (
            <ol className="divide-y divide-white/[0.06]">
              {o.topEvents.map(({ event: e, revenue, tickets }, i) => (
                <li key={e.id}>
                  <Link href={`/events/${e.id}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-white/[0.03]">
                    <span className="w-4 text-xs font-bold tabular-nums text-muted-foreground">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{e.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[e.hostName, e.city].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="text-right tabular-nums">
                      <span className="block text-sm font-semibold">{formatNairaCompact(revenue)}</span>
                      <span className="block text-xs text-muted-foreground">{formatCount(tickets)} tickets</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <p className="px-5 py-8 text-center text-sm text-muted-foreground">No sales in this period.</p>
          )}
        </Card>
        )}
      </div>
      )}

      <Card className="mt-4">
        <CardHeader title="Recent admin activity" action={<Link href="/audit" className="text-xs font-semibold text-lime hover:underline">Audit log</Link>} />
        {o.recentAudit.length === 0 && <p className="px-5 py-8 text-center text-sm text-muted-foreground">No admin activity yet.</p>}
        <ul className="grid grid-cols-1 md:grid-cols-2">
          {o.recentAudit.map((a) => (
            <li key={a.id} className="min-w-0 border-b border-white/[0.06] px-5 py-3 text-sm">
              <p className="truncate">
                <span className="font-semibold">{a.adminName}</span> <span className="text-white/70">{a.action.toLowerCase()}</span>{' '}
                <span className="font-semibold">{a.targetLabel}</span>
              </p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {timeAgo(a.at)}
                {a.detail ? ` · ${a.detail}` : ''}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
