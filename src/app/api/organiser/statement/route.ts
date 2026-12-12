import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getViewer, ORG_COOKIE } from "@/lib/auth/session";
import { sql } from "@/lib/db";

const cell = (v: unknown) => { let s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
const eur = (c: number) => (c / 100).toFixed(2);

/** Per-booking sales statement for the organiser's accounts. */
export async function GET() {
  const v = await getViewer();
  if (!v) return new NextResponse("Unauthorised", { status: 401 });
  const wanted = (await cookies()).get(ORG_COOKIE)?.value;
  const m = v.memberships.find((x) => x.organiserId === wanted) ?? v.memberships[0];
  if (!m || !["owner", "admin"].includes(m.role)) return new NextResponse("Forbidden", { status: 403 });
  const rows = await sql<{ reference: string; title: string; confirmed_at: Date; currency: string; subtotal_cents: number; discount_cents: number; customer_fee_cents: number; total_cents: number; organiser_net_cents: number; reversed: number; status: string }[]>`
    select b.reference, e.title, b.confirmed_at, b.currency, b.subtotal_cents, b.discount_cents, b.customer_fee_cents, b.total_cents, b.organiser_net_cents, b.status,
           (select coalesce(sum(r.organiser_reversal_cents), 0) from refunds r where r.booking_id = b.id and r.status in ('approved','processing','succeeded'))::int as reversed
    from bookings b join events e on e.id = b.event_id
    where b.organiser_id = ${m.organiserId} and b.status in ('confirmed','partially_refunded','refunded') order by b.confirmed_at`;
  const head = ["Date", "Booking", "Event", "Currency", "Ticket subtotal", "Discount", "Booking fee (paid by buyer, to TIVIO.ie)", "Buyer paid", "Your share", "Refunded from your share", "Net", "Status"];
  const lines = rows.map((r) => [r.confirmed_at, r.reference, r.title, r.currency, eur(r.subtotal_cents), eur(r.discount_cents), eur(r.customer_fee_cents), eur(r.total_cents), eur(r.organiser_net_cents), eur(r.reversed), eur(r.organiser_net_cents - r.reversed), r.status].map(cell).join(","));
  return new NextResponse([head.map(cell).join(","), ...lines].join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="statement-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "private, no-store" } });
}
