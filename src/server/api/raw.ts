import 'server-only';
import { fromKobo } from './money';

// Small readers for untyped JSON from the backend. Many admin responses are `Map<String,Object>`
// in openapi, so every mapper reads fields defensively through these and never trusts a shape.

export type Raw = Record<string, unknown>;

export const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
export const s = (v: unknown) => (typeof v === 'string' ? v : '');
export const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
export const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : []);

/** The first key holding a non-empty string. */
export function pickStr(r: Raw, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = r[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return undefined;
}

/** The first key holding a finite number (numeric strings count, since Java longs sometimes arrive as strings). */
export function pickNum(r: Raw, ...keys: string[]): number | undefined {
  for (const k of keys) {
    const v = r[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v);
  }
  return undefined;
}

export function pickBool(r: Raw, ...keys: string[]): boolean | undefined {
  for (const k of keys) if (typeof r[k] === 'boolean') return r[k] as boolean;
  return undefined;
}

/**
 * Whole naira from the first of `keys` present, every one of which must hold kobo (see ./money.ts).
 * Don't list a naira field or a deprecated unsuffixed one here as a fallback.
 */
export function pickKobo(r: Raw, ...keys: string[]): number | undefined {
  const v = pickNum(r, ...keys);
  return v === undefined ? undefined : fromKobo(v);
}

/** Enums arrive UPPER_CASE on entities and lower_case elsewhere. */
export const enumValue = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().toLowerCase().replace(/[\s-]+/g, '_') : undefined);

/** A person's display name from `name`, `fullName` or `firstName` + `lastName`. */
export function personName(r: Raw): string | undefined {
  const full = [pickStr(r, 'firstName'), pickStr(r, 'lastName')].filter(Boolean).join(' ');
  return pickStr(r, 'name', 'fullName', 'displayName') ?? (full || undefined);
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Every admin path id is a UUID. Checking first turns a stray old link into a 404, not a 400 from the API. */
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

export const PAGE_SIZE = 25;

/** `AdminPage<T>`: `{ items, total, page, pages }`, 1-based. Same shape the console's Pagination takes. */
export type AdminPage<T> = { items: T[]; total: number; page: number; pages: number };

export function toPage<T>(raw: unknown, map: (r: Raw) => T | null): AdminPage<T> {
  const r = obj(raw);
  const items = list(r.items ?? r.content)
    .map(map)
    .filter((x): x is T => x !== null);
  const total = pickNum(r, 'total', 'totalElements') ?? items.length;
  return {
    items,
    total,
    page: Math.max(1, pickNum(r, 'page') ?? 1),
    pages: Math.max(1, pickNum(r, 'pages', 'totalPages') ?? Math.ceil(total / PAGE_SIZE)),
  };
}
