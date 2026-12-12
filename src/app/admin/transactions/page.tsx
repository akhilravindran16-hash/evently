import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/session";
import { amount } from "@/lib/format";
import { Badge } from "@/components/ui/card";
import { DataTable, SearchBar, str } from "@/components/admin/table";

export const metadata: Metadata = { title: "Transactions" };

const tone = (s: string) => (s === "succeeded" ? "success" : s === "failed" || s === "disputed" ? "danger" : s.includes("refund") ? "warning" : "neutral") as "success" | "danger" | "warning" | "neutral";

/** Card payments as the payment provider reported them: amount, our application fee, processing and status. */
export default async function AdminTransactions({ searchParams }: PageProps<"/admin/transactions">) {
  await requireAdmin();
  const sp = await searchParams;
  const q = str(sp.q), status = str(sp.status);
  const statuses = ["succeeded", "processing", "requires_payment", "failed", "cancelled", "refunded", "partially_refunded", "disputed"];
  const rows = await sql<{ id: string; booking_id: string; reference: string; provider_payment_id: string; amount_cents: number; application_fee_cents: number; processing_fee_cents: number | null; net_cents: number | null; currency: string; status: string; created_at: Date; organiser: string }[]>`
    select p.id, p.booking_id, b.reference, p.provider_payment_id, p.amount_cents, p.application_fee_cents, p.processing_fee_cents, p.net_cents, p.currency, p.status::text as status, p.created_at, o.name as organiser
    from payments p join bookings b on b.id = p.booking_id join organisers o on o.id = b.organiser_id
    where true ${statuses.includes(status) ? sql`and p.status = ${status}` : sql``}
      ${q ? sql`and (b.reference ilike ${"%" + q + "%"} or p.provider_payment_id ilike ${"%" + q + "%"} or o.name ilike ${"%" + q + "%"})` : sql``}
    order by p.created_at desc limit 200`;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-[28px] font-semibold tracking-tight">Transactions</h1><p className="mt-1 text-muted">Card payments, as Stripe reported them. Orders are under <Link href="/admin/bookings" className="text-accent">Bookings</Link>.</p></div>
        <a href="/api/admin/reports?type=transactions" className="rounded-xl border border-edge px-4 py-2 text-sm">Export CSV</a>
      </div>
      <SearchBar q={q} placeholder="Booking reference, payment ID or organiser">
        <select name="status" defaultValue={status} className="h-11 rounded-xl border border-edge bg-surface px-3 text-sm"><option value="">Any status</option>{statuses.map((s) => <option key={s} value={s}>{s.replaceAll("_", " ")}</option>)}</select>
      </SearchBar>
      <DataTable min={960} empty="No card payments yet." head={["Payment", "Booking", "Organiser", "Amount", "Our fee", "Processing", "Organiser net", "Status", "Date"]} rows={rows.map((p) => [
        <span key="i" className="font-mono text-xs text-muted">{p.provider_payment_id.slice(0, 18)}…</span>,
        <Link key="b" href={`/admin/transactions/${p.booking_id}`} className="font-mono text-xs text-accent">#{p.reference}</Link>,
        p.organiser, amount(p.amount_cents, p.currency), amount(p.application_fee_cents, p.currency),
        p.processing_fee_cents == null ? <span key="pr" className="text-muted">pending</span> : amount(p.processing_fee_cents, p.currency),
        p.net_cents == null ? "—" : amount(p.amount_cents - p.application_fee_cents, p.currency),
        <Badge key="s" tone={tone(p.status)} className="capitalize">{p.status.replaceAll("_", " ")}</Badge>,
        <span key="d" className="text-muted">{p.created_at.toLocaleDateString("en-IE", { day: "numeric", month: "short" })}</span>,
      ])} />
    </div>
  );
}
