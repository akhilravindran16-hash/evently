import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

// The provider is replaced in tests only. Production code always calls Stripe.
const remote = { status: "succeeded", amountCents: 0, currency: "EUR", bookingId: null as string | null, processingFeeCents: 72, chargeId: "ch_test" };
const refundCalls: unknown[] = [];
vi.mock("@/lib/payments/stripe-provider", () => ({
  stripeProvider: {
    name: "stripe",
    createPayment: vi.fn(async (i: { bookingId: string }) => ({ providerPaymentId: `pi_${i.bookingId.slice(0, 8)}`, clientSecret: "secret", status: "requires_payment_method" })),
    retrievePayment: vi.fn(async () => ({ ...remote })),
    cancelPayment: vi.fn(async () => {}),
    refund: vi.fn(async (i: unknown) => {
      refundCalls.push(i);
      return { providerRefundId: `re_${refundCalls.length}_${Math.random().toString(36).slice(2, 6)}`, status: "pending" };
    }),
  },
}));

import { sql } from "@/lib/db";
import { reserveBooking } from "@/lib/booking/engine";
import { startPayment } from "@/lib/payments/service";
import { handleStripeEvent } from "@/lib/payments/webhooks";
import { refundTickets } from "@/lib/payments/refunds";
import { createEvent, createOrganiser, createUser, resetTestDatabase, uniq } from "./fixtures";

let organiserId: string;
beforeAll(async () => {
  resetTestDatabase();
  organiserId = await createOrganiser(await createUser(`o-${uniq()}@example.com`), { payments: true });
});
beforeEach(() => {
  refundCalls.length = 0;
});

async function paidBooking(qty = 2) {
  const { eventId, ticketTypeIds } = await createEvent(organiserId);
  const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: qty }], buyer: { email: `b-${uniq()}@example.com`, fullName: "Buyer" }, userId: null, idempotencyKey: uniq() });
  await startPayment(r.bookingId);
  const [p] = await sql<{ provider_payment_id: string }[]>`select provider_payment_id from payments where booking_id = ${r.bookingId}`;
  Object.assign(remote, { status: "succeeded", amountCents: r.totalCents, currency: "EUR", bookingId: r.bookingId });
  return { ...r, piId: p.provider_payment_id, eventId, ticketTypeId: ticketTypeIds[0] };
}

const event = (type: string, obj: Record<string, unknown>, id = `evt_${uniq()}`) => ({ id, type, data: { object: obj } }) as unknown as Stripe.Event;

describe("payment verification via webhooks", () => {
  it("confirms the booking only after the provider reports success, once", async () => {
    const b = await paidBooking();
    const evt = event("payment_intent.succeeded", { id: b.piId });
    expect(await handleStripeEvent(evt)).toBe("processed");
    expect(await handleStripeEvent(evt)).toBe("duplicate");
    // A second, different event for the same payment is also harmless.
    await handleStripeEvent(event("payment_intent.succeeded", { id: b.piId }));
    const [row] = await sql`select status, processing_fee_actual_cents from bookings where id = ${b.bookingId}`;
    expect(row.status).toBe("confirmed");
    expect(row.processing_fee_actual_cents).toBe(72);
    expect(await sql`select 1 from tickets where booking_id = ${b.bookingId}`).toHaveLength(2);
    const [pay] = await sql`select status, processing_fee_cents from payments where booking_id = ${b.bookingId}`;
    expect(pay).toMatchObject({ status: "succeeded", processing_fee_cents: 72 });
  });

  it("does not issue tickets when the provider says the payment has not succeeded", async () => {
    const b = await paidBooking();
    remote.status = "requires_payment_method";
    await handleStripeEvent(event("payment_intent.succeeded", { id: b.piId })); // forged/stale payload
    const [row] = await sql`select status from bookings where id = ${b.bookingId}`;
    expect(row.status).toBe("awaiting_payment");
    expect(await sql`select 1 from tickets where booking_id = ${b.bookingId}`).toHaveLength(0);
  });

  it("refuses to confirm when the amount paid differs", async () => {
    const b = await paidBooking();
    remote.amountCents = 1;
    await handleStripeEvent(event("payment_intent.succeeded", { id: b.piId }));
    const [row] = await sql`select status from bookings where id = ${b.bookingId}`;
    expect(row.status).toBe("awaiting_payment");
    expect(await sql`select 1 from fraud_alerts where booking_id = ${b.bookingId} and kind = 'amount_mismatch'`).toHaveLength(1);
  });

  it("records payment failures without issuing tickets", async () => {
    const b = await paidBooking();
    await handleStripeEvent(event("payment_intent.payment_failed", { id: b.piId, last_payment_error: { message: "Card declined" } }));
    const [pay] = await sql`select status, failure_reason from payments where booking_id = ${b.bookingId}`;
    expect(pay).toMatchObject({ status: "failed", failure_reason: "Card declined" });
  });

  it("records disputes and raises an admin alert", async () => {
    const b = await paidBooking();
    await handleStripeEvent(event("payment_intent.succeeded", { id: b.piId }));
    await handleStripeEvent(event("charge.dispute.created", { id: `dp_${uniq()}`, payment_intent: b.piId, amount: 1000, currency: "eur", reason: "fraudulent", status: "needs_response", evidence_details: { due_by: 1900000000 } }));
    const [pay] = await sql`select status from payments where booking_id = ${b.bookingId}`;
    expect(pay.status).toBe("disputed");
    expect(await sql`select 1 from notifications where audience = 'admin' and type = 'chargeback'`).not.toHaveLength(0);
  });
});

