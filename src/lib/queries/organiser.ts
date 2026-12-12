import "server-only";
import { sql } from "@/lib/db";

const paid = sql`b.status in ('confirmed', 'partially_refunded')`;

export interface PeriodTotals { tickets: number; gross: number; earnings: number; orders: number; refunds: number; feesYouPaid: number; buyerFees: number; processing: number }

async function totals(organiserId: string, from: Date, to: Date): Promise<PeriodTotals> {
  const [r] = await sql<PeriodTotals[]>`
    select coalesce(sum((select count(*) from tickets t where t.booking_id = b.id)), 0)::int as tickets,
           coalesce(sum(b.subtotal_cents - b.discount_cents), 0)::int as gross,
           coalesce(sum(b.organiser_net_cents), 0)::int as earnings,
           count(*)::int as orders,
           coalesce(sum(b.refunded_cents), 0)::int as refunds,
           coalesce(sum(case when b.fee_snapshot->'rule'->>'bearer' = 'organiser' then b.platform_fee_cents + b.platform_fee_tax_cents else 0 end), 0)::int as "feesYouPaid",
           coalesce(sum(b.customer_fee_cents), 0)::int as "buyerFees",
           coalesce(sum(coalesce(b.processing_fee_actual_cents, b.processing_fee_estimate_cents)), 0)::int as processing
    from bookings b where b.organiser_id = ${organiserId} and ${paid} and b.confirmed_at >= ${from} and b.confirmed_at < ${to}`;
  return r;
}

export function delta(now: number, before: number) {
  if (before === 0) return now > 0 ? null : null;
  const pct = Math.round(((now - before) / before) * 100);
  return `${pct >= 0 ? "+" : ""}${pct}%`;
}

export async function organiserDashboard(organiserId: string, days: number) {
  const to = new Date(), from = new Date(to.getTime() - days * 86_400_000), prevFrom = new Date(from.getTime() - days * 86_400_000);
  const [current, previous] = await Promise.all([totals(organiserId, from, to), totals(organiserId, prevFrom, from)]);
  const bucket = days > 90 ? "week" : "day";
  const series = await sql<{ d: Date; gross: number }[]>`
    select g.d, coalesce(sum(b.subtotal_cents - b.discount_cents), 0)::int as gross
    from generate_series(date_trunc(${bucket}, ${from}::timestamptz), date_trunc(${bucket}, ${to}::timestamptz), ${"1 " + bucket}::interval) g(d)
    left join bookings b on b.organiser_id = ${organiserId} and ${paid} and date_trunc(${bucket}, b.confirmed_at) = g.d
    group by g.d order by g.d`;
  return { current, previous, series };
}

export interface OrgEventRow { id: string; slug: string; title: string; cover_image_url: string | null; starts_at: Date; ends_at: Date; timezone: string; city: string | null; status: string; sold: number; total: number; gross: number; currency: string }

export async function organiserEvents(organiserId: string, opts: { status?: string; limit?: number } = {}) {
  const now = sql`now()`;
  const filter = opts.status === "upcoming" ? sql`and e.status in ('published', 'scheduled') and e.ends_at >= ${now}`
    : opts.status === "draft" ? sql`and e.status = 'draft'`
    : opts.status === "past" ? sql`and (e.ends_at < ${now} or e.status in ('completed', 'cancelled'))` : sql``;
  return sql<OrgEventRow[]>`
    select e.id, e.slug, e.title, e.cover_image_url, e.starts_at, e.ends_at, e.timezone, e.city, e.status, e.currency,
           coalesce(inv.sold, 0)::int as sold, coalesce(inv.total, 0)::int as total, coalesce(g.gross, 0)::int as gross
    from events e
    left join lateral (select sum(i.sold) as sold, sum(i.total) as total from ticket_types t join ticket_inventory i on i.ticket_type_id = t.id where t.event_id = e.id and t.active) inv on true
    left join lateral (select sum(b.subtotal_cents - b.discount_cents) as gross from bookings b where b.event_id = e.id and ${paid}) g on true
    where e.organiser_id = ${organiserId} ${filter}
    order by (e.ends_at < now()), e.starts_at ${opts.status === "past" ? sql`desc` : sql`asc`}
    limit ${opts.limit ?? 200}`;
}

export function eventStatusLabel(e: { status: string; starts_at: Date; ends_at: Date }) {
  if (e.status === "draft") return { label: "Draft", tone: "neutral" as const };
  if (e.status === "cancelled") return { label: "Cancelled", tone: "danger" as const };
  if (e.status === "removed") return { label: "Removed", tone: "danger" as const };
  if (e.status === "scheduled") return { label: "Scheduled", tone: "warning" as const };
  if (e.ends_at.getTime() < Date.now() || e.status === "completed") return { label: "Ended", tone: "neutral" as const };
  return { label: "Live", tone: "success" as const };
}

export interface OrgPlan { code: string; name: string; max_team_members: number; advanced_analytics: boolean; marketing_tools: boolean; custom_branding: boolean }
export async function organiserPlan(organiserId: string): Promise<OrgPlan> {
  const [p] = await sql<OrgPlan[]>`
    select coalesce(p.code, 'free') as code, coalesce(p.name, 'Free') as name, coalesce(p.max_team_members, 1) as max_team_members,
           coalesce(p.advanced_analytics, false) as advanced_analytics, coalesce(p.marketing_tools, false) as marketing_tools, coalesce(p.custom_branding, false) as custom_branding
    from organisers o left join subscription_plans p on p.id = o.plan_id where o.id = ${organiserId}`;
  return p;
}

/** Upcoming events and the tickets still on sale across them. */
export async function organiserCapacity(organiserId: string) {
  const [r] = await sql<{ events: number; remaining: number; total: number; sold: number }[]>`
    select count(distinct e.id)::int as events, coalesce(sum(greatest(i.total - i.sold - i.held, 0)), 0)::int as remaining,
           coalesce(sum(i.total), 0)::int as total, coalesce(sum(i.sold), 0)::int as sold
    from events e left join ticket_types t on t.event_id = e.id and t.active left join ticket_inventory i on i.ticket_type_id = t.id
    where e.organiser_id = ${organiserId} and e.status in ('published', 'scheduled') and e.ends_at >= now()`;
  return r;
}
