import "server-only";
import { sql } from "@/lib/db";

export interface PlatformTotals { gross: number; revenue: number; processing: number; net: number; bookings: number; refunds: number; chargebacks: number; liabilities: number }

async function totals(currency: string, from: Date, to: Date): Promise<PlatformTotals> {
  const [[b], [c], [r], [d], [l]] = await Promise.all([
    sql<{ gross: number; bookings: number }[]>`
      select coalesce(sum(total_cents), 0)::int as gross, count(*)::int as bookings from bookings
      where currency = ${currency} and status in ('confirmed','partially_refunded','refunded') and confirmed_at >= ${from} and confirmed_at < ${to}`,
    // The commission ledger already carries negative rows for refunded commission.
    sql<{ revenue: number; processing: number }[]>`
      select coalesce(sum(commission_cents), 0)::int as revenue, coalesce(sum(processing_cents), 0)::int as processing from platform_commissions
      where currency = ${currency} and created_at >= ${from} and created_at < ${to}`,
    sql<{ refunds: number }[]>`
      select coalesce(sum(r.amount_cents), 0)::int as refunds from refunds r join bookings b on b.id = r.booking_id
      where b.currency = ${currency} and r.status in ('approved', 'processing', 'succeeded') and r.created_at >= ${from} and r.created_at < ${to}`,
    sql<{ chargebacks: number }[]>`
      select coalesce(sum(amount_cents), 0)::int as chargebacks from disputes where currency = ${currency} and created_at >= ${from} and created_at < ${to}`,
    // Organisers' share of sales for events that haven't happened yet: what would be owed back to buyers if they were cancelled.
    sql<{ liabilities: number }[]>`
      select coalesce(sum(b.organiser_net_cents - (select coalesce(sum(x.organiser_reversal_cents), 0) from refunds x where x.booking_id = b.id and x.status in ('approved', 'processing', 'succeeded'))), 0)::int as liabilities
      from bookings b join events e on e.id = b.event_id
      where b.currency = ${currency} and b.status in ('confirmed', 'partially_refunded') and e.ends_at > now() and e.status <> 'cancelled'`,
  ]);
  return { gross: b.gross, bookings: b.bookings, revenue: c.revenue, processing: c.processing, net: c.revenue - c.processing, refunds: r.refunds, chargebacks: d.chargebacks, liabilities: l.liabilities };
}

export async function platformOverview(currency: string, days: number) {
  const to = new Date(), from = new Date(to.getTime() - days * 86_400_000), prev = new Date(from.getTime() - days * 86_400_000);
  const [current, previous] = await Promise.all([totals(currency, from, to), totals(currency, prev, from)]);
  const step = Math.max(1, Math.ceil(days / 15));
  const series = await sql<{ d: Date; net: number; processing: number }[]>`
    with b as (select g.d from generate_series(0, ${Math.ceil(days / step) - 1}) i, lateral (select ${from}::timestamptz + (i * ${step} || ' days')::interval as d) g)
    select b.d, coalesce(sum(c.commission_cents - c.processing_cents), 0)::int as net, coalesce(sum(c.processing_cents), 0)::int as processing
    from b left join platform_commissions c on c.currency = ${currency} and c.created_at >= b.d and c.created_at < b.d + (${step} || ' days')::interval
    group by b.d order by b.d`;
  const recent = await sql<{ id: string; reference: string; total_cents: number; currency: string; status: string; title: string; created_at: Date }[]>`
    select b.id, b.reference, b.total_cents, b.currency, b.status, e.title, b.created_at from bookings b join events e on e.id = b.event_id
    where b.status not in ('pending', 'expired') and b.total_cents > 0 order by b.created_at desc limit 6`;
  const top = await sql<{ id: string; title: string; gross: number; currency: string }[]>`
    select e.id, e.title, sum(b.total_cents)::int as gross, e.currency from bookings b join events e on e.id = b.event_id
    where b.status in ('confirmed','partially_refunded') and b.confirmed_at >= ${from} and b.currency = ${currency}
    group by e.id order by gross desc limit 6`;
  return { current, previous, series, recent, top };
}

export const bookingTone = (s: string) =>
  s === "confirmed" ? { label: "Success", tone: "success" as const } : s === "refunded" ? { label: "Refunded", tone: "warning" as const } : s === "partially_refunded" ? { label: "Part refund", tone: "warning" as const }
  : s === "awaiting_payment" ? { label: "Awaiting", tone: "neutral" as const } : s === "failed" ? { label: "Failed", tone: "danger" as const } : { label: s.replace("_", " "), tone: "neutral" as const };
