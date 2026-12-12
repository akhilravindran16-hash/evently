import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { amount } from "@/lib/format";
import { Badge } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";

export const metadata: Metadata = { title: "Sales" };

const reversals = sql`(select coalesce(sum(r.organiser_reversal_cents), 0) from refunds r where r.booking_id = b.id and r.status in ('approved', 'processing', 'succeeded'))`;

export default async function SalesPage() {
  const { organiserId } = await requireOrganiser(["owner", "admin"]);
  const [[t], byEvent, recent] = await Promise.all([
    sql<{ currency: string; gross: number; buyer_fees: number; our_fees: number; net: number; orders: number; tickets: number; reversed: number }[]>`
      select coalesce(max(b.currency), 'EUR') as currency, coalesce(sum(b.subtotal_cents - b.discount_cents), 0)::int as gross, coalesce(sum(b.customer_fee_cents), 0)::int as buyer_fees,
             coalesce(sum(case when (b.fee_snapshot->'rule'->>'bearer') = 'organiser' then b.platform_fee_cents + b.platform_fee_tax_cents else 0 end), 0)::int as our_fees,
             coalesce(sum(b.organiser_net_cents), 0)::int as net, count(*)::int as orders,
             coalesce(sum((select count(*) from tickets x where x.booking_id = b.id)), 0)::int as tickets,
             coalesce(sum(${reversals}), 0)::int as reversed
      from bookings b where b.organiser_id = ${organiserId} and b.status in ('confirmed', 'partially_refunded', 'refunded')`,
    sql<{ id: string; title: string; currency: string; orders: number; tickets: number; gross: number; net: number; reversed: number }[]>`
      select e.id, e.title, e.currency, count(b.id)::int as orders, coalesce(sum((select count(*) from tickets x where x.booking_id = b.id)), 0)::int as tickets,
             coalesce(sum(b.subtotal_cents - b.discount_cents), 0)::int as gross, coalesce(sum(b.organiser_net_cents), 0)::int as net, coalesce(sum(${reversals}), 0)::int as reversed
      from events e join bookings b on b.event_id = e.id and b.status in ('confirmed', 'partially_refunded', 'refunded')
      where e.organiser_id = ${organiserId} group by e.id order by max(b.confirmed_at) desc limit 50`,
    sql<{ reference: string; title: string; total_cents: number; organiser_net_cents: number; refunded_cents: number; currency: string; confirmed_at: Date; reversed: number }[]>`
      select b.reference, e.title, b.total_cents, b.organiser_net_cents, b.refunded_cents, b.currency, b.confirmed_at, ${reversals}::int as reversed
      from bookings b join events e on e.id = b.event_id where b.organiser_id = ${organiserId} and b.status in ('confirmed','partially_refunded','refunded')
      order by b.confirmed_at desc limit 25`,
  ]);
  const cards = [
    ["Ticket sales", amount(t.gross, t.currency), `${t.tickets.toLocaleString("en-IE")} tickets · ${t.orders.toLocaleString("en-IE")} orders`],
    ["Platform fees you paid", amount(t.our_fees ? -t.our_fees : 0, t.currency), t.our_fees ? "Where you absorb the fee" : "Buyers paid the booking fee"],
    ["Refunded", amount(t.reversed ? -t.reversed : 0, t.currency), "From your share of sales"],
    ["Your net", amount(t.net - t.reversed, t.currency), "Card processing covered by TIVIO.ie"],
  ] as const;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-[28px] font-semibold tracking-tight">Sales</h1><p className="mt-1 text-muted">Everything sold, all time.</p></div>
        <a href="/api/organiser/statement" className="flex h-10 items-center gap-2 rounded-xl border border-edge px-4 text-sm font-medium hover:bg-raised"><Download className="size-4" />Statement CSV</a>
      </div>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(([l, v, sub]) => (
          <div key={l} className="rounded-2xl border border-edge bg-surface p-4"><p className="text-sm text-muted">{l}</p><p className="mt-2 text-xl font-semibold tabular-nums">{v}</p><p className="mt-1 text-xs text-muted">{sub}</p></div>
        ))}
      </section>
      <p className="-mt-4 text-sm text-muted">Booking fees paid by buyers ({amount(t.buyer_fees, t.currency)}) go to TIVIO.ie and aren&apos;t part of your sales.</p>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">By event</h2>
        {byEvent.length === 0 ? <EmptyState title="No sales yet" /> : (
          <div className="overflow-x-auto rounded-card border border-edge bg-surface">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="text-muted"><tr className="border-b border-edge"><th className="p-4 font-normal">Event</th><th className="font-normal">Orders</th><th className="font-normal">Tickets</th><th className="font-normal">Gross</th><th className="pr-4 font-normal">Your net</th></tr></thead>
              <tbody>{byEvent.map((e) => (
                <tr key={e.id} className="border-b border-edge last:border-0">
                  <td className="p-4"><Link href={`/organiser/events/${e.id}`} className="font-medium hover:text-accent">{e.title}</Link></td>
                  <td className="tabular-nums">{e.orders}</td><td className="tabular-nums">{e.tickets}</td>
                  <td className="tabular-nums">{amount(e.gross, e.currency)}</td><td className="pr-4 tabular-nums">{amount(e.net - e.reversed, e.currency)}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Recent orders</h2>
        {recent.length === 0 ? <EmptyState title="No orders yet" /> : (
          <div className="overflow-x-auto rounded-card border border-edge bg-surface">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="text-muted"><tr className="border-b border-edge"><th className="p-4 font-normal">Booking</th><th className="font-normal">Event</th><th className="font-normal">Buyer paid</th><th className="font-normal">You receive</th><th className="pr-4 font-normal">Date</th></tr></thead>
              <tbody>{recent.map((r) => (
                <tr key={r.reference} className="border-b border-edge last:border-0">
                  <td className="p-4 font-mono text-xs">{r.reference}{r.refunded_cents ? <Badge tone="warning" className="ml-2 font-sans">Refunded {amount(r.refunded_cents, r.currency)}</Badge> : null}</td>
                  <td>{r.title}</td><td className="tabular-nums">{r.total_cents === 0 ? "Free" : amount(r.total_cents, r.currency)}</td><td className="tabular-nums">{amount(r.organiser_net_cents - r.reversed, r.currency)}</td>
                  <td className="pr-4 text-muted">{r.confirmed_at.toLocaleDateString("en-IE", { day: "numeric", month: "short" })}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
