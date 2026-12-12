# TIVIO.ie

A mobile-first event discovery and ticketing marketplace for Ireland and the UK.
Customers find and book events and keep QR tickets on their phone; organisers
run events, sell tickets and get paid out through Stripe Connect; TIVIO.ie's
admins control commission, plans, moderation and reconciliation.

Built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4,
Supabase (Postgres, Auth, Storage), Stripe (Connect, Payments, Billing),
Resend email and web push, deployed on Vercel as an installable PWA.

## What's inside

| Area | Routes |
|---|---|
| Customer | `/` Discover, `/search`, `/event/[slug]`, `/checkout/[eventId]`, `/booking/confirmation`, `/my-tickets`, `/my-tickets/[id]`, `/transfer/[token]`, `/saved`, `/notifications`, `/profile`, `/profile/settings`, `/welcome`, `/o/[slug]`, `/pricing`, `/legal/*` |
| Organiser | `/organiser/register`, `/organiser` dashboard, `/organiser/events` (+ 7-step wizard), `/attendees`, `/scan`, `/finance`, `/analytics`, `/team`, `/settings`, `/notifications` |
| Admin | `/admin` overview, `/events`, `/organisers`, `/customers`, `/transactions`, `/commissions` (rules, live calculator, plans, ledger), `/payouts`, `/reports`, `/settings` (platform, countries, integrations, admins, audit log) |
| API | `/api/webhooks/stripe`, `/api/webhooks/stripe-accounts`, `/api/cron/[job]`, `/api/push`, `/api/me/export`, ticket QR and calendar files, organiser and admin CSV exports |

Key design points:

- **Money is integer cents.** One pure fee engine (`src/lib/fees/engine.ts`) is used by checkout, the admin calculator and refunds. Each booking stores a frozen `fee_snapshot`, so later fee changes never alter past bookings.
- **Fees are versioned.** Rules resolve event > organiser > promotion > country > global. Editing a rule appends a new immutable version with a reason, and every change is audited.
- **Tickets are issued only after the server verifies payment with Stripe** (webhook or server-side retrieve), never from the browser's word. Inventory is reserved in a transaction with row locks and released by a scheduled job.
- **Funds flow through Stripe Connect destination charges** straight to the organiser's connected account; TIVIO.ie keeps an application fee. TIVIO.ie never holds ticket money in its own bank account and has no stored-value wallet.
- **Integrations that aren't configured say so.** Missing Stripe, email or push keys show "not configured" in the app and in Admin > Settings. There are no mock successes.

## Run it locally

Requirements: Node 22+, PostgreSQL 16 (or the Supabase CLI).

```bash
npm install
cp .env.example .env.local          # fill APP_SECRET at minimum
npm run db:reset                    # local Postgres on :54322: shim + migrations + seed
npm run db:seed-demo                # demo organisers, events, bookings
npm run dev
```

Without Supabase keys and with `ALLOW_DEV_AUTH=true`, `/login` signs in with
just an email (development only). Demo users: `admin@`, `alex@`, `maya@`,
`cian@`, `priya@`, `sam@tivio.test`.

Without Stripe keys you can browse, book free tickets and use every portal,
but paid checkout and organiser payouts report that payments are not configured.

## Tests

```bash
npm run typecheck
npm test            # unit (fee engine) + integration (booking, payments, tickets) against a local database
```

Integration tests create and drop their own database on the local server.

## Documentation

- [docs/payments.md](docs/payments.md): money flow, Stripe setup, webhooks, refunds, disputes, billing
- [docs/admin-setup.md](docs/admin-setup.md): first admin, fee rules, plans, countries, moderation
- [docs/deployment.md](docs/deployment.md): Supabase, Stripe, Resend, Vercel step by step
- [docs/production-checklist.md](docs/production-checklist.md): what must be true before live sales
- [docs/PLAN.md](docs/PLAN.md): original architecture plan
- [.env.example](.env.example): every environment variable

## Credentials you need to supply

| Service | Values |
|---|---|
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` (pooler) |
| Stripe | `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CONNECT_WEBHOOK_SECRET`, `STRIPE_ACCOUNTS_WEBHOOK_SECRET`, plus a Price id per paid plan |
| Resend | `RESEND_API_KEY`, `EMAIL_FROM` on a verified domain |
| App | `APP_SECRET`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL` |
| Optional | VAPID keys for push, `NEXT_PUBLIC_MAP_TILE_URL`, Apple and Google wallet pass credentials (not yet built) |
