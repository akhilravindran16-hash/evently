import { nowMs } from "@/lib/clock";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Pencil, ScanLine, Users, Armchair } from "lucide-react";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { ownedEvent, type EventRow } from "@/lib/organiser/events";
import { eventStatusLabel } from "@/lib/queries/organiser";
import { amount, formatEventRange, money } from "@/lib/format";
import { Badge } from "@/components/ui/card";
import { Notice } from "@/components/ui/states";
import { CancelEventButton, PromoForm } from "@/components/organiser/event-forms";
import { togglePromo } from "@/app/actions/promos";
import { unpublishAction } from "@/app/actions/events";

export const metadata: Metadata = { title: "Event" };

export default async function OrganiserEventPage({ params, searchParams }: PageProps<"/organiser/events/[id]">) {
  const { organiserId, role } = await requireOrganiser(["owner", "admin", "staff"]);
  const { id } = await params;
  const sp = await searchParams;
  let e: EventRow;
  try { e = await ownedEvent(sql, id, organiserId); } catch (err) { if (err instanceof UserError) notFound(); throw err; }
  const [s] = await sql<{ orders: number; paid_orders: number; gross: number; earnings: number; refunded: number; checked_in: number; tickets: number; views: number }[]>`
    select count(*) filter (where b.status in ('confirmed','partially_refunded'))::int as orders,
           count(*) filter (where b.status in ('confirmed','partially_refunded') and b.total_cents > 0)::int as paid_orders,
           coalesce(sum(b.subtotal_cents - b.discount_cents) filter (where b.status in ('confirmed','partially_refunded','refunded')), 0)::int as gross,
           coalesce(sum(b.organiser_net_cents) filter (where b.status in ('confirmed','partially_refunded','refunded')), 0)::int as earnings,
           coalesce(sum(b.refunded_cents), 0)::int as refunded,
           (select count(*) from tickets t where t.event_id = ${id} and t.status = 'checked_in')::int as checked_in,
           (select count(*) from tickets t where t.event_id = ${id} and t.status in ('valid','checked_in'))::int as tickets,
           (select count(*) from analytics_events a where a.event_id = ${id} and a.kind = 'view')::int as views
    from bookings b where b.event_id = ${id}`;
  const types = await sql<{ id: string; name: string; price_cents: number; total: number; sold: number; held: number; active: boolean }[]>`
    select t.id, t.name, t.price_cents, i.total, i.sold, i.held, t.active from ticket_types t join ticket_inventory i on i.ticket_type_id = t.id where t.event_id = ${id} order by t.sort`;
  const promos = await sql<{ id: string; code: string; kind: string; percent_bps: number | null; amount_cents: number | null; redeemed_count: number; max_redemptions: number | null; active: boolean }[]>`
    select id, code, kind, percent_bps, amount_cents, redeemed_count, max_redemptions, active from promo_codes where event_id = ${id} order by created_at desc`;
  const st = eventStatusLabel(e);
  const live = ["published", "scheduled"].includes(e.status) && e.ends_at.getTime() > nowMs();
  const stats = [
    ["Tickets", `${s.tickets}`], ["Gross sales", amount(s.gross, e.currency)], ["Your earnings", amount(s.earnings - s.refunded, e.currency)], ["Checked in", `${s.checked_in} / ${s.tickets}`], ["Page views", s.views.toLocaleString("en-IE")],
    ["Conversion", s.views ? `${((s.orders / s.views) * 100).toFixed(1)}%` : "–"],
  ];
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      {sp.published ? <Notice tone="success">{e.status === "scheduled" ? "Scheduled. It goes live automatically." : "Your event is live. Share the link to start selling."}</Notice> : null}
      {sp.error === "unpublish" ? <Notice tone="danger">Events with bookings can&apos;t be unpublished. Cancel the event instead to refund buyers.</Notice> : null}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3"><h1 className="text-[28px] font-semibold tracking-tight">{e.title}</h1><Badge tone={st.tone}>{st.label}</Badge></div>
          <p className="mt-1 text-muted">{formatEventRange(e.starts_at, e.ends_at, e.timezone)} · {e.location_type === "online" ? "Online" : e.city}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/organiser/events/${id}/seating`} className="flex h-10 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-medium hover:bg-raised"><Armchair className="size-4" />Seating</Link>
          <Link href={`/organiser/events/${id}/edit`} className="flex h-10 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-medium hover:bg-raised"><Pencil className="size-4" />Edit</Link>
          <Link href={`/organiser/attendees?event=${id}`} className="flex h-10 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-medium hover:bg-raised"><Users className="size-4" />Attendees</Link>
          <Link href={`/organiser/scan?event=${id}`} className="flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-ink"><ScanLine className="size-4" />Scan</Link>
          {e.status !== "draft" ? <Link href={`/event/${e.slug}`} target="_blank" className="flex h-10 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-medium hover:bg-raised"><ExternalLink className="size-4" />View</Link> : null}
        </div>
      </header>
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {stats.map(([l, v]) => <div key={l} className="rounded-2xl border border-white/8 bg-surface p-4"><p className="text-sm text-muted">{l}</p><p className="mt-2 text-xl font-semibold tabular-nums">{v}</p></div>)}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Ticket types</h2>
        <div className="overflow-x-auto rounded-card bg-surface">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="text-muted"><tr className="border-b border-white/8"><th className="p-4 font-normal">Ticket</th><th className="font-normal">Price</th><th className="font-normal">Sold</th><th className="font-normal">Reserved</th><th className="pr-4 font-normal">Remaining</th></tr></thead>
            <tbody>{types.map((t) => (
              <tr key={t.id} className="border-b border-white/5 last:border-0"><td className="p-4 font-medium">{t.name}{!t.active ? <Badge className="ml-2">Off sale</Badge> : null}</td><td>{money(t.price_cents, e.currency)}</td><td className="tabular-nums">{t.sold} / {t.total}</td><td className="tabular-nums">{t.held}</td><td className="pr-4 tabular-nums">{t.total - t.sold - t.held}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>
      {role !== "staff" ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Promo codes</h2>
          <div className="rounded-card bg-surface p-5"><PromoForm eventId={id} currency={e.currency} /></div>
          {promos.length ? (
            <ul className="flex flex-col divide-y divide-white/5 rounded-card bg-surface">
              {promos.map((p) => (
                <li key={p.id} className="flex items-center gap-4 p-4 text-sm">
                  <span className="font-mono font-semibold">{p.code}</span>
                  <span className="text-muted">{p.kind === "percent" ? `${(p.percent_bps ?? 0) / 100}% off` : `${money(p.amount_cents ?? 0, e.currency)} off`}</span>
                  <span className="flex-1 text-muted">{p.redeemed_count}{p.max_redemptions ? ` / ${p.max_redemptions}` : ""} used</span>
                  <form action={togglePromo}><input type="hidden" name="promoId" value={p.id} /><button className={p.active ? "text-muted hover:text-fg" : "text-accent"}>{p.active ? "Turn off" : "Turn on"}</button></form>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
      {role !== "staff" && e.status !== "cancelled" && e.ends_at.getTime() > nowMs() ? (
        <section className="flex flex-wrap items-center gap-6 border-t border-white/5 pt-6">
          {live && s.orders === 0 ? <form action={unpublishAction}><input type="hidden" name="eventId" value={id} /><button className="text-sm font-medium text-muted hover:text-fg">Unpublish</button></form> : null}
          {e.status !== "draft" ? <CancelEventButton eventId={id} paidBookings={s.paid_orders} /> : null}
        </section>
      ) : null}
    </div>
  );
}
