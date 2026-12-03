/** An error from the Velo backend, or from failing to reach it. `message` is safe to show staff. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** The backend could not be reached or did not answer in time (status 0 or 504 from us). */
  get unreachable() {
    return this.code === 'UNREACHABLE' || this.code === 'TIMEOUT';
  }
}

/** A readable message for any thrown value, preferring the backend's own message and first field error. */
export function errorMessage(e: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (e instanceof ApiError) {
    const field = e.fields && Object.values(e.fields)[0];
    return e.code === 'VALIDATION_FAILED' && field ? `${e.message}: ${field}` : e.message;
  }
  return fallback;
}
