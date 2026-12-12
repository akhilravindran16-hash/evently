import "server-only";
import { sql } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { confirmBookingTx, releaseBooking } from "@/lib/booking/engine";
import { sendBookingConfirmation } from "@/lib/email/templates";
import { notify } from "@/lib/notifications";
import { stripeProvider } from "./stripe-provider";
import type { PaymentProvider } from "./provider";

export const provider: PaymentProvider = stripeProvider;

/** Create (or reuse) the payment for an awaiting-payment booking. */
export async function startPayment(bookingId: string) {
  const [b] = await sql<{ id: string; reference: string; status: string; total_cents: number; currency: string; email: string; organiser_id: string; event_title: string; fee_snapshot: { applicationFeeCents: number }; expires_at: Date | null }[]>`
    select b.id, b.reference, b.status, b.total_cents, b.currency, b.email, b.organiser_id, e.title as event_title, b.fee_snapshot, b.expires_at
    from bookings b join events e on e.id = b.event_id where b.id = ${bookingId}`;
  if (!b) throw new UserError("Booking not found.", "not_found", 404);
  if (b.status !== "awaiting_payment") throw new UserError("This booking can no longer be paid for.", "not_payable", 409);
  if (b.expires_at && b.expires_at < new Date()) throw new UserError("Your reservation expired. Please start again.", "expired", 409);

  const [existing] = await sql<{ provider_payment_id: string; status: string }[]>`
    select provider_payment_id, status from payments where booking_id = ${bookingId} and status in ('requires_payment', 'processing') limit 1`;

  const [acct] = await sql<{ provider_account_id: string; transfers_status: string }[]>`
    select provider_account_id, transfers_status from payment_accounts where organiser_id = ${b.organiser_id} and provider = 'stripe'`;
  if (!acct || acct.transfers_status !== "active") {
    throw new UserError("This organiser can't accept card payments yet.", "organiser_not_payable", 409);
  }

  const created = await provider.createPayment({
    bookingId: b.id,
    reference: b.reference,
    amountCents: b.total_cents,
    currency: b.currency,
    applicationFeeCents: b.fee_snapshot.applicationFeeCents,
    destinationAccountId: acct.provider_account_id,
    customerEmail: b.email,
    description: `${b.event_title} · ${b.reference}`,
  });
  if (!existing) {
    await sql`
      insert into payments (booking_id, provider, provider_payment_id, amount_cents, currency, status, application_fee_cents, destination_account_id)
      values (${b.id}, ${provider.name}, ${created.providerPaymentId}, ${b.total_cents}, ${b.currency}, 'requires_payment', ${b.fee_snapshot.applicationFeeCents}, ${acct.provider_account_id})
      on conflict (provider_payment_id) do nothing`;
  }
  return { clientSecret: created.clientSecret, reference: b.reference };
}

/**
 * Server-side verification. Reads the payment from the provider (never the
 * client) and confirms the booking only if it succeeded for the exact amount.
 * Used by the webhook and by the confirmation page as a fallback.
 */
export async function verifyAndFulfil(providerPaymentId: string): Promise<"confirmed" | "pending" | "failed" | "refunded_late" | "mismatch"> {
  const p = await provider.retrievePayment(providerPaymentId);
  const [pay] = await sql<{ id: string; booking_id: string; amount_cents: number; currency: string }[]>`
    select id, booking_id, amount_cents, currency from payments where provider_payment_id = ${providerPaymentId}`;
  if (!pay || (p.bookingId && p.bookingId !== pay.booking_id)) return "mismatch";

  if (p.status === "processing" || p.status === "requires_action" || p.status === "requires_payment_method" || p.status === "requires_confirmation") {
    if (p.status === "processing") await sql`update payments set status = 'processing' where id = ${pay.id} and status = 'requires_payment'`;
    return "pending";
  }
  if (p.status === "canceled") {
    await sql`update payments set status = 'cancelled' where id = ${pay.id} and status <> 'succeeded'`;
    await releaseBooking(pay.booking_id, "cancelled");
    return "failed";
  }
  if (p.status !== "succeeded") return "pending";
  if (p.amountCents !== pay.amount_cents || p.currency !== pay.currency) {
    await sql`insert into fraud_alerts (kind, severity, booking_id, details) values ('amount_mismatch', 'high', ${pay.booking_id}, ${sql.json({ expected: pay.amount_cents, received: p.amountCents, currency: p.currency })})`;
    return "mismatch";
  }

  const outcome = await sql.begin(async (tx) => {
    await tx`update payments set status = 'succeeded', provider_charge_id = ${p.chargeId}, processing_fee_cents = ${p.processingFeeCents},
             net_cents = amount_cents - coalesce(${p.processingFeeCents}, 0) where id = ${pay.id} and status not in ('refunded', 'partially_refunded', 'disputed')`;
    return confirmBookingTx(tx, pay.booking_id, { reason: "payment_verified", providerFeeCents: p.processingFeeCents });
  });

  if (outcome === "confirmed") {
    await sendBookingConfirmation(pay.booking_id).catch((e) => console.error("confirmation email failed", e));
    return "confirmed";
  }
  if (outcome === "already_confirmed") return "confirmed";
  if (outcome === "needs_refund") {
    // Paid after the hold expired and the tickets were gone: refund in full automatically.
    const { refundWholeBooking } = await import("./refunds");
    await refundWholeBooking(pay.booking_id, { reason: "Tickets sold out before payment completed", includeFees: true, actorId: null, statusAfter: "cancelled" });
    await notify(sql, { audience: "admin", type: "late_payment_refunded", title: "Late payment refunded", body: `Booking ${pay.booking_id} paid after expiry; refunded automatically.` });
    return "refunded_late";
  }
  return "pending";
}

export async function markPaymentFailed(providerPaymentId: string, reason: string) {
  const [pay] = await sql<{ booking_id: string }[]>`
    update payments set status = 'failed', failure_reason = ${reason} where provider_payment_id = ${providerPaymentId} and status <> 'succeeded' returning booking_id`;
  if (pay) await notify(sql, { audience: "admin", type: "payment_failed", title: "Payment failed", body: reason, data: { bookingId: pay.booking_id } });
}
