# Velo Admin

Internal console for Velo staff. It covers moderation, host verification, refunds, payouts and the audit log. It is a separate app from the attendee and host app (`../Velo`), so it can run on its own domain (`admin.velo.events`) with its own sign-in and its own deploys.

## Run it

```bash
yarn install
cp .env.example .env.local   # then fill in SESSION_SECRET and ADMIN_DEV_PASSWORD
yarn dev                     # http://localhost:3100
```

Sign in with a staff email from `src/server/seed.ts` and the `ADMIN_DEV_PASSWORD` from `.env.local`. Each seeded account has a different role, so you can see what each role can and can't do:

| Email | Role |
|---|---|
| paul@velo.events | Owner |
| kemi@velo.events | Finance |
| chidi@velo.events | Trust & safety |
| zainab@velo.events | Support |

## How it fits together

| Path | What it does |
|---|---|
| `src/proxy.ts` | Sends visitors without a valid session cookie to `/sign-in`, and adds `noindex` and anti-framing headers. |
| `src/server/auth.ts` | `requireAdmin()` and `requirePermission()`. Every page and action checks the admin itself; the proxy is only a quick first gate. |
| `src/server/queries.ts` | Reads, one per screen. |
| `src/server/actions.ts` | Server actions for every change. Each one checks the role, requires a reason and writes to the audit log. |
| `src/server/db.ts` + `seed.ts` | **Mock data** held in memory. It resets when the server restarts. |
| `src/lib/permissions.ts` | The role matrix, shared by the UI and the actions. |
| `docs/admin-endpoints.md` | The API the backend needs to build so the mock can be replaced. |

## Before this goes live

- [ ] Build the `/admin/v1` endpoints from `docs/admin-endpoints.md`, then replace `db()` reads in `queries.ts` and writes in `actions.ts` with calls to them.
- [ ] Replace the dev password sign-in with backend auth and TOTP. Dev sign-in already refuses to run when `NODE_ENV=production`.
- [ ] Deploy on its own subdomain. Restrict it by IP or company SSO if the host allows.
- [ ] Add the public `POST /v1/reports` endpoint, and a "Report" button in the Velo app, so attendees can flag events.
