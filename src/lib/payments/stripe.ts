import "server-only";
import Stripe from "stripe";
import { env } from "@/lib/env";
import { UserError } from "@/lib/errors";

let client: Stripe | null = null;

/** Stripe client. Throws a clear error when credentials are missing; never simulates success. */
export function getStripe(): Stripe {
  if (!env.stripe.secretKey) {
    throw new UserError("Card payments are not configured yet. Set STRIPE_SECRET_KEY to enable paid tickets.", "payments_not_configured", 503);
  }
  if (env.isProduction && !env.stripe.liveMode && process.env.ALLOW_TEST_PAYMENTS_IN_PRODUCTION !== "true") {
    throw new UserError("Payments are in test mode.", "payments_test_mode", 503);
  }
  client ??= new Stripe(env.stripe.secretKey, { appInfo: { name: "TIVIO.ie" }, maxNetworkRetries: 2 });
  return client;
}
