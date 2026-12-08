import type React from 'react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SearchNormal1 } from 'iconsax-reactjs';
import { cn } from '@/lib/utils';

export function PageHeader({ title, description, actions, back }: { title: string; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-block text-xs font-semibold text-muted-foreground hover:text-white">
            ← {back.label}
          </Link>
        )}
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn('rounded-2xl border border-white/[0.06] bg-card', className)}>{children}</section>;
}

export function CardHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3.5">
      <h2 className="text-sm font-semibold">{title}</h2>
      {action}
    </div>
  );
}

const tones = {
  lime: 'bg-lime/12 text-lime',
  green: 'bg-emerald/12 text-emerald',
  amber: 'bg-amber/12 text-amber',
  red: 'bg-[#ff6b6b]/12 text-[#ff8a8a]',
  pink: 'bg-pink/12 text-pink',
  violet: 'bg-violet/15 text-[#a996ff]',
  sky: 'bg-sky/12 text-sky',
  gray: 'bg-white/[0.06] text-white/60',
};
export type Tone = keyof typeof tones;

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={cn('inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-xs font-semibold', tones[tone])}>{children}</span>;
}

const statusTones: Record<string, [Tone, string]> = {
  // events
  draft: ['gray', 'Draft'],
  in_review: ['amber', 'In review'],
  published: ['green', 'Live'],
  live: ['lime', 'Happening now'],
  suspended: ['red', 'Suspended'],
  ended: ['gray', 'Ended'],
  cancelled: ['gray', 'Cancelled'],
  // users
  active: ['green', 'Active'],
  // kyc
  unverified: ['gray', 'Not submitted'],
  pending: ['amber', 'Needs review'],
  verified: ['green', 'Verified'],
  rejected: ['red', 'Rejected'],
  // orders
  paid: ['green', 'Paid'],
  free: ['sky', 'Free'],
  refund_requested: ['amber', 'Refund requested'],
  refund_failed: ['red', 'Refund failed'],
  refunded: ['gray', 'Refunded'],
  awaiting_payment: ['amber', 'Awaiting payment'],
  expired: ['gray', 'Expired'],
  // tickets
  valid: ['green', 'Valid'],
  used: ['sky', 'Checked in'],
  void: ['gray', 'Void'],
  transferred: ['gray', 'Moved to someone else'],
  transfer_pending: ['amber', 'Transfer pending'],
  unconfirmed: ['amber', 'Not confirmed'],
  // staff
  invited: ['amber', 'Invited'],
  disabled: ['gray', 'Disabled'],
  // payments
  abandoned: ['gray', 'Abandoned'],
  recovered: ['green', 'Recovered'],
  processed: ['green', 'Processed'],
  contested: ['violet', 'Contested'],
  accepted: ['gray', 'Accepted'],
  won: ['green', 'Won'],
  lost: ['red', 'Lost'],
  completed: ['green', 'Done'],
  // payouts
  scheduled: ['sky', 'Scheduled'],
  processing: ['violet', 'Processing'],
  failed: ['red', 'Failed'],
  on_hold: ['amber', 'On hold'],
  // reports
  open: ['pink', 'Open'],
  resolved: ['green', 'Resolved'],
  dismissed: ['gray', 'Dismissed'],

  email_delivered: ['green', 'Delivered'],
  email_opened: ['sky', 'Opened'],
  email_bounced: ['red', 'Bounced'],
  email_spam_complaint: ['red', 'Marked as spam'],
  email_queued: ['gray', 'Sending'],
  email_sent: ['sky', 'Sent'],
  email_failed: ['red', 'Failed'],

  visible: ['green', 'Showing'],
  hidden: ['gray', 'Hidden'],
  paused: ['amber', 'Paused'],
};

export function Status({ value }: { value: string }) {
  const [tone, label] = statusTones[value] ?? ['gray', value];
  return <Pill tone={tone}>{label}</Pill>;
}

