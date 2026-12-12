# TIVIO.ie: pre-implementation plan

This document covers the seven deliverables the spec asks for before building: architecture, schema, screens, journeys, payment flow, fee model and milestones. The design direction comes from the TIVIO.ie UI collage: near-black surfaces, a lime accent, large editorial type and full-bleed imagery.

---

## 1. System architecture

```mermaid
flowchart LR
  subgraph Browser["Browser / installed PWA"]
    UI["Next.js App Router UI<br/>(React Server + Client Components)"]
    SE["Stripe.js Payment Element<br/>+ Express Checkout (Apple/Google Pay)"]
    SW["Service worker<br/>(static cache, offline page, push)"]
  end
  subgraph Vercel["Vercel (Next.js server)"]
    RSC["Server Components<br/>(auth + role checks)"]
    SA["Server Actions / Route Handlers<br/>(zod validation, rate limits)"]
    CORE["Domain services<br/>booking · fees · payments · refunds · check-in · email"]
    WH["/api/webhooks/stripe<br/>(signature verified, idempotent)"]
    CRON["/api/cron/*<br/>(expire holds, email retry, reminders)"]
  end
  subgraph Supabase
    AUTH["Supabase Auth"]
    PG[("PostgreSQL<br/>RLS on every table")]
    ST["Storage (media bucket)"]
  end
  STRIPE["Stripe Connect<br/>(Accounts v2, destination charges)"]
  RESEND["Resend (email)"]

  UI --> RSC --> CORE
  UI --> SA --> CORE
  SE -- card data never touches our servers --> STRIPE
  CORE --> PG
  RSC --> AUTH
  CORE --> ST
  CORE --> STRIPE
  STRIPE -- webhooks --> WH --> CORE
  CRON --> CORE
  CORE --> RESEND
```

Key decisions:

| Area | Decision | Why |
|---|---|---|
| App | One Next.js 16 app (App Router, TypeScript, Tailwind v4) | One codebase for customer, organiser and admin; server-rendered for SEO and speed. |
| Data access | Server code uses a privileged Postgres connection (`postgres.js`) and enforces authorisation in code; RLS is enabled on every table as defence in depth | The booking engine needs real multi-statement transactions and row locks, which the Supabase Data API can't do. |
| Auth | Supabase Auth (email magic link + password, Google optional). Sessions verified server-side with `auth.getUser()` on every protected render | Never trusts client claims. |
| Roles | `admin_roles` (super_admin, finance_admin, support_admin) and `organiser_members` (owner, admin, staff, scanner) | Platform roles and per-organiser team roles are separate. |
| Payments | Stripe Connect, destination charges, Accounts v2 recipient accounts with Express dashboard | Platform runs checkout and is merchant of record; see section 5. |
| Money | Integer minor units everywhere; fee breakdown frozen per booking | No float errors; history never recalculated. |
| Email | Outbox table, then Resend | Every email is auditable and retryable; nothing pretends to be sent when unconfigured. |
| PWA | Manifest, service worker with static-asset cache and offline page, web push (VAPID) | Installable, app-like; no caching of tickets, payments or personal data in the SW. |

Local development and CI run on plain PostgreSQL 16 with a small Supabase auth shim (`scripts/local/supabase-shim.sql`), so every test runs against the real schema, constraints and triggers.

---

## 2. Database schema

Full DDL: `supabase/migrations/20261212000001_core_schema.sql` (tables, constraints, triggers) and `..._rls.sql` (policies).

```mermaid
erDiagram
  auth_users ||--|| profiles : has
  auth_users ||--o{ admin_roles : granted
  auth_users ||--o{ organiser_members : joins
  organisers ||--o{ organiser_members : team
  organisers ||--o| payment_accounts : "Stripe account"
  organisers ||--o{ subscriptions : plan
  subscription_plans ||--o{ subscriptions : ""
  organisers ||--o{ events : runs
  event_categories ||--o{ events : ""
  venues |o--o{ events : "optional venue"
  events ||--o{ event_images : gallery
  events ||--o{ ticket_types : sells
  ticket_types ||--|| ticket_inventory : counts
  events ||--o{ seat_sections : "optional"
  seat_sections ||--o{ seats : ""
  events ||--o{ tables : "optional"
  events ||--o{ bookings : ""
  bookings ||--|{ booking_items : lines
  bookings ||--o{ tickets : issues
  tickets ||--o{ ticket_transfers : ""
  tickets ||--o{ check_ins : scans
  bookings ||--o{ payments : ""
  bookings ||--o{ refunds : ""
  payments ||--o{ disputes : ""
  organisers ||--o{ payouts : ""
  fee_configurations ||--|{ fee_versions : "immutable versions"
  fee_versions ||--o{ bookings : "applied"
  bookings ||--|{ platform_commissions : ledger
  promo_codes ||--o{ promo_redemptions : ""
  events ||--o{ waitlists : ""
```

