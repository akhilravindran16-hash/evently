import type { Metadata } from "next";
import { Download } from "lucide-react";
import { sql } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/session";
import { amount } from "@/lib/format";
import { Badge } from "@/components/ui/card";
import { DataTable } from "@/components/admin/table";
import { resolveFraudAlert } from "@/app/actions/admin";

export const metadata: Metadata = { title: "Reports" };

export default async function AdminReports() {
  await requireAdmin();
  const [recon, alerts, hooks, outbox] = await Promise.all([
    sql<{ kind: string; reference: string; id: string; detail: string }[]>`
      select 'Confirmed paid booking without a succeeded payment' as kind, b.reference, b.id, ${""} as detail from bookings b
        where b.status in ('confirmed','partially_refunded') and b.total_cents > 0 and not exists (select 1 from payments p where p.booking_id = b.id and p.status in ('succeeded','partially_refunded','refunded','disputed'))
      union all
      select 'Payment succeeded but booking not confirmed', b.reference, b.id, b.status::text from payments p join bookings b on b.id = p.booking_id
        where p.status = 'succeeded' and b.status not in ('confirmed','partially_refunded','refunded','cancelled')
      union all
      select 'Payment amount differs from booking total', b.reference, b.id, p.amount_cents || ' vs ' || b.total_cents from payments p join bookings b on b.id = p.booking_id
        where p.status = 'succeeded' and p.amount_cents <> b.total_cents
      union all
      select 'Refund stuck in processing over 2 days', b.reference, b.id, r.amount_cents::text from refunds r join bookings b on b.id = r.booking_id
        where r.status = 'processing' and r.created_at < now() - interval '2 days'
      limit 100`,
    sql<{ id: string; kind: string; severity: string; email: string | null; details: unknown; created_at: Date; reference: string | null }[]>`
      select f.id, f.kind, f.severity, f.email, f.details, f.created_at, b.reference from fraud_alerts f left join bookings b on b.id = f.booking_id where f.status in ('open','reviewing') order by f.created_at desc limit 50`,
    sql<{ status: string; n: number }[]>`select status, count(*)::int as n from webhook_events where received_at > now() - interval '7 days' group by status`,
    sql<{ status: string; n: number }[]>`select status, count(*)::int as n from email_outbox where created_at > now() - interval '7 days' group by status`,
  ]);
  const [disputes] = await sql<{ open: number; amount: number }[]>`select count(*)::int as open, coalesce(sum(amount_cents), 0)::int as amount from disputes where status not in ('won','lost','warning_closed')`;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <h1 className="text-[28px] font-semibold tracking-tight">Reports</h1>
      <section className="flex flex-wrap gap-2">
        {[["transactions", "Transactions"], ["commissions", "Commission ledger"], ["organisers", "Organiser balances"], ["refunds", "Refunds"]].map(([k, l]) => (
          <a key={k} href={`/api/admin/reports?type=${k}`} className="flex h-10 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm hover:bg-raised"><Download className="size-4" />{l} CSV</a>
        ))}
      </section>
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-2xl border border-white/8 bg-surface p-4"><p className="text-sm text-muted">Reconciliation issues</p><p className="mt-2 text-xl font-semibold">{recon.length}</p></div>
        <div className="rounded-2xl border border-white/8 bg-surface p-4"><p className="text-sm text-muted">Open fraud alerts</p><p className="mt-2 text-xl font-semibold">{alerts.length}</p></div>
        <div className="rounded-2xl border border-white/8 bg-surface p-4"><p className="text-sm text-muted">Open disputes</p><p className="mt-2 text-xl font-semibold">{disputes.open} · {amount(disputes.amount, "EUR")}</p></div>
        <div className="rounded-2xl border border-white/8 bg-surface p-4"><p className="text-sm text-muted">Webhooks (7 days)</p><p className="mt-2 text-sm">{hooks.length ? hooks.map((h) => `${h.n} ${h.status}`).join(" · ") : "None received"}</p><p className="mt-1 text-sm text-muted">Email: {outbox.length ? outbox.map((h) => `${h.n} ${h.status.replace("_", " ")}`).join(" · ") : "none"}</p></div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Reconciliation</h2>
        <DataTable min={600} head={["Issue", "Booking", "Detail"]} empty="Bookings, payments and refunds all agree." rows={recon.map((r) => [r.kind, <a key="b" href={`/admin/transactions/${r.id}`} className="font-mono text-xs text-accent">{r.reference}</a>, r.detail])} />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Fraud alerts</h2>
        <DataTable min={700} head={["When", "Type", "Severity", "Who", "Booking", ""]} empty="No open alerts." rows={alerts.map((a) => [
          a.created_at.toLocaleString("en-IE"), a.kind.replace(/_/g, " "), <Badge key="s" tone={a.severity === "high" ? "danger" : a.severity === "medium" ? "warning" : "neutral"}>{a.severity}</Badge>, a.email ?? "—", a.reference ?? "—",
          <span key="x" className="flex gap-3"><form action={resolveFraudAlert}><input type="hidden" name="id" value={a.id} /><button className="text-sm text-accent">Resolve</button></form><form action={resolveFraudAlert}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value="dismissed" /><button className="text-sm text-muted">Dismiss</button></form></span>,
        ])} />
      </section>
    </div>
  );
}
