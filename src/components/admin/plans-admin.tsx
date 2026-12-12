import { sql } from "@/lib/db";
import { PlanForm } from "./plan-form";

export async function PlansAdmin({ canEdit }: { canEdit: boolean }) {
  const plans = await sql<{ id: string; code: string; name: string; description: string; price_cents: number; provider_price_id: string | null; max_team_members: number; features: string[]; advanced_analytics: boolean; marketing_tools: boolean; custom_branding: boolean; priority_support: boolean; active: boolean; subscribers: number }[]>`
    select p.*, (select count(*) from organisers o where o.plan_id = p.id)::int as subscribers from subscription_plans p order by sort`;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {plans.map((p) => (
        <section key={p.id} className="flex flex-col gap-3 rounded-card bg-surface p-5">
          <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{p.name}</h2><span className="text-sm text-muted">{p.subscribers} organisers</span></div>
          {p.price_cents > 0 && !p.provider_price_id ? <p className="rounded-xl bg-warning/15 p-3 text-sm text-warning">Not purchasable yet: add the Stripe price id.</p> : null}
          <PlanForm p={p} canEdit={canEdit} />
        </section>
      ))}
    </div>
  );
}
