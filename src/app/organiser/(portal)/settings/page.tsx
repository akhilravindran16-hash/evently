import type { Metadata } from "next";
import { Check } from "lucide-react";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { amount } from "@/lib/format";
import { LinkTabs } from "@/components/ui/tabs";
import { Notice } from "@/components/ui/states";
import { Badge } from "@/components/ui/card";
import { OrganiserProfileForm } from "@/components/organiser/profile-form";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Settings" };

export default async function OrganiserSettingsPage({ searchParams }: PageProps<"/organiser/settings">) {
  const { organiserId, role } = await requireOrganiser(["owner", "admin"]);
  const sp = await searchParams;
  const tab = sp.tab === "plan" ? "plan" : "profile";
  const [o] = await sql<{ name: string; slug: string; bio: string; contact_email: string; contact_phone: string | null; website: string | null; logo_url: string | null; plan_id: string | null; status: string }[]>`
    select name, slug, bio, contact_email, contact_phone, website, logo_url, plan_id, status from organisers where id = ${organiserId}`;
  const plans = await sql<{ id: string; code: string; name: string; description: string; price_cents: number; currency: string; features: string[] }[]>`select id, code, name, description, price_cents, currency, features from subscription_plans where active order by sort`;
  const [sub] = await sql<{ status: string; current_period_end: Date | null }[]>`select status, current_period_end from subscriptions where organiser_id = ${organiserId} and status in ('active','trialing','past_due') limit 1`;
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <h1 className="text-[28px] font-semibold tracking-tight">Settings</h1>
      <LinkTabs className="max-w-sm" active={tab} tabs={[{ key: "profile", label: "Profile", href: "/organiser/settings" }, { key: "plan", label: "Plan", href: "/organiser/settings?tab=plan" }]} />
      {tab === "profile" ? <section className="rounded-card bg-surface p-5 md:p-7"><OrganiserProfileForm o={o} /></section> : (
        <>
          {typeof sp.error === "string" ? <Notice tone="danger">{sp.error}</Notice> : null}
          {sp.upgraded ? <Notice tone="success">Thanks! Your plan updates as soon as Stripe confirms the payment, usually within a few seconds.</Notice> : null}
          {sub?.status === "past_due" ? <Notice tone="warning">Your last plan payment failed. Update your card to keep your features.</Notice> : null}
          <div className="grid gap-4 md:grid-cols-3">
            {plans.map((p) => {
              const current = p.id === o.plan_id || (!o.plan_id && p.code === "free");
              return (
                <div key={p.id} className={cn("flex flex-col gap-4 rounded-card border p-5", current ? "border-accent bg-accent-soft" : "border-white/10 bg-surface")}>
                  <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{p.name}</h2>{current ? <Badge tone="accent">Current</Badge> : null}</div>
                  <p className="text-3xl font-semibold">{p.price_cents ? amount(p.price_cents, p.currency) : "€0"}<span className="text-base font-normal text-muted">/month</span></p>
                  <p className="text-sm text-muted">{p.description}</p>
                  <ul className="flex flex-1 flex-col gap-2 text-sm">{p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-accent" />{f}</li>)}</ul>
                  {role === "owner" && !current && p.price_cents > 0 ? <a href={`/api/organiser/billing/checkout?plan=${p.code}`} className="flex h-11 items-center justify-center rounded-xl bg-accent font-semibold text-ink">Upgrade to {p.name}</a> : null}
                  {role === "owner" && current && sub ? <a href="/api/organiser/billing/portal" className="flex h-11 items-center justify-center rounded-xl border border-white/15 font-medium">Manage billing</a> : null}
                </div>
              );
            })}
          </div>
          <p className="text-sm text-muted">Plans are billed monthly through Stripe and can be cancelled any time. Prices exclude VAT where applicable. Ticket fees are separate and shown on the pricing page.</p>
        </>
      )}
    </div>
  );
}