Integrity guarantees enforced by the database, not just the app:

- `ticket_inventory` has `CHECK (sold + held <= total)`; reservations use a guarded `UPDATE ... WHERE sold + held + q <= total`. Overselling is impossible even under concurrency (tested with 20 simultaneous buyers for 7 tickets).
- `fee_versions`, `platform_commissions` and `audit_logs` reject UPDATE/DELETE (trigger).
- A confirmed booking's money columns and fee snapshot are frozen (trigger); refunds are recorded separately.
- `bookings.idempotency_key` is unique: double-submits return the same booking.
- `payments` allows only one live payment per booking (partial unique index); `webhook_events.id` (Stripe event id) makes duplicate webhooks no-ops.
- `tickets` has `CHECK ((status = 'checked_in') = (checked_in_at is not null))`; check-in is a conditional update, so two scanners can't both admit the same ticket.
- Events: `ends_at > starts_at`; free ticket types must be priced 0; code-only tickets need a code; online events need a link before publishing.
- RLS: public can read only published events, approved organisers (non-sensitive columns), public ticket types and inventory counts. Online links, private addresses, QR secrets, payments, fees, payouts and audit logs are never exposed to anon or user JWTs.

The spec's `users` table is Supabase's `auth.users`; `profiles` holds app data. Extra tables beyond the spec: `countries`, `platform_settings`, `subscription_plans`, `saved_events`, `email_outbox`, `push_subscriptions`, `analytics_events`, `search_queries`, `consent_records`, `fraud_alerts`, `webhook_events`, `rate_limits`.

---

## 3. Screen inventory

**Customer** (mobile bottom nav: Discover, Search, Saved, Tickets, Profile; desktop top nav)

| Route | Screen |
|---|---|
| `/` | Discover: hero, city picker, category chips, carousels (featured, near you, today, this weekend, popular, trending, new, recommended, and per-category rows) |
| `/search` | Search with suggestions, history, trending; filters (date, category, price, free); list and map views |
| `/event/[slug]` | Event detail: cover, meta, about, organiser, gallery, tickets, accessibility, policies, map, share, save, related; sticky "Book tickets" |
| `/event/[slug]/tickets` | Ticket selection (bottom-sheet style on mobile), promo/access codes, waitlist when sold out |
| `/checkout` | One-page checkout: contact details, order summary with itemised fees, Payment Element + Apple/Google Pay, countdown for the hold |
| `/booking/confirmation` | Verified status (polls server), tickets for guests via signed link |
| `/my-tickets`, `/my-tickets/[id]` | Upcoming and past; ticket with QR, transfer, add to wallet, refund request |
| `/saved` | Saved events |
| `/profile`, `/settings` | Details, avatar, notifications, privacy and consent, data export, account deletion |
| `/login`, `/organiser/register` | Sign in / sign up; organiser onboarding |
| `/o/[slug]` | Public organiser profile |

**Organiser** (`/organiser/*`, sidebar on desktop, compact tabs on mobile): dashboard, events list, create wizard (7 steps), event detail (sales, ticket types, edit, publish, cancel), tickets, attendees (search, CSV, resend, refunds), scanner (`/organiser/scan`), finance (earnings, fees, payouts), settings (profile, team, payments onboarding, plan).

**Admin** (`/admin/*`): overview, events (review/remove/feature), organisers (approve/suspend), customers, bookings, transactions (payments, refunds, disputes, reconciliation), commissions (configs, versions, live calculator), finance (revenue by event/organiser/country, CSV), payment settings, promotions, plans, audit logs, settings (branding, countries, locale, customer/organiser rules), fraud alerts.

