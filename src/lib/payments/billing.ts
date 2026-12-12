import "server-only";
import type Stripe from "stripe";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { UserError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { getStripe } from "./stripe";

/**
 * Organiser plan subscriptions through Stripe Billing on the platform account.
 * The plan only changes when Stripe confirms it via webhook, never from the redirect.
 */
export async function startPlanCheckout(organiserId: string, planCode: string, userId: string) {
  const [plan] = await sql<{ id: string; code: string; provider_price_id: string | null; price_cents: number }[]>`select id, code, provider_price_id, price_cents from subscription_plans where code = ${planCode} and active`;
  if (!plan || plan.price_cents === 0) throw new UserError("Choose a paid plan.", "bad_plan", 400);
  if (!env.stripe.configured) throw new UserError("Billing isn't connected on this deployment yet.", "stripe_not_configured", 503);
  if (!plan.provider_price_id) throw new UserError("This plan isn't available to buy yet. An admin needs to link it to a Stripe price.", "no_price", 503);
  const [org] = await sql<{ contact_email: string; name: string; customer: string | null }[]>`
    select o.contact_email, o.name, (select s.provider_customer_id from subscriptions s where s.organiser_id = o.id and s.provider_customer_id is not null order by s.created_at desc limit 1) as customer
    from organisers o where o.id = ${organiserId}`;
  const session = await getStripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: plan.provider_price_id, quantity: 1 }],
    ...(org.customer ? { customer: org.customer } : { customer_email: org.contact_email }),
    client_reference_id: organiserId,
    subscription_data: { metadata: { organiser_id: organiserId, plan_code: plan.code } },
    metadata: { organiser_id: organiserId, plan_code: plan.code },
    automatic_tax: { enabled: false },
    allow_promotion_codes: true,
    success_url: `${env.appUrl}/organiser/settings?tab=plan&upgraded=1`,
    cancel_url: `${env.appUrl}/organiser/settings?tab=plan`,
  }, { idempotencyKey: `plan-${organiserId}-${plan.code}-${new Date().toISOString().slice(0, 13)}` });
  await audit(sql, { actorId: userId, action: "plan.checkout_started", entityType: "organiser", entityId: organiserId, after: { plan: plan.code } });
  return session.url!;
}

export async function billingPortal(organiserId: string) {
  const [s] = await sql<{ provider_customer_id: string | null }[]>`select provider_customer_id from subscriptions where organiser_id = ${organiserId} and provider_customer_id is not null order by created_at desc limit 1`;
  if (!s?.provider_customer_id) throw new UserError("No subscription to manage.", "none", 404);
  const p = await getStripe().billingPortal.sessions.create({ customer: s.provider_customer_id, return_url: `${env.appUrl}/organiser/settings?tab=plan` });
  return p.url;
}

/** Mirror a Stripe subscription onto the organiser's plan. */
export async function syncSubscription(sub: Stripe.Subscription) {
  const organiserId = sub.metadata?.organiser_id;
  if (!organiserId) return false;
  const priceId = sub.items.data[0]?.price.id;
  const [plan] = await sql<{ id: string; code: string }[]>`select id, code from subscription_plans where provider_price_id = ${priceId ?? ""}`;
  const [free] = await sql<{ id: string }[]>`select id from subscription_plans where code = 'free'`;
  const status = sub.status === "trialing" ? "trialing" : sub.status === "active" ? "active" : sub.status === "past_due" || sub.status === "unpaid" ? "past_due" : "cancelled";
  const periodEnd = sub.items.data[0]?.current_period_end;
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  await sql.begin(async (tx) => {
    if (status !== "cancelled") await tx`update subscriptions set status = 'cancelled' where organiser_id = ${organiserId} and status in ('active','trialing','past_due') and provider_subscription_id is distinct from ${sub.id}`;
    await tx`insert into subscriptions (organiser_id, plan_id, status, provider, provider_subscription_id, provider_customer_id, current_period_end)
      values (${organiserId}, ${plan?.id ?? free.id}, ${status}, 'stripe', ${sub.id}, ${customer}, ${periodEnd ? new Date(periodEnd * 1000) : null})
      on conflict (provider_subscription_id) do update set status = excluded.status, plan_id = excluded.plan_id, current_period_end = excluded.current_period_end, provider_customer_id = excluded.provider_customer_id`;
    const effective = status === "cancelled" ? free.id : plan?.id ?? free.id;
    await tx`update organisers set plan_id = ${effective} where id = ${organiserId}`;
    await audit(tx, { actorId: null, action: "plan.synced", entityType: "organiser", entityId: organiserId, after: { status, plan: plan?.code ?? "free", subscription: sub.id } });
    if (status === "past_due") await notify(tx, { audience: "organiser", organiserId, type: "billing", title: "Payment for your plan failed", body: "Update your card to keep Pro features.", link: "/organiser/settings?tab=plan" });
  });
  return true;
}
