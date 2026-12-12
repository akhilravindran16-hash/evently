import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/session";
import { amount } from "@/lib/format";
import { bookingTone } from "@/lib/queries/admin";
import { Badge } from "@/components/ui/card";
import { DataTable, SearchBar, str } from "@/components/admin/table";

export const metadata: Metadata = { title: "Bookings" };

export default async function AdminBookings({ searchParams }: PageProps<"/admin/bookings">) {
  await requireAdmin();
  const sp = await searchParams;
  const q = str(sp.q), status = str(sp.status);
  const rows = await sql<{ id: string; reference: string; email: string; title: string; organiser: string; total_cents: number; customer_fee_cents: number; refunded_cents: number; currency: string; status: string; created_at: Date; pay: string | null; tickets: number; starts_at: Date }[]>`
    select b.id, b.reference, b.email, e.title, o.name as organiser, b.total_cents, b.customer_fee_cents, b.refunded_cents, b.currency, b.status, b.created_at, e.starts_at, (select count(*) from tickets t where t.booking_id = b.id)::int as tickets,
      (select p.status::text from payments p where p.booking_id = b.id order by p.created_at desc limit 1) as pay
    from bookings b join events e on e.id = b.event_id join organisers o on o.id = b.organiser_id
    where true ${status ? sql`and b.status = ${status}` : sql``} ${q ? sql`and (b.reference ilike ${"%" + q + "%"} or b.email ilike ${"%" + q + "%"} or e.title ilike ${"%" + q + "%"})` : sql``}
    order by b.created_at desc limit 200`;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-[28px] font-semibold tracking-tight">Bookings</h1><a href="/api/admin/reports?type=transactions" className="rounded-xl border border-white/15 px-4 py-2 text-sm">Export CSV</a></div>
      <SearchBar q={q} placeholder="Reference, email or event">
        <select name="status" defaultValue={status} className="h-11 rounded-xl border border-white/10 bg-surface px-3 text-sm"><option value="">Any status</option>{["confirmed", "awaiting_payment", "partially_refunded", "refunded", "cancelled", "expired", "failed"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select>
      </SearchBar>
      <DataTable min={900} head={["Booking", "Buyer", "Event", "Tickets", "Total", "Refunded", "Payment", "Status"]} rows={rows.map((b) => {
        const t = bookingTone(b.status);
        return [
          <Link key="r" href={`/admin/transactions/${b.id}`} className="font-mono text-xs text-accent">#{b.reference}</Link>, b.email,
          <span key="e"><span className="block">{b.title}</span><span className="text-xs text-muted">{b.organiser} · {b.starts_at.toLocaleDateString("en-IE", { day: "numeric", month: "short" })}</span></span>,
          b.tickets, amount(b.total_cents, b.currency), b.refunded_cents ? amount(b.refunded_cents, b.currency) : "—",
          <span key="p" className="capitalize text-muted">{b.pay?.replace("_", " ") ?? (b.total_cents ? "—" : "free")}</span>, <Badge key="s" tone={t.tone}>{t.label}</Badge>,
        ];
      })} />
    </div>
  );
}
