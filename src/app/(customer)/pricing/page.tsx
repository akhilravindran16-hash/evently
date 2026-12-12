import type { Metadata } from "next";
import { Check } from "lucide-react";
import { sql } from "@/lib/db";
import { calculateFees } from "@/lib/fees/engine";
import { toRule } from "@/lib/fees/resolve";
import { amount } from "@/lib/format";
import { PageHeader } from "@/components/site/page-header";
import { Card, Badge, SectionHeader } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Pricing and fees", description: "Free to list. Transparent ticket fees shown before checkout. Optional Pro tools for growing organisers." };
export const revalidate = 300;

type RuleRow = Parameters<typeof toRule>[0] & { country: string | null; country_name: string | null; currency: string | null };

function pct(bps: number) {
  return `${(bps / 100).toLocaleString("en-IE", { maximumFractionDigits: 2 })}%`;
}

export default async function PricingPage() {
  const [rules, plans] = await Promise.all([
    sql<RuleRow[]>`
      select v.id as fee_version_id, c.name, c.scope, c.country, co.name as country_name, co.currency,
             v.percent_bps, v.fixed_cents, v.min_cents, v.max_cents, v.fee_bearer, v.exempt, v.apply_to_free_tickets,
             v.tax_rate_bps, v.processing_percent_bps, v.processing_fixed_cents
      from fee_configurations c
      join lateral (select * from fee_versions fv where fv.fee_configuration_id = c.id order by fv.version desc limit 1) v on true
      left join countries co on co.code = c.country
      where c.active and c.scope in ('global', 'country')
        and (c.starts_at is null or c.starts_at <= now()) and (c.ends_at is null or c.ends_at > now())
      order by c.scope = 'global' desc, co.name`,
    sql<{ code: string; name: string; description: string; price_cents: number; currency: string; features: string[] }[]>`
      select code, name, description, price_cents, currency, features from subscription_plans where active order by sort`,
  ]);

  const examples = rules.map((r) => {
    const rule = toRule(r);
    const currency = r.currency ?? "EUR";
    const fees = calculateFees({ currency, rule, lines: [{ ticketTypeId: "example", name: "General admission", unitPriceCents: 2500, quantity: 1 }] });
    return { r, rule, currency, fees };
  });

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-10 px-5 md:px-10">
      <PageHeader title="Pricing and fees" subtitle="Free to list. You only pay when you sell a paid ticket, and buyers always see the full price before they pay." />

      <section className="flex flex-col gap-4">
        <SectionHeader title="Ticket fees" />
        {examples.length === 0 ? (
          <Card><p className="text-muted">Fees are being configured. Please check back shortly.</p></Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {examples.map(({ r, rule, currency, fees }) => (
              <Card key={r.fee_version_id} className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-lg font-semibold">{r.scope === "global" ? "Ireland and default" : r.country_name}</h3>
                  <Badge tone="accent">{currency}</Badge>
                </div>
                <p className="text-3xl font-semibold tracking-tight">
                  {rule.exempt ? "No fee" : <>{pct(rule.percentBps)}{rule.fixedCents ? <span> + {amount(rule.fixedCents, currency)}</span> : null}</>}
                  <span className="ml-2 text-sm font-normal text-muted">per paid ticket</span>
                </p>
                <ul className="flex flex-col gap-1.5 text-sm text-muted">
                  {rule.minCents ? <li>Minimum {amount(rule.minCents, currency)} per ticket</li> : null}
                  {rule.maxCents ? <li>Capped at {amount(rule.maxCents, currency)} per ticket</li> : null}
                  <li>{rule.bearer === "customer" ? "Added to the buyer's total by default" : rule.bearer === "organiser" ? "Taken from the organiser's payout" : "Covered by TIVIO.ie"}</li>
                  {rule.taxRateBps ? <li>VAT of {pct(rule.taxRateBps)} applies to the fee</li> : null}
                  <li>{rule.applyToFreeTickets ? "Also applies to free tickets" : "Free tickets are always free"}</li>
                </ul>
                <div className="rounded-2xl bg-raised p-4 text-sm">
                  <p className="mb-2 font-medium">Example: one {amount(2500, currency)} ticket</p>
                  <dl className="grid grid-cols-[1fr_auto] gap-y-1 tabular-nums">
                    <dt className="text-muted">Ticket price</dt><dd>{amount(fees.subtotalCents, currency)}</dd>
                    <dt className="text-muted">Booking fee (incl. VAT)</dt><dd>{amount(fees.customerFeeCents, currency)}</dd>
                    <dt className="font-medium">Buyer pays</dt><dd className="font-medium">{amount(fees.totalCents, currency)}</dd>
                    <dt className="text-muted">Organiser receives</dt><dd className="text-accent">{amount(fees.organiserNetCents, currency)}</dd>
                  </dl>
                </div>
              </Card>
            ))}
          </div>
        )}
        <p className="text-sm text-faint">Fees can differ for individual events or promotions and are always shown at checkout before you pay. Card processing costs are covered by TIVIO.ie. Payouts are made by our payment provider directly to the organiser&apos;s bank account.</p>
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeader title="Organiser plans" />
        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((p) => {
            const highlight = p.code === "pro";
            return (
              <Card key={p.code} className={cn("flex flex-col gap-4", highlight && "ring-1 ring-accent")}>
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">{p.name}</h3>
                  {highlight ? <Badge tone="accent">Popular</Badge> : null}
                </div>
                <p className="text-3xl font-semibold tracking-tight">{p.price_cents ? amount(p.price_cents, p.currency) : amount(0, p.currency)}<span className="ml-1 text-sm font-normal text-muted">/ month</span></p>
                <p className="text-sm text-muted">{p.description}</p>
                <ul className="flex flex-1 flex-col gap-2 text-sm">
                  {p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-accent" />{f}</li>)}
                </ul>
                <LinkButton href="/organiser/register" variant={highlight ? "primary" : "secondary"} className="w-full">{p.price_cents ? `Start with ${p.name}` : "Start selling free"}</LinkButton>
              </Card>
            );
          })}
        </div>
        <p className="text-sm text-faint">Plan prices exclude VAT where applicable. Cancel any time from your organiser settings.</p>
      </section>
    </div>
  );
}
