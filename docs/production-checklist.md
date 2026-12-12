# Production readiness checklist

Status key: [x] built and verified in this repository; [ ] needs action from you or isn't built yet.

## Legal, tax and compliance (must be done before live payments)

- [ ] Legal review of Terms, Privacy, Refund and Organiser terms. The pages at `/legal/*` are drafts and say so.
- [ ] Fill in the operator's registered name, company number and address in `src/content/legal.ts`.
- [ ] Tax advice on VAT for the platform fee (Ireland 23%, UK 20% are seeded), agent vs principal treatment of ticket sales, and OSS/UK VAT registration.
- [ ] Stripe Connect platform agreement accepted; confirm the destination-charge model and TIVIO.ie as merchant of record for fees fits your licensing.
- [ ] Register with the Data Protection Commission as needed; appoint a DPO contact if required; keep a record of processing.
- [ ] Data processing agreements with Supabase, Vercel, Stripe and Resend.
- [ ] Cookie banner is not needed for strictly necessary cookies only. Add one before adding any analytics or marketing cookies.
- [ ] Consumer law: ticket price including fees shown before payment [x]; cancellation refunds [x]; review resale and age-restriction wording.

## Payments

- [x] Card data handled only by Stripe Elements; no card data stored.
- [x] Tickets issued only after server-side payment verification (webhook or server retrieve).
- [x] Webhooks verified, live-mode checked and de-duplicated.
- [x] Idempotency keys on PaymentIntents and refunds.
- [x] Paid events can't be published until the organiser's connected account can receive transfers.
- [x] Production refuses Stripe test keys unless explicitly allowed.
- [ ] Live keys and three webhook destinations configured (see `deployment.md`).
- [ ] Run a real low-value live purchase and refund, and reconcile it in Admin > Reports.
- [ ] Decide dispute handling policy and who responds in the Stripe Dashboard.
- [ ] Large event cancellation: refunds run in one request loop. Above a few hundred bookings, move this to a queued job to stay inside function time limits.

## Security

- [x] Authorisation checked in code on every action and route; RLS enabled on all tables as defence in depth.
- [x] Signed QR payloads with per-ticket secrets, rotated on transfer.
- [x] Image upload type sniffing and size limit; CSV exports guard against formula injection.
- [x] Rate limits on sign-in, booking attempts, transfers and waitlist; security headers (HSTS, nosniff, frame deny).
- [x] Sensitive responses (`/api/me/export`, QR, calendar) are `private, no-store`; the service worker caches only ticket pages for offline entry and clears them on sign-out.
- [ ] Add a Content-Security-Policy once third-party origins are final (Stripe, Supabase, map tiles).
- [ ] Rotate `APP_SECRET` and the service role key if they were ever shared; keep them only in Vercel.
- [ ] Enable Supabase point-in-time recovery and test a restore.
- [ ] Turn on MFA for every Stripe, Supabase, Vercel and GitHub account with access.

## Operations

- [ ] Vercel Pro (or an external scheduler), then switch `vercel.json` crons to 5-minute and hourly schedules (see deployment.md).
- [ ] Error monitoring (e.g. Sentry) and log drains; alert on webhook failures and email failures shown in Admin > Reports.
- [ ] Uptime checks on `/` and `/api/cron/*` results.
- [ ] Support inbox and `supportEmail` platform setting.
- [ ] Create the first super admin and remove any test admins.
- [ ] Load test checkout for your largest expected on-sale.

## Product items not built yet

- [ ] Apple Wallet and Google Wallet passes: need an Apple Developer pass type id and certificate, and a Google Wallet issuer account. The ticket screen says passes aren't available yet and offers a QR download instead.
- [ ] Real event photography: demo events use generated artwork.
- [ ] SMS notifications (no provider chosen).
- [ ] Reserved seating maps (schema supports seats and tables; no seat picker UI).

## Verified in this repository

- [x] Typecheck, lint and production build clean (`npm run typecheck`, `npm run lint`, `npm run build`).
- [x] Unit and integration tests pass (`npm test`).
- [x] Customer, organiser and admin screens rendered and reviewed against the design collage on mobile and desktop.
