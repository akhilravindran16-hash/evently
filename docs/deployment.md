# Deployment

Target: Vercel (app and cron) + Supabase (Postgres, Auth, Storage) + Stripe + Resend.
Region: pick EU for both Vercel functions (`dub1` Dublin) and Supabase (eu-west-1 Ireland)
to keep latency low and data in the EU.

## 1. Supabase

1. Create a project in region **eu-west-1 (Ireland)**.
2. Migrations and `supabase/seed.sql` are applied automatically by
   `scripts/migrate.mjs` before each Vercel production build (tracked in
   `public.schema_migrations`). To run them by hand: `DATABASE_URL=... npm run db:migrate`.
3. Do **not** run `scripts/seed-demo.ts` against production unless you want demo data there.
4. Auth > URL configuration: Site URL `https://yourdomain.com`; redirect URL
   `https://yourdomain.com/auth/callback`.
5. Auth > Providers: Email (magic link and password). Optional Google OAuth.
6. Auth > SMTP: use Resend's SMTP so auth emails come from your domain.
7. Storage: the `media` bucket is created by migration `..._storage.sql`.
8. Copy the project URL, anon key, service role key and the **session pooler**
   connection string (port 5432, `?sslmode=require`) into Vercel. A transaction
   pooler URL (6543) also works: the app switches it to session mode, because
   parallel queries stall in transaction mode. Check `/api/health?n=10` after deploying.

## 2. Stripe

1. Complete the platform profile and enable **Connect** (Ireland platform; UK connected accounts supported).
2. Copy the secret and publishable keys.
3. Create three webhook destinations (Developers > Webhooks), see `docs/payments.md` for event lists:
   - Your account, snapshot payloads → `https://yourdomain.com/api/webhooks/stripe` → `STRIPE_WEBHOOK_SECRET`
   - Connected accounts, snapshot payloads → same URL → `STRIPE_CONNECT_WEBHOOK_SECRET`
   - Thin events `v2.core.account*` → `https://yourdomain.com/api/webhooks/stripe-accounts` → `STRIPE_ACCOUNTS_WEBHOOK_SECRET`
4. Create recurring Prices for Pro and Business and enter them in Admin > Commissions > Plans.
5. Configure the Billing customer portal (allow cancel and switch plan).
6. Turn on Radar rules you want (3D Secure is automatic under SCA).

## 3. Resend

Verify your sending domain (SPF, DKIM, DMARC). Set `RESEND_API_KEY` and
`EMAIL_FROM`. Emails queue in `email_outbox` and are sent by the cron job.

## 4. Vercel

1. Import the GitHub repository. Framework: Next.js. Node 22.
2. Add every variable from `.env.example` for Production (and Preview with test keys).
   Leave `ALLOW_DEV_AUTH` unset in production.
3. Set the function region to `dub1`.
4. Cron jobs are defined in `vercel.json`. They are set to **once a day** so the
   project deploys on the Hobby plan, which only allows daily crons. That works
   for a launch because holds are also released inline at every booking attempt
   and emails are sent immediately (the outbox job only retries failures).
   Scheduled publishing and 24-hour reminders, however, need more frequent runs. On
   **Pro**, change the schedules to: `*/5 * * * *` for `expire-holds`,
   `publish-scheduled` and `email-outbox`; `0 * * * *` for `reminders`. Or call
   `/api/cron/<job>` from an external scheduler with
   `Authorization: Bearer $CRON_SECRET`. Vercel sends that header automatically.
5. Add your domain and set `NEXT_PUBLIC_APP_URL` to it.

## 5. After the first deploy

1. Sign up with your own email, then grant super admin (see `docs/admin-setup.md`).
2. Check Admin > Settings > Integrations: all should read "Connected".
3. Run a test-mode purchase end to end on a Preview deployment with test keys.
4. Work through `docs/production-checklist.md`.