/** GET form so filters live in the URL and work without JavaScript. */
export function Filters({
  q,
  placeholder,
  selects = [],
  hidden = {},
  children,
}: {
  q?: string;
  /** Leave out for lists the backend can't search; only the selects show then. */
  placeholder?: string;
  /** Params to keep when the form is submitted, e.g. the current tab. */
  hidden?: Record<string, string | undefined>;
  selects?: { name: string; value?: string; label: string; options: [string, string][] }[];
  /** Extra inputs, shown after the selects. */
  children?: ReactNode;
}) {
  return (
    <form className="mb-4 flex flex-wrap gap-2" role="search">
      {Object.entries(hidden).map(([name, value]) => value && <input key={name} type="hidden" name={name} value={value} />)}
      {placeholder !== undefined && (
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search</span>
          <SearchNormal1 size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            name="q"
            defaultValue={q}
            placeholder={placeholder}
            className="h-10 w-full rounded-xl border border-input bg-[#111113] pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
          />
        </label>
      )}
      {selects.map((s) => (
        <label key={s.name}>
          <span className="sr-only">{s.label}</span>
          <select
            name={s.name}
            defaultValue={s.value ?? ''}
            className="h-10 rounded-xl border border-input bg-[#111113] px-3 text-sm outline-none focus-visible:border-ring"
          >
            <option value="">{s.label}: all</option>
            {s.options.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {children}
      <button type="submit" className="h-10 rounded-xl bg-white/[0.08] px-4 text-sm font-semibold hover:bg-white/[0.12]">
        Apply
      </button>
    </form>
  );
}

export function Pagination({
  page,
  pages,
  total,
  params,
  pageParam = 'page',
  hash,
}: {
  page: number;
  pages: number;
  total: number;
  params: Record<string, string | undefined>;
  /** For a second list on a page, which pages on its own param. */
  pageParam?: string;
  /** An anchor to jump back to after paging. */
  hash?: string;
}) {
  const href = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
    if (p > 1) sp.set(pageParam, String(p));
    const s = sp.toString();
    return `${s ? `?${s}` : '?'}${hash ? `#${hash}` : ''}`;
  };
  return (
    <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-5 py-3 text-xs text-muted-foreground">
      <span>
        {total} {total === 1 ? 'result' : 'results'}
      </span>
      {pages > 1 && (
        <span className="flex items-center gap-1">
          {page > 1 ? <Link className="rounded-md px-2 py-1 hover:bg-white/[0.06] hover:text-white" href={href(page - 1)}>Previous</Link> : null}
          <span className="px-2">
            Page {page} of {pages}
          </span>
          {page < pages ? <Link className="rounded-md px-2 py-1 hover:bg-white/[0.06] hover:text-white" href={href(page + 1)}>Next</Link> : null}
        </span>
      )}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      <p className="text-sm font-semibold">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium">{children}</dd>
    </div>
  );
}

/** Reads a single string search param and narrows it to an allowed set. */
export function pickParam<T extends string>(value: string | string[] | undefined, allowed: readonly T[]): T | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return allowed.includes(v as T) ? (v as T) : undefined;
}

export const str = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
export const num = (value: string | string[] | undefined) => Math.max(1, Number(str(value)) || 1);

const inputClass =
  'h-10 w-full rounded-xl border border-input bg-[#111113] px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30';

/** Labelled text input for use inside dialogs and forms. */
export function TextField({ label, hint, ...props }: { label: string; hint?: ReactNode } & React.ComponentProps<'input'>) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-white/80">{label}</span>
      <input {...props} className={inputClass} />
      {hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function SelectField({ label, options, ...props }: { label: string; options: [string, string][] } & React.ComponentProps<'select'>) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-white/80">{label}</span>
      <select {...props} className={inputClass}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** `?a=1&b=2` from params, skipping empty ones (or `?` when none are left). */
export function queryString(params: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `?${s}` : '?';
}

/**
 * Filters that came from a link on another page (this event's orders, this host's payouts…),
 * shown as chips that clear one filter each. `params` is every current filter.
 */
export function ActiveFilters({ params, chips }: { params: Record<string, string | undefined>; chips: { name: string; label: ReactNode }[] }) {
  const shown = chips.filter((c) => params[c.name]);
  if (!shown.length) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
      {shown.map((c) => (
        <span key={c.name} className="inline-flex h-8 items-center gap-2 rounded-full border border-lime/30 bg-lime/[0.06] pl-3 pr-1">
          {c.label}
          <Link href={queryString({ ...params, [c.name]: undefined })} aria-label="Remove this filter" className="flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-white/[0.08] hover:text-white">
            ×
          </Link>
        </span>
      ))}
    </div>
  );
}

/** A plain link styled as an outline button, for downloads served by our route handlers. */
export function DownloadLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} download className="inline-flex h-9 items-center rounded-lg border border-input px-4 text-sm font-medium hover:bg-white/[0.06]">
      {children}
    </a>
  );
}
