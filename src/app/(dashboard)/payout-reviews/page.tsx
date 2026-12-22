import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionDialog } from '@/components/action-dialog';
import { Card, Empty, PageHeader } from '@/components/ui-bits';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/lib/format';
import { can } from '@/lib/permissions';
import { payoutAccountAction } from '@/server/api-actions';
import { fetchPayoutReviews } from '@/server/api/platform';
import { requireAdmin } from '@/server/auth';

export const metadata: Metadata = { title: 'Payout reviews' };
export default async function PayoutReviewsPage() {
  const admin = await requireAdmin();
  const rows = await fetchPayoutReviews();
  const allowed = can(admin.role, 'payouts.manage');
  return <><PageHeader title="Payout reviews" description="Compare payout account names with verified identity before approving. Every decision requires an audit reason." /><Card>
    {rows.length ? <Table><TableHeader><tr><TableHead>Organizer</TableHead><TableHead>Bank account</TableHead><TableHead>Identity</TableHead><TableHead>Review</TableHead><TableHead className="text-right">Actions</TableHead></tr></TableHeader><TableBody>{rows.map((r) => {
      const pending = r.pendingChange?.needsReview;
      return <TableRow key={r.hostId}><TableCell><Link className="font-semibold hover:text-lime" href={`/hosts/${r.hostId}`}>{r.name}</Link>{r.email && <span className="block text-xs text-muted-foreground">{r.email}</span>}</TableCell><TableCell>{pending ? <>{r.pendingChange?.bankName} ••{r.pendingChange?.last4}<span className="block text-xs text-muted-foreground">{r.pendingChange?.accountName}</span></> : <>{r.bankName} ••{r.last4}<span className="block text-xs text-muted-foreground">{r.accountName}</span></>}</TableCell><TableCell>{r.legalName ?? '—'}<span className="block text-xs text-muted-foreground">BVN ••{r.bvnLast4 ?? '—'}{r.identityVerifiedAt ? ` · verified ${formatDateTime(r.identityVerifiedAt)}` : ''}</span></TableCell><TableCell>{r.reviewStatus ?? 'Pending'}{r.reviewNote && <span className="block text-xs text-muted-foreground">{r.reviewNote}</span>}{r.frozen && <span className="block text-xs text-destructive">Payouts frozen</span>}</TableCell><TableCell><div className="flex justify-end gap-2"><ActionDialog action={payoutAccountAction} fields={{ id: r.hostId, action: 'approve' }} label="Approve" title="Approve payout account?" description={<>Compare <b>{r.legalName ?? 'the BVN name'}</b> with <b>{pending ? r.pendingChange?.accountName : r.accountName}</b>. A pending bank change still waits for its hold period.</>} disabledReason={allowed ? undefined : 'Only Finance and owners can manage payouts.'} /><ActionDialog action={payoutAccountAction} fields={{ id: r.hostId, action: 'reject' }} label="Reject" tone="danger" title="Reject payout account?" description="The organizer will need to correct the account details." disabledReason={allowed ? undefined : 'Only Finance and owners can manage payouts.'} /></div></TableCell></TableRow>;
    })}</TableBody></Table> : <Empty title="No payout accounts need review" />}
  </Card></>;
}
