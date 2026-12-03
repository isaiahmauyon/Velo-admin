# Velo Admin

Internal console for Velo staff. It covers moderation, host verification, refunds, payouts and the audit log. It is a separate app from the attendee and host app (`../Velo`), so it can run on its own domain (`admin.velo.events`) with its own sign-in and its own deploys.

## Run it

```bash
yarn install
yarn dev                     # http://localhost:3100
```

Copy `.env.example` to `.env.local` if you need a different backend; by default the console talks to the shared Render deployment (`https://velo-backend-o3ib.onrender.com`). Render sleeps when idle, so the first request can take about a minute.

### Signing in

Staff sign in with their email and password, then the 6-digit code from their authenticator app (`POST /admin/v1/auth/sign-in`, then `POST /admin/v1/auth/mfa`). You need a staff account on the backend with an authenticator enrolled; the backend team creates these. App (attendee/host) accounts can't sign in here.

The staff token the backend returns is kept in an httpOnly, `SameSite=Strict` cookie (`Secure` in production) and never reaches browser JavaScript. Every page asks the backend who you are (`GET /admin/v1/auth/me`), so a disabled account or revoked token is locked out at once. Sign-out tells the backend, then drops the cookie.

## How it fits together

| Path | What it does |
|---|---|
| `src/proxy.ts` | Sends visitors without a session cookie (or with an expired token) to `/sign-in`, and adds `noindex` and anti-framing headers. |
| `src/server/auth.ts` | `currentAdmin()`, `requireAdmin()` and `requirePermission()`, backed by `GET /admin/v1/auth/me`. Every page and action checks the admin itself; the proxy is only a quick first gate. |
| `src/server/auth-actions.ts` | Two-step sign-in and sign-out server actions. |
| `src/server/api/` | Backend client: `adminFetch()` adds the staff token, unwraps the `{ success, message, data }` envelope and throws `ApiError`; a 401 ends the session. Also the overview and attention reads. |
| `src/server/queries.ts` | **Mock** reads, one per screen, for every page except the dashboard. |
| `src/server/actions.ts` | Server actions for every change. Each one checks the role, requires a reason and writes to the audit log. |
| `src/server/db.ts` + `seed.ts` | **Mock data** held in memory. It resets when the server restarts. |
| `src/lib/permissions.ts` | The role matrix, shared by the UI and the actions. |
| `docs/backend-integration.md` | Which backend endpoint replaces each mock read and action, and the gaps between the backend and this UI. |

## Before this goes live

- [x] Staff sign-in with password and authenticator code against the backend.
- [x] Dashboard and sidebar counts read the backend.
- [ ] Move the other screens off the mock, following `docs/backend-integration.md`.
- [ ] Deploy on its own subdomain. Restrict it by IP or company SSO if the host allows.
- [ ] Add a "Report" button in the Velo app so attendees can flag events (the backend's `POST /api/v1/reports` exists).
- [ ] `SESSION_SECRET` is no longer used; remove it from the deployment's environment variables.