Every screen has loading (skeleton), empty and error states from the shared design system.

---

## 4. User journeys

```mermaid
journey
  title Customer: discover to door
  section Discover
    Browse Discover without an account: 5: Customer
    Search "rooftop" this weekend, filter free: 4: Customer
    Open event, save it: 5: Customer
  section Book
    Choose 2 x General Admission: 5: Customer
    Checkout as guest with Apple Pay: 5: Customer
    Server verifies payment, issues tickets: 5: System
    Confirmation email with ticket link: 4: System
  section Attend
    Open ticket, show QR: 5: Customer
    Scanner accepts once, rejects repeats: 5: Organiser
```

```mermaid
flowchart TD
  A[Organiser signs up] --> B[Register organiser: individual or business]
  B --> C{Admin approval}
  C -- approved --> D[Create event wizard]
  D --> D1[1 Basics] --> D2[2 Date & time] --> D3["3 Location: venue, address, private, online, meeting point (no venue required)"]
  D3 --> D4[4 Ticket types] --> D5[5 Capacity & waitlist] --> D6["6 Seating (optional, defaults to GA)"] --> D7[7 Preview]
  D7 --> E{Paid tickets?}
  E -- no --> P[Publish now or schedule]
  E -- yes --> S[Stripe onboarding: identity verification]
  S --> T{Transfers capability active?}
  T -- yes --> P
  T -- no --> S
  P --> M[Dashboard: sales, attendees, check-in, payouts]
```

```mermaid
flowchart LR
  A[Admin] --> B[Commission engine: global / country / organiser / event / promotional]
  B --> C[Live calculator to test pricing]
  C --> D[Publish new fee version]
  D --> E[New bookings use it; old bookings keep their snapshot]
  A --> F[Finance: GBV, revenue, processing, refunds, chargebacks, payouts, CSV]
  A --> G[Operations: approve organisers, remove events, refunds, fraud alerts, audit log]
```

---

## 5. Payment flow

**Model: Stripe Connect destination charges, platform as merchant of record.** Connected accounts are Accounts v2 with the `recipient` configuration (`stripe_balance.stripe_transfers`), Express dashboard, and `fees_collector` / `losses_collector` = `application`, as Stripe recommends for marketplaces that run checkout. The organiser's funds are transferred to their Stripe balance automatically on each charge; Stripe pays them out on its schedule. The platform keeps `application_fee_amount`. We never hold customer funds in a platform bank account and never build a wallet.

Liability that follows from this choice, to be confirmed with legal and tax advisers before going live: the platform is responsible for refunds and chargebacks to customers (it can reverse transfers to recover from organisers), and for consumer-facing terms. The alternative (direct charges, organiser as merchant of record) shifts that to organisers but needs full-dashboard Standard-style accounts and gives a weaker checkout. The provider boundary (`src/lib/payments/provider.ts`) keeps a Mollie implementation possible later.

```mermaid
sequenceDiagram
  participant C as Customer
  participant W as Web app (server)
  participant DB as Postgres
  participant S as Stripe
  C->>W: Select tickets, submit details (idempotency key)
  W->>DB: TX: lock event, guarded inventory hold, compute fees, insert booking (awaiting_payment, 15 min)
  W->>S: Create PaymentIntent (amount, application_fee_amount, transfer_data.destination) idempotency key booking-id
  S-->>W: client_secret
  W-->>C: Checkout with Payment Element / Apple Pay / Google Pay
  C->>S: Confirm payment (card data goes only to Stripe)
  S-->>W: webhook payment_intent.succeeded (signed)
  W->>W: Verify signature, record event id (dedupe)
  W->>S: Retrieve PaymentIntent + balance transaction (source of truth)
  W->>DB: TX: amount matches? held->sold, issue tickets + QR secrets, commission ledger, status confirmed
  W->>C: Confirmation email
  C->>W: Confirmation page polls server status (never trusts client redirect alone)
```

Failure handling: declined payments leave the hold until expiry so the customer can retry on the same PaymentIntent; expired holds are released by `expire_reservations()` (cron + before every reservation); a payment that succeeds after its hold expired re-takes inventory if available, otherwise it is refunded in full automatically; amount mismatches raise a high-severity fraud alert and issue nothing. Refunds go to Stripe first (`reverse_transfer`, `refund_application_fee` per the refund plan) and only then update tickets, inventory and the ledger. Disputes are recorded from webhooks, mark the payment disputed and alert admins. Payouts are recorded from connected-account webhooks.

