import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { getStripe } from "@/lib/payments/stripe";
import { syncConnectedAccount } from "@/lib/payments/connect";

/**
 * Accounts v2 send "thin" event notifications (an event destination with payload
 * style "thin"). We verify the signature, then re-read the account from Stripe
 * rather than trusting the notification body.
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_ACCOUNTS_WEBHOOK_SECRET;
  if (!env.stripe.configured || !secret) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  const raw = await req.text();
  let n: { id: string; type: string; related_object?: { id: string; type: string } | null };
  try { n = getStripe().parseEventNotification(raw, sig, secret) as unknown as typeof n; } catch { return NextResponse.json({ error: "Invalid signature" }, { status: 400 }); }
  const inserted = await sql`insert into webhook_events (id, provider, type) values (${n.id}, 'stripe', ${n.type})
    on conflict (id) do update set status = 'received' where webhook_events.status = 'failed' returning id`;
  if (!inserted.length) return NextResponse.json({ received: true, result: "duplicate" });
  try {
    const accountId = n.related_object?.type === "v2.core.account" || n.related_object?.id?.startsWith("acct_") ? n.related_object.id : null;
    if (n.type.startsWith("v2.core.account") && accountId) await syncConnectedAccount(accountId);
    await sql`update webhook_events set status = ${accountId ? "processed" : "ignored"}, processed_at = now() where id = ${n.id}`;
    return NextResponse.json({ received: true });
  } catch (e) {
    await sql`update webhook_events set status = 'failed', error = ${String((e as Error).message).slice(0, 1000)} where id = ${n.id}`;
    console.error("accounts webhook failed", n.id, e);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
