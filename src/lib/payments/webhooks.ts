import "server-only";
import type Stripe from "stripe";
import { sql } from "@/lib/db";
import { notify } from "@/lib/notifications";
import { markPaymentFailed, verifyAndFulfil } from "./service";
import { applyRefundStatus } from "./refunds";
import { syncConnectedAccount } from "./connect";
import { releaseBooking } from "@/lib/booking/engine";
import { syncSubscription } from "./billing";
import { getStripe } from "./stripe";

/**
 * Process a signature-verified Stripe event exactly once. The event id is the
 * primary key of webhook_events, so duplicate deliveries are acknowledged
 * without doing the work again. Failed processing is recorded and re-run on
 * Stripe's automatic retry.
 */
export async function handleStripeEvent(event: Stripe.Event): Promise<"processed" | "duplicate" | "ignored"> {
  const inserted = await sql`
    insert into webhook_events (id, provider, type, account) values (${event.id}, 'stripe', ${event.type}, ${event.account ?? null})
    on conflict (id) do update set status = 'received' where webhook_events.status = 'failed'
    returning id`;
  if (inserted.length === 0) return "duplicate";

  try {
    const handled = await dispatch(event);
    await sql`update webhook_events set status = ${handled ? "processed" : "ignored"}, processed_at = now(), error = null where id = ${event.id}`;
    return handled ? "processed" : "ignored";
  } catch (e) {
    await sql`update webhook_events set status = 'failed', error = ${String((e as Error).message).slice(0, 1000)} where id = ${event.id}`;
    throw e;
  }
}

async function dispatch(event: Stripe.Event): Promise<boolean> {
  switch (event.type) {
    case "payment_intent.succeeded":
    case "payment_intent.processing": {
      const pi = event.data.object as Stripe.PaymentIntent;
      await verifyAndFulfil(pi.id); // re-reads from Stripe; never trusts the payload alone
      return true;
    }
    case "payment_intent.payment_failed": {
      const pi = event.data.object as Stripe.PaymentIntent;
      await markPaymentFailed(pi.id, pi.last_payment_error?.message ?? "Payment failed");
      return true;
    }
    case "payment_intent.canceled": {
      const pi = event.data.object as Stripe.PaymentIntent;
      const [p] = await sql<{ booking_id: string }[]>`update payments set status = 'cancelled' where provider_payment_id = ${pi.id} and status <> 'succeeded' returning booking_id`;
      if (p) await releaseBooking(p.booking_id, "cancelled");
      return true;
    }
    case "refund.created":
    case "refund.updated":
    case "refund.failed": {
      const r = event.data.object as Stripe.Refund;
      await applyRefundStatus(r.id, r.status ?? "pending", r.failure_reason ?? null);
      return true;
    }
    case "charge.refunded": {
      const c = event.data.object as Stripe.Charge;
      for (const r of c.refunds?.data ?? []) await applyRefundStatus(r.id, r.status ?? "pending", r.failure_reason ?? null);
      return true;
    }
    case "charge.dispute.created":
    case "charge.dispute.updated":
    case "charge.dispute.closed": {
      const d = event.data.object as Stripe.Dispute;
      const piId = typeof d.payment_intent === "string" ? d.payment_intent : d.payment_intent?.id;
      const [pay] = await sql<{ id: string; booking_id: string }[]>`select id, booking_id from payments where provider_payment_id = ${piId ?? ""}`;
      await sql`
        insert into disputes (payment_id, booking_id, provider_dispute_id, amount_cents, currency, reason, status, evidence_due_by)
        values (${pay?.id ?? null}, ${pay?.booking_id ?? null}, ${d.id}, ${d.amount}, ${d.currency.toUpperCase()}, ${d.reason}, ${d.status},
                ${d.evidence_details?.due_by ? new Date(d.evidence_details.due_by * 1000) : null})
        on conflict (provider_dispute_id) do update set status = excluded.status, updated_at = now()`;
      if (pay && event.type === "charge.dispute.created") {
        await sql`update payments set status = 'disputed' where id = ${pay.id}`;
        await notify(sql, { audience: "admin", type: "chargeback", title: "New chargeback", body: `${d.reason} · ${(d.amount / 100).toFixed(2)} ${d.currency.toUpperCase()}`, link: "/admin/transactions?tab=disputes" });
        await sql`insert into fraud_alerts (kind, severity, booking_id, details) values ('chargeback', 'high', ${pay.booking_id}, ${sql.json({ dispute: d.id, reason: d.reason })})`;
      }
      return true;
    }
    // Connected-account events (Connect endpoint).
    case "account.updated": {
      const a = event.data.object as Stripe.Account;
      await syncConnectedAccount(a.id);
      return true;
    }
    case "payout.created":
    case "payout.updated":
    case "payout.paid":
    case "payout.failed":
    case "payout.canceled": {
      const p = event.data.object as Stripe.Payout;
      if (!event.account) return false;
      const [acct] = await sql<{ id: string; organiser_id: string }[]>`select id, organiser_id from payment_accounts where provider_account_id = ${event.account}`;
      if (!acct) return false;
      await sql`
        insert into payouts (organiser_id, payment_account_id, provider_payout_id, amount_cents, currency, status, arrival_date, failure_reason)
        values (${acct.organiser_id}, ${acct.id}, ${p.id}, ${p.amount}, ${p.currency.toUpperCase()}, ${p.status},
                ${p.arrival_date ? new Date(p.arrival_date * 1000) : null}, ${p.failure_message ?? null})
        on conflict (provider_payout_id) do update set status = excluded.status, arrival_date = excluded.arrival_date,
          failure_reason = excluded.failure_reason, updated_at = now()`;
      if (event.type === "payout.paid" || event.type === "payout.failed") {
        await notify(sql, {
          audience: "organiser", organiserId: acct.organiser_id, type: "payout",
          title: event.type === "payout.paid" ? "Payout sent" : "Payout failed",
          body: `${(p.amount / 100).toFixed(2)} ${p.currency.toUpperCase()}`, link: "/organiser/finance",
        });
      }
      return true;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return syncSubscription(event.data.object as Stripe.Subscription);
    case "checkout.session.completed": {
      const cs = event.data.object as Stripe.Checkout.Session;
      if (cs.mode !== "subscription" || !cs.subscription) return false;
      const sub = await getStripe().subscriptions.retrieve(typeof cs.subscription === "string" ? cs.subscription : cs.subscription.id);
      return syncSubscription(sub);
    }
    default:
      return false;
  }
}
