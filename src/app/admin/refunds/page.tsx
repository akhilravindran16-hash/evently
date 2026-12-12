import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/session";
import { amount } from "@/lib/format";
import { Badge } from "@/components/ui/card";
import { DataTable, SearchBar, str } from "@/components/admin/table";

export const metadata: Metadata = { title: "Refunds" };

const tone = (s: string) => (s === "succeeded" ? "success" : s === "failed" || s === "rejected" ? "danger" : "warning") as "success" | "danger" | "warning";

export default async function AdminRefunds({ searchParams }: PageProps<"/admin/refunds">) {
  await requireAdmin();
  const sp = await searchParams;
  const q = str(sp.q), status = str(sp.status);
  const statuses = ["requested", "approved", "processing", "succeeded", "failed", "rejected"];
  const [refunds, disputes, [sum]] = await Promise.all([
    sql<{ id: string; booking_id: string; reference: string; title: string; amount_cents: number; platform_fee_refunded_cents: number; organiser_reversal_cents: number; currency: string; status: string; reason: string; tickets: number; created_at: Date; by: string | null }[]>`
      select r.id, r.booking_id, b.reference, e.title, r.amount_cents, r.platform_fee_refunded_cents, r.organiser_reversal_cents, b.currency, r.status::text as status, r.reason,
             cardinality(r.ticket_ids)::int as tickets, r.created_at, coalesce(pr.full_name, case when r.requested_by is null then 'Automatic' end) as by
      from refunds r join bookings b on b.id = r.booking_id join events e on e.id = b.event_id left join profiles pr on pr.id = r.requested_by
      where true ${statuses.includes(status) ? sql`and r.status::text = ${status}` : sql``}
        ${q ? sql`and (b.reference ilike ${"%" + q + "%"} or e.title ilike ${"%" + q + "%"} or r.reason ilike ${"%" + q + "%"})` : sql``}
      order by r.created_at desc limit 200`,
    sql<{ id: string; booking_id: string | null; reference: string | null; amount_cents: number; currency: string; status: string; reason: string | null; evidence_due_by: Date | null; created_at: Date }[]>`
      select d.id, d.booking_id, b.reference, d.amount_cents, d.currency, d.status, d.reason, d.evidence_due_by, d.created_at
      from disputes d left join bookings b on b.id = d.booking_id order by d.created_at desc limit 50`,
    sql<{ open: number; done: number }[]>`
      select count(*) filter (where status in ('requested', 'approved', 'processing'))::int as open, count(*) filter (where status = 'succeeded')::int as done from refunds`,
  ]);
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight">Refunds</h1>
        <p className="mt-1 text-muted">{sum.open} in progress · {sum.done} completed. Refunds are issued from a booking: open it to refund tickets.</p>
      </div>
      <div className="flex flex-col gap-4">
        <SearchBar q={q} placeholder="Booking reference, event or reason">
          <select name="status" defaultValue={status} className="h-11 rounded-xl border border-edge bg-surface px-3 text-sm"><option value="">Any status</option>{statuses.map((s) => <option key={s} value={s}>{s}</option>)}</select>
        </SearchBar>
        <DataTable min={960} empty="No refunds yet." head={["Booking", "Event", "Tickets", "Refunded", "Fee returned", "From organiser", "Reason", "By", "Status"]} rows={refunds.map((r) => [
          <Link key="b" href={`/admin/transactions/${r.booking_id}`} className="font-mono text-xs text-accent">#{r.reference}</Link>, r.title, r.tickets,
          amount(r.amount_cents, r.currency), amount(r.platform_fee_refunded_cents, r.currency), amount(r.organiser_reversal_cents, r.currency),
          <span key="r" className="line-clamp-2 max-w-56 text-muted">{r.reason}</span>, <span key="by" className="text-muted">{r.by ?? "Admin"}</span>,
          <Badge key="s" tone={tone(r.status)} className="capitalize">{r.status}</Badge>,
        ])} />
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Chargebacks</h2>
        <DataTable min={760} empty="No chargebacks. Disputed card payments appear here when Stripe reports them." head={["Booking", "Amount", "Reason", "Evidence due", "Status", "Opened"]} rows={disputes.map((d) => [
          d.booking_id ? <Link key="b" href={`/admin/transactions/${d.booking_id}`} className="font-mono text-xs text-accent">#{d.reference}</Link> : "—",
          amount(d.amount_cents, d.currency), <span key="r" className="capitalize">{d.reason?.replaceAll("_", " ") ?? "—"}</span>,
          d.evidence_due_by ? d.evidence_due_by.toLocaleDateString("en-IE", { day: "numeric", month: "short" }) : "—",
          <Badge key="s" tone={d.status === "won" ? "success" : d.status === "lost" ? "danger" : "warning"} className="capitalize">{d.status.replaceAll("_", " ")}</Badge>,
          <span key="d" className="text-muted">{d.created_at.toLocaleDateString("en-IE", { day: "numeric", month: "short" })}</span>,
        ])} />
      </section>
    </div>
  );
}
