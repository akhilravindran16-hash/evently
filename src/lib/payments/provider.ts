/**
 * Payment provider boundary. Stripe Connect is the first implementation; the
 * booking engine and ledger only depend on this shape, so a Mollie Connect
 * implementation can be added without touching bookings, fees or tickets.
 */
export interface CreatePaymentInput {
  bookingId: string;
  reference: string;
  amountCents: number;
  currency: string;
  applicationFeeCents: number;
  destinationAccountId: string;
  customerEmail: string;
  description: string;
}

export interface CreatedPayment {
  providerPaymentId: string;
  clientSecret: string;
  status: string;
}

export interface RefundInput {
  providerPaymentId: string;
  amountCents: number;
  refundApplicationFee: boolean;
  idempotencyKey: string;
  metadata: Record<string, string>;
}

export interface PaymentProvider {
  name: "stripe" | "mollie";
  createPayment(input: CreatePaymentInput): Promise<CreatedPayment>;
  retrievePayment(providerPaymentId: string): Promise<{ status: string; amountCents: number; currency: string; bookingId: string | null; processingFeeCents: number | null; chargeId: string | null }>;
  cancelPayment(providerPaymentId: string): Promise<void>;
  refund(input: RefundInput): Promise<{ providerRefundId: string; status: string }>;
}
