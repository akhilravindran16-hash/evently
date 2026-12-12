import "server-only";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { getStripe } from "./stripe";

/**
 * Organiser onboarding with Stripe Connect (Accounts v2). Marketplace setup:
 * recipient configuration with stripe_transfers, Express dashboard, and the
 * platform collecting fees and owning negative balances (destination charges).
 * Stripe runs identity verification (KYC) in its hosted onboarding.
 */
export async function ensureConnectedAccount(organiserId: string) {
  const [existing] = await sql<{ provider_account_id: string }[]>`
    select provider_account_id from payment_accounts where organiser_id = ${organiserId} and provider = 'stripe'`;
  if (existing) return existing.provider_account_id;
  const [org] = await sql<{ name: string; contact_email: string; country: string }[]>`select name, contact_email, country from organisers where id = ${organiserId}`;
  const stripe = getStripe();
  const account = await stripe.v2.core.accounts.create(
    {
      contact_email: org.contact_email,
      display_name: org.name,
      dashboard: "express",
      identity: { country: org.country.toLowerCase() },
      defaults: { responsibilities: { fees_collector: "application", losses_collector: "application" } },
      configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } } },
      metadata: { organiser_id: organiserId },
    },
    { idempotencyKey: `organiser-${organiserId}-account` },
  );
  await sql`insert into payment_accounts (organiser_id, provider, provider_account_id, country)
            values (${organiserId}, 'stripe', ${account.id}, ${org.country}) on conflict (organiser_id, provider) do nothing`;
  return account.id;
}

export async function onboardingLink(organiserId: string) {
  const accountId = await ensureConnectedAccount(organiserId);
  const stripe = getStripe();
  const link = await stripe.v2.core.accountLinks.create({
    account: accountId,
    use_case: {
      type: "account_onboarding",
      account_onboarding: {
        refresh_url: `${env.appUrl}/api/organiser/payments/onboard`,
        return_url: `${env.appUrl}/organiser/settings?tab=payments&returned=1`,
      },
    },
  });
  return link.url;
}

export async function dashboardLink(organiserId: string) {
  const [acct] = await sql<{ provider_account_id: string }[]>`select provider_account_id from payment_accounts where organiser_id = ${organiserId} and provider = 'stripe'`;
  if (!acct) return null;
  const stripe = getStripe();
  const link = await stripe.v2.core.accountLinks.create({
    account: acct.provider_account_id,
    use_case: { type: "account_dashboard", account_dashboard: { refresh_url: `${env.appUrl}/organiser/settings?tab=payments` } },
  });
  return link.url;
}

/** Pull capability status from Stripe and store it. Transfers must be active before paid tickets can be sold. */
export async function syncConnectedAccount(providerAccountId: string) {
  const stripe = getStripe();
  const a = await stripe.v2.core.accounts.retrieve(providerAccountId, { include: ["configuration.recipient", "requirements"] });
  const status = a.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status ?? "pending";
  const due = (a.requirements as { entries?: unknown[] } | null | undefined)?.entries ?? [];
  await sql`update payment_accounts set transfers_status = ${status}, details_submitted = ${due.length === 0},
            requirements = ${sql.json({ entries: due.length } as never)}, updated_at = now()
            where provider_account_id = ${providerAccountId}`;
  return status;
}
