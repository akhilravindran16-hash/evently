import { nowMs } from "@/lib/clock";
import type { Metadata } from "next";
import Link from "next/link";
import { Lock } from "lucide-react";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { organiserPlan } from "@/lib/queries/organiser";
import { parseRange, RANGES } from "@/lib/ranges";
import { amount, shortDay } from "@/lib/format";
import { BarChart } from "@/components/charts/area-chart";
import { RangeSelect } from "@/components/portal/range-select";

export const metadata: Metadata = { title: "Analytics" };

export default async function AnalyticsPage({ searchParams }: PageProps<"/organiser/analytics">) {
  const { organiserId } = await requireOrganiser(["owner", "admin", "staff"]);
  const range = parseRange((await searchParams).range);
  const days = Number(range), from = new Date(nowMs() - days * 86_400_000);
  const plan = await organiserPlan(organiserId);
  const bucket = days > 90 ? "week" : "day";
  const [daily, [funnel], byType] = await Promise.all([
    sql<{ d: Date; tickets: number }[]>`
      select g.d, coalesce(count(t.id), 0)::int as tickets
      from generate_series(date_trunc(${bucket}, ${from}::timestamptz), date_trunc(${bucket}, now()), ${"1 " + bucket}::interval) g(d)
      left join bookings b on b.organiser_id = ${organiserId} and b.status in ('confirmed','partially_refunded') and date_trunc(${bucket}, b.confirmed_at) = g.d
      left join tickets t on t.booking_id = b.id
      group by g.d order by g.d`,
    sql<{ views: number; checkouts: number; orders: number; aov: number }[]>`
      select (select count(*) from analytics_events a join events e on e.id = a.event_id where e.organiser_id = ${organiserId} and a.kind = 'view' and a.created_at >= ${from})::int as views,
             (select count(*) from bookings b where b.organiser_id = ${organiserId} and b.created_at >= ${from})::int as checkouts,
             (select count(*) from bookings b where b.organiser_id = ${organiserId} and b.status in ('confirmed','partially_refunded') and b.confirmed_at >= ${from})::int as orders,
             coalesce((select avg(b.subtotal_cents - b.discount_cents) from bookings b where b.organiser_id = ${organiserId} and b.status in ('confirmed','partially_refunded') and b.confirmed_at >= ${from} and b.total_cents > 0), 0)::int as aov`,
    sql<{ name: string; sold: number; revenue: number }[]>`
      select tt.name, count(t.id)::int as sold, coalesce(sum(t.net_price_cents), 0)::int as revenue
      from tickets t join ticket_types tt on tt.id = t.ticket_type_id join bookings b on b.id = t.booking_id
      where b.organiser_id = ${organiserId} and b.confirmed_at >= ${from} and t.status in ('valid','checked_in') group by tt.name order by sold desc limit 8`,
  ]);
  const channels = plan.advanced_analytics ? await sql<{ channel: string; views: number }[]>`
    select coalesce(a.channel, 'direct') as channel, count(*)::int as views from analytics_events a join events e on e.id = a.event_id
    where e.organiser_id = ${organiserId} and a.kind = 'view' and a.created_at >= ${from} group by 1 order by 2 desc` : [];
  const topEvents = plan.advanced_analytics ? await sql<{ title: string; views: number; orders: number }[]>`
    select e.title, (select count(*) from analytics_events a where a.event_id = e.id and a.kind = 'view' and a.created_at >= ${from})::int as views,
           (select count(*) from bookings b where b.event_id = e.id and b.status in ('confirmed','partially_refunded') and b.confirmed_at >= ${from})::int as orders
    from events e where e.organiser_id = ${organiserId} and e.status <> 'draft' order by orders desc limit 8` : [];
  const maxView = Math.max(1, ...channels.map((c) => c.views));
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      <header className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-[28px] font-semibold tracking-tight">Analytics</h1><RangeSelect value={range} /></header>
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[["Event page views", funnel.views.toLocaleString("en-IE")], ["Checkouts started", funnel.checkouts.toLocaleString("en-IE")], ["Orders", funnel.orders.toLocaleString("en-IE")], ["Average order", amount(funnel.aov, "EUR")]].map(([l, v]) => (
          <div key={l} className="rounded-2xl border border-white/8 bg-surface p-4"><p className="text-sm text-muted">{l}</p><p className="mt-2 text-xl font-semibold tabular-nums">{v}</p></div>
        ))}
      </section>
      <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
        <h2 className="font-semibold">Tickets sold · {RANGES[range].toLowerCase()}</h2>
        <BarChart label="Tickets sold per day" format="count" color="var(--color-accent)" data={daily.map((d) => ({ label: shortDay(d.d, "Europe/Dublin"), value: d.tickets }))} />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">By ticket type</h2>
        <ul className="divide-y divide-white/5 rounded-card bg-surface">{byType.map((t) => <li key={t.name} className="flex justify-between p-4 text-sm"><span>{t.name}</span><span className="text-muted tabular-nums">{t.sold} sold · {amount(t.revenue, "EUR")}</span></li>)}</ul>
      </section>
      {plan.advanced_analytics ? (
        <div className="grid gap-6 md:grid-cols-2">
          <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
            <h2 className="font-semibold">Where views come from</h2>
            {channels.map((c) => (
              <div key={c.channel} className="flex flex-col gap-1 text-sm"><div className="flex justify-between"><span className="capitalize">{c.channel}</span><span className="text-muted tabular-nums">{c.views}</span></div>
                <div className="h-2 rounded-full bg-raised"><div className="h-full rounded-full bg-violet" style={{ width: `${(c.views / maxView) * 100}%` }} /></div></div>
            ))}
          </section>
          <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
            <h2 className="font-semibold">Conversion by event</h2>
            <table className="text-sm"><thead className="text-left text-muted"><tr><th className="pb-2 font-normal">Event</th><th className="font-normal">Views</th><th className="font-normal">Orders</th><th className="font-normal">Rate</th></tr></thead>
              <tbody>{topEvents.map((e) => <tr key={e.title} className="border-t border-white/5"><td className="py-2">{e.title}</td><td className="tabular-nums">{e.views}</td><td className="tabular-nums">{e.orders}</td><td className="tabular-nums">{e.views ? `${((e.orders / e.views) * 100).toFixed(1)}%` : "–"}</td></tr>)}</tbody></table>
          </section>
        </div>
      ) : (
        <section className="flex flex-col items-start gap-3 rounded-card border border-white/8 bg-surface p-6">
          <span className="flex size-10 items-center justify-center rounded-full bg-raised"><Lock className="size-4" /></span>
          <h2 className="text-lg font-semibold">See where your buyers come from</h2>
          <p className="max-w-lg text-sm text-muted">Traffic sources, conversion by event and campaign tracking come with Pro.</p>
          <Link href="/organiser/settings?tab=plan" className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-ink">See plans</Link>
        </section>
      )}
    </div>
  );
}
