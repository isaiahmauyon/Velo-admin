import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, Empty, PageHeader, Pagination, num, str } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatNaira } from '@/lib/format';
import { fetchFeeIncome } from '@/server/api/platform';
import { requireAdmin } from '@/server/auth';
import { ApiError } from '@/server/api/errors';

export const metadata: Metadata = { title: 'Fee income' };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const dateInput = 'rounded-lg border border-white/10 bg-card px-2 py-1.5 text-sm text-white';
export default async function FeeIncomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  if (admin.role !== 'owner' && admin.role !== 'finance') return <><PageHeader title="Fee income" description="Velo’s net service fee after refunds."/><Card className="p-5 text-sm text-muted-foreground">Only owners and Finance can view fee income.</Card></>;
  const sp = await searchParams;
  const fromRaw = str(sp.from ?? '') ?? ''; const toRaw = str(sp.to ?? '') ?? '';
  const from = DATE_RE.test(fromRaw) ? fromRaw : undefined; const to = DATE_RE.test(toRaw) ? toRaw : undefined;
  let data;
  try { data = await fetchFeeIncome({ page: num(sp.page), from, to }); }
  catch (e) { if (!(e instanceof ApiError) || e.status !== 403) throw e; return <><PageHeader title="Fee income" description="Velo’s net service fee after refunds."/><Card className="p-5 text-sm text-muted-foreground">You no longer have permission to view this report. Ask an owner to check your role.</Card></>; }
  return <><PageHeader title="Fee income" description="Velo’s net service fee after refunds." actions={<Link href="/audit?targetType=payout" className="text-xs text-muted-foreground hover:text-white">Audit log</Link>}/>
    <form className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-white/[0.06] bg-card p-4"><label className="grid gap-1 text-xs text-muted-foreground">From<input className={dateInput} type="date" name="from" defaultValue={from}/></label><label className="grid gap-1 text-xs text-muted-foreground">To<input className={dateInput} type="date" name="to" defaultValue={to}/></label><button className="h-9 rounded-lg bg-lime px-4 text-sm font-semibold text-black">Apply</button><Link href="/fee-income" className="px-2 py-2 text-xs text-muted-foreground">Clear</Link></form>
    <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[['Net fee earned',data.totals.feeEarned],['Fees charged',data.totals.feeCharged],['Fees refunded',data.totals.feeRefunded],['Gross sales',data.totals.grossSales]].map(([label,value])=><Card key={String(label)} className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold tabular-nums">{formatNaira(Number(value))}</p></Card>)}</div>
    <p className="mb-3 text-xs text-muted-foreground">{data.totals.events} events · {data.totals.orders} orders · {formatNaira(data.totals.refunded)} refunded to buyers</p><Card>{data.items.length ? <Table><TableHeader><tr><TableHead>Event</TableHead><TableHead>Organizer</TableHead><TableHead className="text-right">Orders</TableHead><TableHead className="text-right">Gross sales</TableHead><TableHead className="text-right">Fee charged</TableHead><TableHead className="text-right">Fee refunded</TableHead><TableHead className="text-right">Fee earned</TableHead></tr></TableHeader><TableBody>{data.items.map((r)=><TableRow key={r.eventId}><TableCell><Link href={`/events/${r.eventId}`} className="font-semibold hover:text-lime">{r.title}</Link></TableCell><TableCell>{r.organizer?.id ? <Link href={`/users/${r.organizer.id}`} className="hover:text-lime">{r.organizer.name ?? 'Organizer'}</Link> : r.organizer?.name ?? 'Unknown organizer'}{r.organizer?.email && <span className="block text-xs text-muted-foreground">{r.organizer.email}</span>}</TableCell><TableCell className="text-right">{r.orders}</TableCell><TableCell className="text-right">{formatNaira(r.grossSales)}</TableCell><TableCell className="text-right">{formatNaira(r.feeCharged)}</TableCell><TableCell className="text-right">{formatNaira(r.feeRefunded)}</TableCell><TableCell className="text-right font-semibold">{formatNaira(r.feeEarned)}</TableCell></TableRow>)}</TableBody></Table> : <Empty title="No fee income for this period"/>}</Card>
    {data.pages > 1 && <div className="mt-4"><Pagination page={data.page} pages={data.pages} total={data.total} params={{from, to}}/></div>}
  </>;
}