Cost controls: one PaymentIntent per booking (idempotency), no currency conversion (events priced in the organiser's settlement currency), no paid Stripe add-ons required, Stripe's actual fee read from the balance transaction and stored per booking for reporting. Stripe Connect has its own costs when the platform collects fees (per active account per month and per payout); these must be included when comparing effective rates. Payment processing is never presented as free.

---

## 6. Fee calculation model

Implementation: `src/lib/fees/engine.ts` (pure, integer cents, unit tested), rule selection in `src/lib/fees/resolve.ts`.

Rule precedence for a booking: **event override → organiser override → active promotional rate → country → global.** Each configuration has immutable versions with: `percent_bps`, `fixed_cents` (per ticket), `min_cents`/`max_cents` (per ticket), `fee_bearer` (customer | organiser | platform), `exempt`, `apply_to_free_tickets`, `tax_rate_bps` (VAT on the platform fee) and estimated processing (`processing_percent_bps`, `processing_fixed_cents`).

Per line: `commission = round_half_up(line_net × percent) + fixed × qty`, clamped to `min × qty … max × qty`; free lines carry no fee unless configured; promo discounts are allocated across lines (largest remainder) before commission.

| | Customer pays | Organiser pays | Platform absorbs |
|---|---|---|---|
| Customer total | tickets + fee + VAT | tickets | tickets |
| Application fee kept by platform | fee + VAT | fee + VAT (capped at line revenue) | 0 |
| Organiser receives | tickets | tickets − fee − VAT | tickets |
| Platform net | fee − processing | fee − processing | −processing (absorbed commission reported) |

Worked example (spec): €25 ticket, 5% + €0.50 → fee €1.75. With 23% VAT on the fee: VAT €0.40, customer pays €26.15, organiser receives €25.00, platform keeps €2.15 of which €1.75 is commission; estimated Stripe cost 1.5% + €0.25 = €0.64, platform net ≈ €1.11.

Refunds are proportional to the value of the tickets refunded, matching how Stripe reverses destination-charge transfers and application fees, with the last refund taking the remainder so totals reconcile to the cent. Customer-paid fees are kept on customer-initiated refunds and returned when an event is cancelled; organiser-paid commission is always handed back on refunded revenue. Each refund writes a negative row to `platform_commissions`.

Every booking stores `fee_version_id` and the full `fee_snapshot` (rule, lines, totals). Changing commission settings creates a new version and never touches existing bookings.

---

## 7. Development milestones

| Phase | Scope | Exit criteria |
|---|---|---|
| 1 Foundation | Repo, schema + RLS, auth, design system, layouts, fee engine, booking engine | Migrations apply cleanly; fee + booking + concurrency tests pass |
| 2 Customer | Discover, search (FTS, filters, map), event detail, saved, profile | Browse without account on mobile and desktop |
| 3 Organiser | Registration, approval, 7-step wizard, ticket types, publish/schedule | Organiser creates a no-venue GA event and publishes it |
| 4 Ticketing & payments | Checkout, Stripe Connect onboarding + PaymentIntents, webhooks, QR tickets, email, refunds, scanner | Sandbox purchase end to end; duplicate webhooks harmless; QR scans once |
| 5 Admin & finance | Admin portal, commission engine UI + calculator, financial dashboard, reconciliation, payout monitoring | Admin changes commission; old bookings unchanged; reports reconcile |
| 6 Advanced | Seat maps, tables, waitlists, promos/referrals, analytics, PWA, push | Optional seating works; GA unaffected |
| 7 Production | Security review, performance, E2E tests, docs, deployment | Production checklist complete; legal/tax review done |

Credentials needed (none are faked; features report "not configured" until set): Supabase project URL, anon key, service-role key and pooled `DATABASE_URL`; Stripe test then live secret and publishable keys, webhook signing secrets for the platform and Connect endpoints, Accounts v2 enabled on the platform; Resend API key and verified sending domain; VAPID keys for push; `CRON_SECRET`; `APP_SECRET`. See `.env.example`.
