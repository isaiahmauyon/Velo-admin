# Backend integration

How the console moves off the mock db (`src/server/db.ts`, `queries.ts`, `actions.ts`) and onto the
backend's Admin API (`/admin/v1/**`). Sources: the backend's `FRONTEND_API_GUIDE.md` §1, §4 and
Flow D, and its `openapi.json`.

## Conventions (already in `src/server/api/`)

- `adminFetch<T>(path, { method, body, query, idempotencyKey })` sends the staff token, unwraps
  `{ success, message, data }`, returns `undefined` for 204/empty bodies and throws `ApiError`
  (`status`, `code`, `message`, `fields`). A 401 clears the session and redirects to `/sign-in?expired=1`.
- Show `errorMessage(e)` to staff. It's the backend's own `message` (plus the first field error for
  `VALIDATION_FAILED`).
- Lists return `AdminPage<T>` = `{ items, total, page, pages }`, with 1-based `page` and `pageSize`
  (default 25, max 100). This matches the console's `Page<T>`, so `Pagination` works unchanged.
- Money comes back in **kobo** (`amountKobo`, `maxDiscountKobo`, ...). The UI works in naira. Convert
  with `fromApiMoney` (`src/server/api/money.ts`). Requests that send money (`POST /promos`
  `value`/`maxDiscount`) need confirming: naira or kobo?
- Enums come back in UPPER case on entity-shaped responses (`Payout.status`, `ModerationReport.status`,
  `PromoCode.kind`, ...) and lowercase elsewhere. Normalise with `.toLowerCase()` when mapping.
- `@Idempotent` endpoints (cancel event, refund order, release payout) take `Idempotency-Key`. Make
  the key when the dialog opens (hidden field), not per submit, so a retry after a timeout replays
  instead of acting twice.
- Mutations need `reason` of 5+ characters. `ActionDialog` already enforces this. The backend writes
  the audit entry, so drop the mock `log(...)` calls as each action moves over.
- After a mutation, `revalidatePath('/', 'layout')` refreshes the page and the sidebar badges.

## Status by page

| Page | Mock read / action today | Backend endpoint(s) | Status |
|---|---|---|---|
| Sign-in / sign-out | (removed) | `POST /auth/sign-in`, `POST /auth/mfa`, `GET /auth/me`, `POST /auth/sign-out` | **Done** |
| Sidebar badges | `attentionCounts()` | `GET /attention` | **Done** |
| Dashboard `/` | `getOverview()` | `GET /overview?range&from&to&city&category`; filter options from public `GET /api/v1/events/cities`, `/api/v1/events/categories` | **Done**, some sections hidden (see below) |
| Events `/events` | `listEvents` | `GET /events?q&status&page&pageSize` | To do |
| Event `/events/[id]` | `getEvent`, `cancelPreview`; `suspendEvent`, `restoreEvent`, `toggleFeatured`, `reviewEvent`, `cancelEvent` | `GET /events/{id}`, `GET /events/{id}/cancel-preview`, `POST /events/{id}/suspend` · `/restore` · `/feature` · `/review` · `/cancel` (idempotent) | To do |
| Users `/users` | `listUsers` | `GET /users?q&status&role&page&pageSize` | To do |
| User `/users/[id]` | `getUser`; `suspendUser`, `reactivateUser`, `addNote` | `GET /users/{id}`, `POST /users/{id}/suspend` · `/reactivate`, `GET/POST /notes` | To do |
| Hosts `/hosts` | `listHosts` | `GET /hosts?q&kyc&page&pageSize` | To do |
| Host `/hosts/[id]` | `getHost`; `reviewHost`, `confirmBankChange`, `addNote` | `GET /hosts/{id}`, `GET /hosts/{id}/kyc-document`, `POST /hosts/{id}/kyc`, `POST /hosts/{id}/bank/confirm`, `GET/POST /notes` | To do |
| Reports `/reports` | `listReports`; `closeReport` | `GET /reports?status&page&pageSize`, `POST /reports/{id}/close` | To do |
| Posts `/content` | `listContent`, `attentionCounts().content`; `moderateContent` | `GET /content?view&kind&q&page&pageSize`, `POST /content/{id}/moderate`; flagged count from `GET /attention` | To do |
| Orders `/orders` | `listOrders`, `findOrderByTicket` | `GET /orders?q&status&page&pageSize`, `GET /tickets/{code}` | To do |
| Order `/orders/[id]` | `getOrder`; `refundOrder`, `declineRefund`, `resendTickets`, `renameTicket`, `transferTicket`, `changeOrderEmail`, `addNote` | `GET /orders/{id}`, `POST /orders/{id}/refund` (idempotent) · `/refund/decline` · `/resend`, `PATCH /orders/{id}/tickets/{code}`, `POST /orders/{id}/tickets/{code}/transfer`, `PATCH /orders/{id}/email`, `GET/POST /notes` | To do |
| Payouts `/payouts` | `listPayouts`, `payoutTotals`; `holdPayout`, `releasePayout` | `GET /payouts?status&page&pageSize`, `GET /payouts/totals`, `POST /payouts/{id}/hold` · `/release` (idempotent) | To do |
| Payment checks `/payments` | `getPayments`; `settleAttempt`, `replayWebhook`, `retryRefund`, `answerDispute` | `GET /payments/problems`, `GET /payments/webhooks`, `POST /payments/webhooks/{id}/replay`, `POST /payments/attempts/{id}/verify`, `POST /orders/{id}/refund/manual`, `GET /disputes`, `POST /disputes/{id}/respond` | To do |
| Promo codes `/promos` | `listPromos`; `createPromo`, `setPromoStatus` | `GET /promos`, `POST /promos`, `PATCH /promos/{id}/status` | To do |
| Privacy `/privacy` + `api/privacy/[id]/export` | `listPrivacy`, `exportUserData`; `completePrivacyRequest` | `GET /privacy-requests`, `GET /privacy-requests/{id}/export`, `POST /privacy-requests/{id}/complete` | To do |
| Email log `/emails` | `listEmails`; `unblockEmail` | `GET /emails?q&status&kind&page&pageSize`, `GET /emails/suppressed`, `DELETE /emails/suppressed/{email}` (body `{reason}`) | To do |
| Staff `/staff` | `listAdmins`; `inviteAdmin`, `changeAdminRole`, `setAdminStatus` | `GET /admins`, `POST /admins`, `PATCH /admins/{id}/role` · `/status` | To do |
| Audit log `/audit` | `listAudit` | `GET /audit?q&adminId&targetType&targetId&from&to&page&pageSize` | To do |
| Settings `/settings` | `getSettings`; `updateSettings` | `GET /settings`, `PATCH /settings` | To do |

