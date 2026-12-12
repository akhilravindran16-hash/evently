import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { hasAdminRole, requireAdmin } from "@/lib/auth/session";
import type { FeeBreakdown } from "@/lib/fees/engine";
import { amount } from "@/lib/format";
import { bookingTone } from "@/lib/queries/admin";
import { Badge } from "@/components/ui/card";
import { DataTable } from "@/components/admin/table";
import { AdminRefundForm } from "@/components/admin/action-forms";

export const metadata: Metadata = { title: "Transaction" };

export default async function TransactionDetail({ params }: PageProps<"/admin/transactions/[id]">) {
  const v = await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [b] = await sql<{ id: string; reference: string; status: string; email: string; full_name: string; currency: string; total_cents: number; refunded_cents: number; fee_snapshot: FeeBreakdown; created_at: Date; confirmed_at: Date | null; title: string; organiser: string; ip_hash: string | null }[]>`
    select b.*, e.title, o.name as organiser from bookings b join events e on e.id = b.event_id join organisers o on o.id = b.organiser_id where b.id = ${id}`;
  if (!b) notFound();
  const [payments, refunds, tickets, ledger, logs] = await Promise.all([
    sql<{ provider_payment_id: string; status: string; amount_cents: number; application_fee_cents: number; processing_fee_cents: number | null; created_at: Date }[]>`select provider_payment_id, status, amount_cents, application_fee_cents, processing_fee_cents, created_at from payments where booking_id = ${id} order by created_at`,
    sql<{ id: string; status: string; amount_cents: number; reason: string; include_fees: boolean; provider_refund_id: string | null; created_at: Date }[]>`select id, status, amount_cents, reason, include_fees, provider_refund_id, created_at from refunds where booking_id = ${id} order by created_at`,
    sql<{ code: string; status: string; holder_name: string; net_price_cents: number; checked_in_at: Date | null; type: string }[]>`select t.code, t.status, t.holder_name, t.net_price_cents, t.checked_in_at, tt.name as type from tickets t join ticket_types tt on tt.id = t.ticket_type_id where t.booking_id = ${id}`,
    sql<{ commission_cents: number; tax_cents: number; processing_cents: number; created_at: Date; refund_id: string | null }[]>`select commission_cents, tax_cents, processing_cents, created_at, refund_id from platform_commissions where booking_id = ${id} order by created_at`,
    sql<{ action: string; created_at: Date; actor_role: string | null }[]>`select action, created_at, actor_role from audit_logs where entity_id = ${id} order by created_at`,
  ]);
  const f = b.fee_snapshot, cur = b.currency, t = bookingTone(b.status);
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3"><h1 className="font-mono text-2xl font-semibold">#{b.reference}</h1><Badge tone={t.tone}>{t.label}</Badge></div>
      <p className="-mt-4 text-muted">{b.title} · {b.organiser} · {b.full_name} ({b.email}) · {b.created_at.toLocaleString("en-IE")}</p>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-card bg-surface p-5">
          <h2 className="mb-3 font-semibold">Fee snapshot (frozen at purchase)</h2>
          <dl className="grid grid-cols-2 gap-y-1.5 text-sm">
            {([["Rule", `${f.rule.configurationName} (${f.rule.scope})`], ["Tickets", amount(f.subtotalCents, cur)], ["Discount", amount(f.discountCents, cur)], ["Booking fee to buyer", amount(f.customerFeeCents, cur)], ["Buyer paid", amount(f.totalCents, cur)],
              ["Commission ex VAT", amount(f.commissionCents, cur)], ["VAT on commission", amount(f.commissionTaxCents, cur)], ["Application fee", amount(f.applicationFeeCents, cur)], ["Organiser net", amount(f.organiserNetCents, cur)],
              ["Processing (est.)", amount(f.processingEstimateCents, cur)], ["Refunded so far", amount(b.refunded_cents, cur)]] as const).flatMap(([k, val]) => [<dt key={k} className="text-muted">{k}</dt>, <dd key={k + "v"} className="text-right tabular-nums">{val}</dd>])}
          </dl>
        </section>
        {hasAdminRole(v, ["super_admin", "finance_admin"]) && ["confirmed", "partially_refunded"].includes(b.status) && b.total_cents > 0 ? (
          <section className="rounded-card bg-surface p-5"><h2 className="mb-3 font-semibold">Refund</h2><AdminRefundForm bookingId={b.id} /></section>
        ) : null}
      </div>
      <h2 className="font-semibold">Payments</h2>
      <DataTable min={600} head={["Provider id", "Status", "Amount", "Application fee", "Stripe fee", "Date"]} empty="No payment (free booking)." rows={payments.map((p) => [<span key="i" className="font-mono text-xs">{p.provider_payment_id}</span>, p.status, amount(p.amount_cents, cur), amount(p.application_fee_cents, cur), p.processing_fee_cents == null ? "—" : amount(p.processing_fee_cents, cur), p.created_at.toLocaleString("en-IE")])} />
      <h2 className="font-semibold">Tickets</h2>
      <DataTable min={600} head={["Code", "Type", "Holder", "Net price", "Status"]} rows={tickets.map((x) => [<span key="c" className="font-mono text-xs">{x.code}</span>, x.type, x.holder_name, amount(x.net_price_cents, cur), x.status.replace("_", " ")])} />
      <h2 className="font-semibold">Refunds</h2>
      <DataTable min={600} head={["Status", "Amount", "Fees incl.", "Reason", "Provider id", "Date"]} empty="No refunds." rows={refunds.map((r) => [r.status, amount(r.amount_cents, cur), r.include_fees ? "Yes" : "No", r.reason, <span key="p" className="font-mono text-xs">{r.provider_refund_id ?? "—"}</span>, r.created_at.toLocaleString("en-IE")])} />
      <h2 className="font-semibold">Commission ledger</h2>
      <DataTable min={500} head={["Date", "Commission", "VAT", "Processing", "Type"]} empty="No commission rows." rows={ledger.map((l) => [l.created_at.toLocaleString("en-IE"), amount(l.commission_cents, cur), amount(l.tax_cents, cur), amount(l.processing_cents, cur), l.refund_id ? "Reversal" : "Sale"])} />
      <h2 className="font-semibold">Audit trail</h2>
      <DataTable min={400} head={["When", "Action", "By"]} empty="No audit entries." rows={logs.map((l) => [l.created_at.toLocaleString("en-IE"), l.action, l.actor_role ?? "system"])} />
    </div>
  );
}
