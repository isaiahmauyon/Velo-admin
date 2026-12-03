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

Every screen reads and writes the Velo backend's Admin API (`/admin/v1/**`). There is no local data: if the backend is down, pages show an error and nothing changes.

| Path | What it does |
|---|---|
| `src/proxy.ts` | Sends visitors without a session cookie (or with an expired token) to `/sign-in`, and adds `noindex` and anti-framing headers. |
| `src/server/auth.ts` | `currentAdmin()`, `requireAdmin()` and `requirePermission()`, backed by `GET /admin/v1/auth/me`. Every page and action checks the admin itself; the proxy is only a quick first gate. |
| `src/server/auth-actions.ts` | Two-step sign-in and sign-out server actions. |
| `src/server/api/client.ts` | `adminFetch()`: adds the staff token, unwraps the `{ success, message, data }` envelope and throws `ApiError`. A 401 ends the session. |
| `src/server/api/*.ts` | One read module per area (events, users, hosts, orders, payouts, payments, reports and posts, privacy, emails, promos, settings/staff/audit, overview). |
| `src/server/api/mappers.ts` | Turns backend payloads into what the pages render. Many admin responses are untyped in openapi, so every field is read defensively; when a real payload differs, fix the key lists here. |
| `src/server/api/money.ts` | The backend sends kobo; the console shows naira. |
| `src/server/api-actions.ts` | Every change (server actions). Each checks the role first; the backend checks it again, validates the reason and writes the audit log. |
| `src/app/api/` | Two download/redirect routes: a privacy data export (JSON file) and a host's KYC document (signed link). |
| `src/lib/permissions.ts` | The role matrix, mirroring the backend's (guide §4.1). It only decides which buttons are enabled. |

### Which endpoint each screen uses

| Screen | Reads | Changes |
|---|---|---|
| Dashboard, sidebar badges | `GET /overview`, `GET /attention` | |
| Events | `GET /events`, `/events/{id}`, `/events/{id}/cancel-preview` | suspend, restore, feature, review, cancel |
| Users, Hosts | `GET /users`, `/users/{id}`, `/hosts`, `/hosts/{id}`, `/hosts/{id}/kyc-document` | suspend, reactivate, KYC decision, confirm bank change |
| Orders | `GET /orders`, `/orders/{id}`, `/tickets/{code}` | refund, decline, resend, rename, transfer, change email |
| Payouts, Payment checks | `GET /payouts`, `/payouts/totals`, `/payments/problems`, `/payments/webhooks`, `/disputes` | hold, release, replay, verify, manual refund, dispute response |
| Reports | `GET /reports` | `POST /reports/{id}/close` |
| Posts | `GET /content` | `POST /content/{id}/moderate` |
| Privacy requests | `GET /privacy-requests`, `/privacy-requests/{id}/export` | `POST /privacy-requests/{id}/complete` |
| Email log | `GET /emails`, `/emails/suppressed` | `DELETE /emails/suppressed/{email}` |
| Promo codes | `GET /promos`, `GET /events?status=published` (event picker) | `POST /promos`, `PATCH /promos/{id}/status` |
| Settings | `GET /settings` | `PATCH /settings` |
| Staff | `GET /admins` | `POST /admins`, `PATCH /admins/{id}/role`, `PATCH /admins/{id}/status` |
| Audit log | `GET /audit`, `GET /admins` (filter) | |
| Staff notes | `GET /notes` | `POST /notes` |

All paths are under `/admin/v1`.

## Before this goes live

- [x] Staff sign-in with password and authenticator code against the backend.
- [x] Every screen reads and writes the backend.
- [ ] Check each screen against real payloads with a staff account, and fix field names in `src/server/api/mappers.ts` where they differ.
- [ ] Deploy on its own subdomain. Restrict it by IP or company SSO if the host allows.
- [ ] Add a "Report" button in the Velo app so attendees can flag events (the backend's `POST /api/v1/reports` exists).
- [ ] `SESSION_SECRET` is no longer used; remove it from the deployment's environment variables.
