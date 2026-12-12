import type { Metadata } from "next";
import { ArrowUpRight, Download, ShieldCheck } from "lucide-react";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { syncConnectedAccount } from "@/lib/payments/connect";
import { amount } from "@/lib/format";
import { Badge } from "@/components/ui/card";
import { EmptyState, Notice } from "@/components/ui/states";

export const metadata: Metadata = { title: "Payouts" };

const errors: Record<string, string> = {
  stripe_not_configured: "Payments aren't connected on this TIVIO.ie deployment yet. The platform team needs to add the Stripe keys before you can set up payouts.",
  stripe: "Stripe couldn't start onboarding just now. Please try again in a minute.",
  role: "Only owners and admins can manage payouts.",
  status: "Your organiser account must be active to set up payouts.",
};

export default async function FinancePage({ searchParams }: PageProps<"/organiser/finance">) {
  const { organiserId, role } = await requireOrganiser(["owner", "admin"]);
  const sp = await searchParams;
  let [acct] = await sql<{ provider_account_id: string; transfers_status: string; details_submitted: boolean; updated_at: Date }[]>`
    select provider_account_id, transfers_status, details_submitted, updated_at from payment_accounts where organiser_id = ${organiserId} and provider = 'stripe'`;
  if (acct && sp.returned && env.stripe.configured) {
    await syncConnectedAccount(acct.provider_account_id).catch((e) => console.error(e));
    [acct] = await sql<typeof acct[]>`select provider_account_id, transfers_status, details_submitted, updated_at from payment_accounts where organiser_id = ${organiserId} and provider = 'stripe'`;
  }
  const [t] = await sql<{ currency: string; gross: number; buyer_fees: number; our_fees: number; refunds: number; net: number; orders: number; reversed: number }[]>`
    select coalesce(max(currency), 'EUR') as currency, coalesce(sum(subtotal_cents - discount_cents), 0)::int as gross, coalesce(sum(customer_fee_cents), 0)::int as buyer_fees,
           coalesce(sum(case when (fee_snapshot->'rule'->>'bearer') = 'organiser' then platform_fee_cents + platform_fee_tax_cents else 0 end), 0)::int as our_fees,
           coalesce(sum(refunded_cents), 0)::int as refunds, coalesce(sum(organiser_net_cents), 0)::int as net, count(*)::int as orders,
           coalesce(sum((select sum(r.organiser_reversal_cents) from refunds r where r.booking_id = bookings.id and r.status in ('approved', 'processing', 'succeeded'))), 0)::int as reversed
    from bookings where organiser_id = ${organiserId} and status in ('confirmed', 'partially_refunded', 'refunded')`;
  const payouts = await sql<{ id: string; amount_cents: number; currency: string; status: string; arrival_date: Date | null; created_at: Date }[]>`
    select id, amount_cents, currency, status, arrival_date, created_at from payouts where organiser_id = ${organiserId} order by created_at desc limit 20`;
  const ready = acct?.transfers_status === "active";
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-[28px] font-semibold tracking-tight">Payouts</h1><p className="mt-1 text-muted">Ticket money goes to your connected Stripe account, and Stripe pays it out to your bank.</p></div>
        <a href="/api/organiser/statement" className="flex h-10 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-medium hover:bg-raised"><Download className="size-4" />Statement CSV</a>
      </div>
      {typeof sp.error === "string" && errors[sp.error] ? <Notice tone="danger">{errors[sp.error]}</Notice> : null}
      <section className="flex flex-col gap-4 rounded-card bg-surface p-5 md:flex-row md:items-center md:justify-between">
        <div className="flex gap-4">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-raised"><ShieldCheck className="size-5" /></span>
          <div>
            <div className="flex items-center gap-2"><p className="font-semibold">Payouts with Stripe</p>
              <Badge tone={ready ? "success" : acct ? "warning" : "neutral"}>{ready ? "Active" : acct ? (acct.details_submitted ? "Under review" : "Action needed") : "Not set up"}</Badge></div>
            <p className="mt-1 max-w-xl text-sm text-muted">{ready ? "Ticket money goes to your Stripe balance when buyers pay, and Stripe pays it out to your bank on your payout schedule." : "Stripe verifies your identity and bank details. You need this before selling paid tickets. Free events work without it."}</p>
          </div>
        </div>
        {role === "owner" || role === "admin" ? (
          ready ? <a href="/api/organiser/payments/dashboard" className="flex h-11 shrink-0 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-medium hover:bg-raised">Open Stripe dashboard<ArrowUpRight className="size-4" /></a>
            : <a href="/api/organiser/payments/onboard" className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-ink">{acct ? "Continue setup" : "Set up payouts"}<ArrowUpRight className="size-4" /></a>
        ) : null}
      </section>
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {([["Ticket sales", t.gross], ["Refunded from your sales", t.reversed ? -t.reversed : 0], ["TIVIO.ie fees you paid", t.our_fees ? -t.our_fees : 0], ["Your net", t.net - t.reversed]] as const).map(([l, v]) => (
          <div key={l} className="rounded-2xl border border-white/8 bg-surface p-4"><p className="text-sm text-muted">{l}</p><p className="mt-2 text-xl font-semibold tabular-nums">{amount(v, t.currency)}</p></div>
        ))}
      </section>
      <p className="-mt-4 text-sm text-muted">Booking fees paid by buyers ({amount(t.buyer_fees, t.currency)}) go to TIVIO.ie and aren&apos;t part of your sales. Card processing is covered by TIVIO.ie. Refunds you issue come out of your Stripe balance.</p>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Payouts</h2>
        {payouts.length === 0 ? <EmptyState title="No payouts yet" body={ready ? "Your first payout appears here once Stripe sends it." : "Set up payouts to start receiving money from ticket sales."} /> : (
          <ul className="divide-y divide-white/5 rounded-card bg-surface">
            {payouts.map((p) => <li key={p.id} className="flex items-center justify-between p-4 text-sm"><span>{(p.arrival_date ?? p.created_at).toLocaleDateString("en-IE", { day: "numeric", month: "short", year: "numeric" })}</span><Badge tone={p.status === "paid" ? "success" : p.status === "failed" ? "danger" : "warning"} className="capitalize">{p.status.replace("_", " ")}</Badge><span className="font-medium tabular-nums">{amount(p.amount_cents, p.currency)}</span></li>)}
          </ul>
        )}
      </section>
      <p className="text-sm text-muted">Looking for orders? See <a href="/organiser/sales" className="text-accent">Sales</a>.</p>
    </div>
  );
}
