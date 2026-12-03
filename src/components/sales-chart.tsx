import { formatCount, formatDayShort, formatMonth, formatNaira, formatNairaCompact } from '@/lib/format';
import { cn } from '@/lib/utils';

type Point = { start: string; end: string; revenue: number; tickets: number };

/** A round axis top so gridlines land on readable numbers (e.g. 2.5M, 5M, 7.5M, 10M). */
function niceMax(max: number) {
  if (max <= 0) return 4;
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s * 4 >= max) ?? 10 * pow;
  return step * 4;
}

export function bucketLabel(p: Point, unit: 'day' | 'week' | 'month') {
  if (unit === 'month') return formatMonth(p.start);
  if (unit === 'week') return `${formatDayShort(p.start)} – ${formatDayShort(new Date(new Date(p.end).getTime() - 1).toISOString())}`;
  return formatDayShort(p.end);
}

/**
 * Bar chart of sales per day, week or month. Server-rendered HTML: each bar is its own hover and
 * keyboard target with a tooltip, gridlines sit on round numbers, and a table view sits underneath.
 */
export function SalesChart({ points, unit, metric }: { points: Point[]; unit: 'day' | 'week' | 'month'; metric: 'revenue' | 'tickets' }) {
  const value = (p: Point) => (metric === 'revenue' ? p.revenue : p.tickets);
  const fmtAxis = (n: number) => (metric === 'revenue' ? (n === 0 ? '₦0' : formatNairaCompact(n)) : formatCount(n));
  const fmtFull = (n: number) => (metric === 'revenue' ? formatNaira(n) : `${formatCount(n)} tickets`);
  const top = niceMax(Math.max(0, ...points.map(value)));
  const ticks = [4, 3, 2, 1, 0].map((i) => (top / 4) * i);
  const labelEvery = Math.max(1, Math.ceil(points.length / 6));
  const peak = points.reduce((best, p) => (value(p) > value(best) ? p : best), points[0]!);
  const total = points.reduce((s, p) => s + value(p), 0);

  return (
    <div>
      <div className="flex">
        {/* y-axis labels */}
        <div className="relative mr-2 h-60 w-12 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground" aria-hidden>
          {ticks.map((t, i) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(i / 4) * 100}%` }}>
              {fmtAxis(t)}
            </span>
          ))}
        </div>

        <div className="relative h-60 flex-1">
          {/* gridlines */}
          {ticks.map((t, i) => (
            <div key={t} aria-hidden className={cn('absolute inset-x-0 border-t', i === 4 ? 'border-white/20' : 'border-dashed border-white/[0.07]')} style={{ top: `${(i / 4) * 100}%` }} />
          ))}

          <ol className="relative flex h-full items-end gap-[2px]" aria-label={`${metric === 'revenue' ? 'Ticket sales' : 'Tickets sold'} per ${unit}`}>
            {points.map((p, i) => {
              const v = value(p);
              const h = top ? (v / top) * 100 : 0;
              const label = bucketLabel(p, unit);
              const edge = i < points.length * 0.2 ? 'left-0' : i > points.length * 0.8 ? 'right-0' : 'left-1/2 -translate-x-1/2';
              return (
                <li key={p.start} className="group relative flex h-full flex-1 items-end outline-none" tabIndex={0} aria-label={`${label}: ${fmtFull(v)}`}>
                  <div
                    className={cn(
                      'w-full rounded-t-[4px] transition-colors',
                      p === peak && v > 0 ? 'bg-lime' : 'bg-lime/70',
                      'group-hover:bg-lime group-focus-visible:bg-lime group-focus-visible:ring-2 group-focus-visible:ring-white',
                    )}
                    style={{ height: `${v > 0 ? Math.max(1.5, h) : 0}%` }}
                  />
                  <div
                    role="tooltip"
                    className={cn(
                      'pointer-events-none absolute top-0 z-10 hidden whitespace-nowrap rounded-lg border border-white/10 bg-[#1f1f22] px-3 py-2 shadow-xl group-hover:block group-focus-visible:block',
                      edge,
                    )}
                  >
                    <p className="font-display text-sm font-bold text-white">{metric === 'revenue' ? formatNaira(p.revenue) : formatCount(p.tickets)}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {label} · {metric === 'revenue' ? `${formatCount(p.tickets)} tickets` : formatNaira(p.revenue)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {/* x-axis labels */}
      <div className="ml-14 mt-2 flex gap-[2px] text-[11px] text-muted-foreground" aria-hidden>
        {points.map((p, i) => (
          <span key={p.start} className="relative flex-1">
            {i % labelEvery === 0 && <span className="absolute left-0 whitespace-nowrap">{unit === 'month' ? formatMonth(p.start).split(' ')[0] : formatDayShort(unit === 'week' ? p.start : p.end)}</span>}
          </span>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Busiest {unit}: <b className="font-semibold text-white">{bucketLabel(peak, unit)}</b> with {fmtFull(value(peak))}
          {' · '}Average {fmtFull(Math.round(total / Math.max(1, points.length)))} a {unit}
        </span>
        <details className="group/table">
          <summary className="cursor-pointer list-none font-semibold text-lime hover:underline">Show as table</summary>
          <div className="absolute left-4 right-4 z-20 mt-2 max-h-72 overflow-auto rounded-xl border border-white/10 bg-[#151517] p-2 shadow-2xl sm:left-auto sm:right-5 sm:w-80">
            <table className="w-full text-left text-xs">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5 font-medium">{unit === 'day' ? 'Day' : unit === 'week' ? 'Week' : 'Month'}</th>
                  <th className="px-2 py-1.5 text-right font-medium">Sales</th>
                  <th className="px-2 py-1.5 text-right font-medium">Tickets</th>
                </tr>
              </thead>
              <tbody className="tabular-nums text-white/90">
                {[...points].reverse().map((p) => (
                  <tr key={p.start} className="border-t border-white/[0.06]">
                    <td className="px-2 py-1.5">{bucketLabel(p, unit)}</td>
                    <td className="px-2 py-1.5 text-right">{formatNaira(p.revenue)}</td>
                    <td className="px-2 py-1.5 text-right">{formatCount(p.tickets)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </div>
  );
}
