# Admin setup

## 1. Create the first super admin

Admins are granted from Admin > Settings by an existing super admin, so the
first one is created once in SQL (Supabase > SQL editor) after that person has
signed up:

```sql
insert into admin_roles (user_id, role)
select id, 'super_admin' from auth.users where email = 'you@yourdomain.com';
```

Roles: `super_admin` (everything, including admins and fee rules),
`finance_admin` (transactions, refunds, commissions, payouts, reports),
`support_admin` (organisers, events, customers, moderation).

## 2. Fee rules (Admin > Commissions)

The seed creates two rules:

- **Global**: 5% + €0.50 per paid ticket, paid by the customer, 23% VAT on the fee.
- **United Kingdom**: 5% + £0.40, 20% VAT.

Precedence: event override > organiser override > active promotion > country > global.
Each rule has versions. "Edit" appends a new version (a reason is required);
bookings keep the version they were made under. Use the **calculator** tab to
preview any rule before saving. The global rule can be replaced but not turned
off, so checkout always has a rule.

Confirm the percentages, VAT treatment and fee bearer with your accountant
before going live.

## 3. Plans (Admin > Commissions > Plans)

Free, Pro (€29) and Business (€99) are seeded. For each paid plan, create a
recurring Price in Stripe and paste its id (`price_...`) into the plan. Until
that is set, organisers see that the plan can't be purchased yet.

## 4. Countries and platform settings (Admin > Settings)

- Ireland (EUR) and the United Kingdom (GBP) are enabled.
- Platform JSON settings: branding, locale, payments, organiser approval, customer limits.
- The Integrations panel shows which of Stripe, Supabase, email, push and cron are configured.

## 5. Daily operations

- **Organisers**: approve pending organisers (with a reason when rejecting or suspending).
- **Events**: unpublish or feature events; moderation actions are audited.
- **Transactions**: search bookings, view the fee snapshot, refund.
- **Payouts**: connected account status and payouts reported by Stripe.
- **Reports**: reconciliation of bookings vs payments vs refunds, fraud alerts,
  disputes, webhook and email delivery health, CSV exports.
- **Audit log**: every admin and money-affecting action, with before and after values.
