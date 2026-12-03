import 'server-only';
import { ApiError } from './errors';
import { isUuid } from './raw';

/**
 * Fetches one record by id for a detail page. Returns null (so the page can call notFound()) when
 * the id isn't a UUID, such as an old bookmark from before the backend, or the backend answers 404.
 */
export async function fetchDetail<T>(id: string, load: (id: string) => Promise<T | null>): Promise<T | null> {
  if (!isUuid(id)) return null;
  try {
    return await load(id);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}
