'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { Calendar } from 'iconsax-reactjs';
import { cn } from '@/lib/utils';

const presets = [
  ['7', '7 days', '7d'],
  ['30', '30 days', '30d'],
  ['90', '90 days', '90d'],
  ['365', '12 months', '12m'],
] as const;

type Props = {
  range: string;
  from?: string;
  to?: string;
  city?: string;
  category?: string;
  metric: string;
  cities: string[];
  /** `value` goes in the URL and to the API; `label` is shown. */
  categories: { value: string; label: string }[];
  today: string;
};

const pill = 'inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-colors';
const select = 'h-9 rounded-full border border-white/10 bg-[#111113] px-3 text-sm font-medium outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30';

/**
 * One row of filters above the dashboard. Everything lives in the URL, so a filtered view
 * can be shared and the page renders on the server. Dropdowns apply as soon as they change.
 */
export function OverviewFilters({ range, from, to, city, category, metric, cities, categories, today }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const [customOpen, setCustomOpen] = useState(range === 'custom');

  const href = (next: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { range, city, category, metric, ...next };
    for (const [k, v] of Object.entries(merged)) if (v && !(k === 'range' && v === '30') && !(k === 'metric' && v === 'revenue')) p.set(k, v);
    if (merged.range === 'custom') {
      if (from) p.set('from', from);
      if (to) p.set('to', to);
    }
    const s = p.toString();
    return s ? `/?${s}` : '/';
  };
  const filtered = !!(city || category || range !== '30');

  return (
    <form ref={form} action="/" className="mb-5 flex flex-wrap items-center gap-2" aria-label="Dashboard filters">
      <div role="group" aria-label="Time range" className="flex max-w-full overflow-x-auto rounded-full bg-white/[0.05] p-1">
        {presets.map(([value, label, short]) => (
          <Link
            key={value}
            href={href({ range: value })}
            aria-current={range === value ? 'true' : undefined}
            className={cn(pill, 'h-7 px-2.5 sm:px-3', range === value ? 'bg-white text-[#0b0b0c]' : 'text-white/70 hover:text-white')}
          >
            <span className="sm:hidden" aria-hidden>{short}</span>
            <span className="max-sm:sr-only">{label}</span>
          </Link>
        ))}
        <button
          type="button"
          aria-expanded={customOpen}
          onClick={() => setCustomOpen((v) => !v)}
          className={cn(pill, 'h-7 gap-1.5 px-2.5 sm:px-3', range === 'custom' ? 'bg-white text-[#0b0b0c]' : 'text-white/70 hover:text-white')}
        >
          <Calendar size={14} />
          Custom
        </button>
      </div>

      {customOpen && (
        <div className="flex items-center gap-1.5">
          <input type="hidden" name="range" value="custom" />
          <label className="sr-only" htmlFor="ov-from">From</label>
          <input id="ov-from" type="date" name="from" defaultValue={from} max={today} required className={cn(select, 'w-[140px] [color-scheme:dark]')} />
          <span className="text-xs text-muted-foreground">to</span>
          <label className="sr-only" htmlFor="ov-to">To</label>
          <input id="ov-to" type="date" name="to" defaultValue={to ?? today} max={today} required className={cn(select, 'w-[140px] [color-scheme:dark]')} />
          <button type="submit" className={cn(pill, 'h-9 bg-lime text-[#0b0b0c] hover:bg-lime/90')}>Apply</button>
        </div>
      )}
      {!customOpen && <input type="hidden" name="range" value={range} />}
      {metric !== 'revenue' && <input type="hidden" name="metric" value={metric} />}

      <label className="sr-only" htmlFor="ov-city">City</label>
      <select id="ov-city" name="city" defaultValue={city ?? ''} onChange={() => form.current?.requestSubmit()} className={select}>
        <option value="">All cities</option>
        {cities.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
      <label className="sr-only" htmlFor="ov-category">Category</label>
      <select id="ov-category" name="category" defaultValue={category ?? ''} onChange={() => form.current?.requestSubmit()} className={select}>
        <option value="">All categories</option>
        {categories.map((c) => (
          <option key={c.value} value={c.value}>{c.label}</option>
        ))}
      </select>
      <noscript>
        <button type="submit" className={cn(pill, 'bg-white/[0.08]')}>Apply</button>
      </noscript>
      {filtered && (
        <Link href="/" className="ml-1 text-sm font-semibold text-muted-foreground hover:text-white">
          Clear
        </Link>
      )}
    </form>
  );
}
