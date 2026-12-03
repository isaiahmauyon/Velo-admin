import 'server-only';
import { seed } from './seed';
import type { Database } from './types';

// In-memory stand-in for the Velo backend. It lives for as long as the server process and
// resets on restart. Replace the reads and writes in ./queries.ts and ./actions.ts with
// calls to the backend's /admin endpoints once they exist.

const g = globalThis as typeof globalThis & { __veloAdminDb?: Database };

export function db(): Database {
  g.__veloAdminDb ??= seed();
  return g.__veloAdminDb;
}