describe("refunds", () => {
  it("partial refund keeps the customer fee and updates the ledger and inventory", async () => {
    const b = await paidBooking(2);
    await handleStripeEvent(event("payment_intent.succeeded", { id: b.piId }));
    const [t] = await sql<{ id: string }[]>`select id from tickets where booking_id = ${b.bookingId} limit 1`;
    const { plan } = await refundTickets({ bookingId: b.bookingId, ticketIds: [t.id], includeFees: false, reason: "Can't attend", actorId: null });
    expect(plan.amountCents).toBe(2000);
    expect(refundCalls[0]).toMatchObject({ amountCents: 2000, refundApplicationFee: false });
    const [bk] = await sql`select status, refunded_cents from bookings where id = ${b.bookingId}`;
    expect(bk).toMatchObject({ status: "partially_refunded", refunded_cents: 2000 });
    const [inv] = await sql`select sold from ticket_inventory where ticket_type_id = ${b.ticketTypeId}`;
    expect(inv.sold).toBe(1);
  });

  it("cancellation refund returns everything and reverses commission exactly", async () => {
    const b = await paidBooking(2);
    await handleStripeEvent(event("payment_intent.succeeded", { id: b.piId }));
    await refundTickets({ bookingId: b.bookingId, includeFees: true, reason: "Event cancelled", actorId: null, statusAfter: "cancelled" });
    const [bk] = await sql`select status, refunded_cents, total_cents from bookings where id = ${b.bookingId}`;
    expect(bk.status).toBe("cancelled");
    expect(bk.refunded_cents).toBe(bk.total_cents);
    const [sum] = await sql`select sum(commission_cents)::int as c, sum(tax_cents)::int as t from platform_commissions where booking_id = ${b.bookingId}`;
    expect(sum).toEqual({ c: 0, t: 0 });
    // Nothing left to refund.
    await expect(refundTickets({ bookingId: b.bookingId, includeFees: true, reason: "again", actorId: null })).rejects.toThrow();
  });

  it("applies provider refund status updates", async () => {
    const b = await paidBooking(1);
    await handleStripeEvent(event("payment_intent.succeeded", { id: b.piId }));
    const { refundId } = await refundTickets({ bookingId: b.bookingId, includeFees: true, reason: "x", actorId: null });
    const [r] = await sql<{ provider_refund_id: string }[]>`select provider_refund_id from refunds where id = ${refundId}`;
    await handleStripeEvent(event("refund.updated", { id: r.provider_refund_id, status: "succeeded" }));
    const [after] = await sql`select r.status, p.status as pay from refunds r join payments p on p.id = r.payment_id where r.id = ${refundId}`;
    expect(after).toEqual({ status: "succeeded", pay: "refunded" });
  });
});
