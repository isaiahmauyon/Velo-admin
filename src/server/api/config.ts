import 'server-only';

/** Base URL of the Velo backend. The default is the shared Render deployment. */
export const API_URL = (process.env.VELO_API_URL?.trim() || 'https://velo-backend-o3ib.onrender.com').replace(/\/+$/, '');

/** Render's free tier sleeps and can take about a minute to wake, so wait longer than that. */
export const API_TIMEOUT_MS = 75_000;
