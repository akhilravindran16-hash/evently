# Payments

## Money flow

```
Customer card ──► Stripe PaymentIntent on the TIVIO.ie platform account
                    │  transfer_data.destination = organiser's connected account
                    │  application_fee_amount     = TIVIO.ie's fee (commission + VAT on it)
                    ▼
        Organiser's Stripe balance ──► payouts to their bank (Stripe schedule)
```

- **Destination charges** (`src/lib/payments/stripe-provider.ts`). The customer
  pays TIVIO.ie as merchant of record for the booking fee; the ticket value is
  transferred to the organiser automatically. Stripe processing fees are paid
  by the platform and estimated per rule (`processing_percent_bps`, `processing_fixed_cents`)
  so the admin ledger shows platform net.
- **No pooled funds.** Ticket money never sits in an TIVIO.ie bank account, and
  there is no customer wallet or stored balance.
- **Free bookings** skip Stripe entirely and are confirmed in the same transaction.

## Booking and payment lifecycle

1. `reserveBooking` locks ticket inventory rows, checks limits and promo codes,
   resolves the fee rule and stores the full fee snapshot. Status `pending`,
   with a 15-minute hold (`RESERVATION_MINUTES` in `src/lib/booking/engine.ts`).
2. `startPayment` creates the PaymentIntent with the snapshot's total and
   application fee, idempotency key = booking id.
3. The browser confirms with Stripe Elements. Card data goes straight to
   Stripe; TIVIO.ie never sees or stores card numbers.
4. Tickets are issued only by `verifyAndFulfil`, which retrieves the
   PaymentIntent server-side and checks amount, currency, metadata and status.
   It runs from the `payment_intent.succeeded` webhook and from the
   confirmation page as a fallback. It is idempotent.
5. If a payment succeeds after the hold expired, it re-takes inventory if any
   remains, otherwise refunds automatically (`refunded_late`).
6. `/api/cron/expire-holds` cancels open PaymentIntents for expired holds,
   then releases inventory and notifies the waitlist.

## Connected accounts (organisers)

Accounts v2 (`src/lib/payments/connect.ts`):

- Created with `dashboard: "express"`, the `recipient` configuration requesting
  `stripe_balance.stripe_transfers`, and TIVIO.ie as fees and losses collector.
- Onboarding uses an Account Link (`account_onboarding`); the Finance page uses
  an `account_dashboard` link for payouts and tax details.
- Status is synced from v2 thin events at `/api/webhooks/stripe-accounts`.
- Paid events cannot be published until the account's transfers capability is active.

## Webhooks

| Endpoint | Stripe destination | Events |
|---|---|---|
| `/api/webhooks/stripe` | Your account, snapshot | `payment_intent.*` (succeeded, processing, payment_failed, canceled), `charge.refunded`, `refund.*`, `charge.dispute.*`, `checkout.session.completed`, `customer.subscription.*` |
| `/api/webhooks/stripe` | Connected accounts, snapshot | `account.updated`, `payout.*` |
| `/api/webhooks/stripe-accounts` | v2 thin events | `v2.core.account.updated`, `v2.core.account[configuration.recipient].capability_status_updated`, `v2.core.account[requirements].updated` |

Every event is signature-verified, checked against the key's live mode and
recorded in `webhook_events` before processing, so retries are no-ops.

## Refunds

- `planRefund` in the fee engine splits each refund into organiser reversal,
  application-fee refund and customer amount, using the booking's snapshot.
- Event cancellation refunds every booking in full including fees.
- Customer refund requests follow the event's policy; organisers approve or
  decline in Attendees; admins can refund any booking from Transactions.
- Refund status is updated from `refund.updated` and `charge.refunded`.

## Disputes

`charge.dispute.*` creates and updates a `disputes` row and raises a fraud
alert. Disputed funds are reversed from the connected account per Stripe's
rules for destination charges. Respond to disputes in the Stripe Dashboard.

## Organiser plans (billing)

Paid plans use Stripe Billing Checkout (`mode: subscription`) and the customer
portal. An admin sets each plan's Stripe Price id in Admin > Commissions >
Plans. The organiser's plan changes only when a subscription webhook arrives.

## Test mode

Use test keys and the [Stripe CLI](https://docs.stripe.com/stripe-cli):

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
stripe listen --forward-thin-to localhost:3000/api/webhooks/stripe-accounts --thin-events 'v2.core.account*'
```

Production refuses test keys unless `ALLOW_TEST_PAYMENTS_IN_PRODUCTION=true`
(for a staging site only).
