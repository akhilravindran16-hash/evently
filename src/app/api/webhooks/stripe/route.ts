import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { env } from "@/lib/env";
import { getStripe } from "@/lib/payments/stripe";
import { handleStripeEvent } from "@/lib/payments/webhooks";

/**
 * Stripe snapshot-event webhook. Two endpoints can point here: the platform
 * endpoint (STRIPE_WEBHOOK_SECRET) and a Connect endpoint for events on connected
 * accounts such as payouts (STRIPE_CONNECT_WEBHOOK_SECRET). The raw body is
 * verified against each secret; unsigned or mis-signed requests are rejected.
 */
export async function POST(req: Request) {
  if (!env.stripe.configured || !env.stripe.webhookSecret) return NextResponse.json({ error: "Stripe webhooks are not configured" }, { status: 503 });
  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  const raw = await req.text();
  const stripe = getStripe();
  let event: Stripe.Event | null = null;
  for (const secret of [env.stripe.webhookSecret, env.stripe.connectWebhookSecret].filter(Boolean)) {
    try { event = stripe.webhooks.constructEvent(raw, sig, secret); break; } catch { /* try the next secret */ }
  }
  if (!event) return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  if (event.livemode !== env.stripe.liveMode) return NextResponse.json({ received: true, ignored: "mode mismatch" });
  try {
    const result = await handleStripeEvent(event);
    return NextResponse.json({ received: true, result });
  } catch (e) {
    console.error("stripe webhook failed", event.id, event.type, e);
    // 500 makes Stripe retry with backoff; the event is marked failed and re-run on retry.
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
