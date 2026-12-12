import "server-only";
import type Stripe from "stripe";
import { getStripe } from "./stripe";
import type { PaymentProvider } from "./provider";

/**
 * Stripe Connect, destination charges: the platform is merchant of record,
 * funds are transferred to the organiser's connected account automatically,
 * and the platform keeps application_fee_amount. Stripe's processing fee is
 * debited from the platform balance and recorded per transaction.
 */
export const stripeProvider: PaymentProvider = {
  name: "stripe",

  async createPayment(i) {
    const stripe = getStripe();
    const pi = await stripe.paymentIntents.create(
      {
        amount: i.amountCents,
        currency: i.currency.toLowerCase(),
        automatic_payment_methods: { enabled: true },
        ...(i.applicationFeeCents > 0 ? { application_fee_amount: i.applicationFeeCents } : {}),
        transfer_data: { destination: i.destinationAccountId },
        receipt_email: i.customerEmail,
        description: i.description,
        metadata: { booking_id: i.bookingId, reference: i.reference },
      },
      // One PaymentIntent per booking, even if the client retries.
      { idempotencyKey: `booking-${i.bookingId}-pi` },
    );
    return { providerPaymentId: pi.id, clientSecret: pi.client_secret!, status: pi.status };
  },

  async retrievePayment(id) {
    const stripe = getStripe();
    const pi = await stripe.paymentIntents.retrieve(id, { expand: ["latest_charge.balance_transaction"] });
    const charge = pi.latest_charge as Stripe.Charge | null;
    const bt = charge?.balance_transaction as Stripe.BalanceTransaction | null | undefined;
    return {
      status: pi.status,
      amountCents: pi.amount_received || pi.amount,
      currency: pi.currency.toUpperCase(),
      bookingId: pi.metadata?.booking_id ?? null,
      processingFeeCents: bt && typeof bt === "object" ? bt.fee_details.filter((f) => f.type === "stripe_fee").reduce((a, f) => a + f.amount, 0) : null,
      chargeId: charge?.id ?? null,
    };
  },

  async cancelPayment(id) {
    const stripe = getStripe();
    try {
      await stripe.paymentIntents.cancel(id);
    } catch (e) {
      // Already succeeded/cancelled: the webhook path handles the final state.
      if ((e as { code?: string }).code !== "payment_intent_unexpected_state") throw e;
    }
  },

  async refund(i) {
    const stripe = getStripe();
    const r = await stripe.refunds.create(
      {
        payment_intent: i.providerPaymentId,
        amount: i.amountCents,
        reverse_transfer: true,
        refund_application_fee: i.refundApplicationFee,
        metadata: i.metadata,
      },
      { idempotencyKey: i.idempotencyKey },
    );
    return { providerRefundId: r.id, status: r.status ?? "pending" };
  },
};