All paths above are under `/admin/v1` unless they start with `/api/v1`.

## Gaps and mismatches to raise with the backend

### Auth and staff accounts
- **No way to enrol an authenticator.** `POST /admins` creates an invite (`inviteExpiresAt`), but there
  is no endpoint to accept an invite, set a password, or get and confirm a TOTP secret
  (`otpauth://` URI or QR code). There's also nothing to reset a lost authenticator. Until these exist,
  staff accounts and TOTP secrets have to be seeded on the backend by hand.
- `SignInResult` is only `{ mfaRequired, challengeId }`. If `mfaRequired` is `false` there's no token,
  so the console can't sign that account in. It shows an error asking for an authenticator to be
  enrolled. Should every staff account need MFA, or should sign-in return a token when it's off?
- The MFA challenge lifetime isn't documented. The console keeps it for 10 minutes.
- Staff token lifetime isn't documented, and there's no refresh for staff. The console caps the
  session at 8 hours or the JWT `exp`, whichever comes first.
- Wrong credentials return `code: "UNAUTHORIZED"`. The guide's table says `INVALID_CREDENTIALS`.
- openapi documents `POST /admins` with `InviteRequest { emails[], message }`, which is the app's
  co-host invite schema. The guide says `{ name, email, role }`. This looks like a springdoc name clash.
  Which one is right? The same clash may affect `StatusRequest` (openapi shows only the promo
  `ACTIVE|PAUSED|ENDED` enum, but `PATCH /admins/{id}/status` uses `active|invited|disabled`).
- `AdminProfile` has no `createdAt` or `invitedBy`. The staff list shows "since ..." / "invited by ...".
- Permissions: the backend's `SUPPORT` role has no `EMAILS_MANAGE`, but the console lets Support
  unblock email addresses (`emails.manage`). The other roles match `src/lib/permissions.ts`. Decide
  which side changes.

### Dashboard (`GET /overview`)
These fields aren't returned, so the dashboard hides the matching UI until they are:
- `change: { gmv, commission, tickets, avgOrder }`: fraction vs the previous period of the same
  length (`null` when the previous period had nothing). Drives the ↑/↓ badges on the four stat cards.
- `series: [{ start, end, revenue, tickets }]`, bucketed by `period.unit` (`day` up to ~1 month,
  `week` up to ~4 months, `month` beyond). Drives the sales chart and the Naira/Tickets toggle.
- `byCity: [{ label, value }]` and `byCategory: [{ label, value }]`: sales by city/category in the
  period. Drives the two breakdown cards (clicking a row filters the dashboard).
- `topEvents: [{ event: { id, title, hostName, city }, revenue, tickets }]`: top 5 events by sales.
- (Was `previousGmv` in the mock. Not needed if `change` arrives.)
- `attention` gives a single `payouts` count. The mock split it into `failedPayouts` (urgent) and
  `heldPayouts`. The dashboard now shows one "Payouts failed or on hold" row.
- **Units:** `gmv`, `commission`, `avgOrder`, `pendingPayouts` don't say naira or kobo. The console
  assumes kobo like the rest of the API (`fromApiMoney`). Please confirm.
- The `category` filter is assumed to take the `value` from `GET /api/v1/events/categories`
  (e.g. `food-&-drink`), not the label.
- The response is `Map<String,Object>` in openapi, so its shape isn't typed. A schema would help.

### Response shapes not in openapi
`EventSummary`, `UserSummary`, `OrderSummary`, `OrganizerProfile`, `RefundRequest`,
`BankAccountHistory` and `TicketScan` are named in the guide, but openapi types those responses as
`Map<String,Object>`. Sample payloads or schemas are needed for events, users, hosts, orders,
content, event/user/host/order detail, payments/problems, cancel-preview and privacy export.

### Fields the UI uses that the backend doesn't list
- **Events list/detail:** `EventSummary` is `{ id, title, slug, status, featured, city, category, startsAt, hostName }`.
  The UI also shows `venue`, `capacity`, `sold`, `gross`, `hostId` (for the host link), `suspendedReason`,
  `reviewNote`, `cancelledReason` and `createdAt`. Event detail gives `orders` as a **count**, but the UI lists
  the orders. `cancel-preview` has no `freeOrders`.
- **Users:** user detail is `{ user, host, reports }`. The UI also shows the user's orders, staff notes
  (fine, via `/notes`), their recent emails (the email log can only be searched with `q`, it has no
  `userId` filter) and whether their address is suppressed. The UI uses `phone`, `city`, `lastSeenAt`,
  `ticketsBought`, `spent` and `suspendedReason`, which aren't confirmed in `UserSummary`.
- **Hosts list:** `{ id, name, email, kyc, events, balanceOwed }`. The UI also shows `ownerName`, `gross`,
  `paidOut` and `kycSubmittedAt` (it sorts pending hosts oldest first). Host detail gives `events` as a
  **count**, but the UI lists them. `bank` (bank name, last 4, account name) and the KYC note aren't listed.
- **Orders:** `OrderSummary` is undocumented. The UI uses `reference`, buyer name/email, `quantity`,
  `subtotal`, `fee`, `total`, `commission`, `payout`, `channel`, `refundStatus`, `refundFailureReason`,
  `refundReason`, `lastEmailedAt` and per-ticket `tierName` and `replacedCode`. The order page also shows
  related webhooks and emails, which aren't in `GET /orders/{id}`. Scans are top-level `scans`, not per ticket.
- **Payouts:** the `Payout` entity nests whole `host` (`User`) and `event` (`Event`) objects, and it's
  `amountKobo`. The UI needs `hostName`, `eventTitle` and `bankLabel`. The list has no `q` search, but the UI
  has a search box. Totals: does `/payouts/totals` return kobo?
- **Reports:** `ModerationReport` has `reporter` (a `User` entity) and no `targetLabel` (the name of the
  reported event/user/host). `resolvedBy` is missing. Status is `OPEN|RESOLVED|DISMISSED`.
- **Payment checks:** `problems` gives `failedWebhooks` and `stuck` as **counts**, and there's no
  endpoint that lists stuck checkouts (`PaymentAttempt`: reference, event, buyer, amount). The UI lists
  them with a verify button. `PaymentEvent` has no processed/failed `status` (use `lastError`?) and
  calls the event `eventType`. The mock's "Retry refund with Paystack" has no endpoint; only
  `refund/manual` exists. `Dispute` nests `order` and has no `eventTitle`, `buyerName` or `note`.
- **Privacy:** `PrivacyRequest` uses `kind` (`EXPORT|DELETE`) and status `OPEN` (the UI uses
  `type` and `pending`). It nests `user`. The export payload (`{ user, tickets: number, hostProfile }`)
  is much smaller than the mock's (orders and reports filed). What does `decision` take apart from `reject`?
- **Email log:** `EmailLog` uses `recipient`, `createdAt` and `orderReference`. The UI uses `to`,
  `sentAt` and order/user/event links. There's no `problems` count. `SuppressedEmail` uses `createdAt`
  and a free-text `reason`.
- **Notes:** `StaffNote.createdAt` (the UI uses `at`). Target types go in UPPER case in the query, lower case in the body.
- **Promos:** `PromoCode` has no `eventTitle`, `note` or `createdBy`. The create form needs a list of
  upcoming paid events to choose from (could use `GET /events?status=published`). `value` is
  `int64`, and `maxDiscount` sent vs `maxDiscountKobo` returned: confirm units.
- **Content:** `{ id, kind, text, hidden, flagCount, createdAt }`. The UI also shows the event, host,
  author, star rating, flag reasons and who cleared the flags.
- **Settings:** matches, apart from the extra `id` and `updatedAt`.
- **Audit:** `AdminAuditLog` matches, plus `ip` and `userAgent`. `targetType` is free text.
