import type { Metadata } from "next";
import { sql } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/session";
import { amount } from "@/lib/format";
import { Badge } from "@/components/ui/card";
import { DataTable } from "@/components/admin/table";

export const metadata: Metadata = { title: "Payouts" };

export default async function AdminPayouts() {
  await requireAdmin(["super_admin", "finance_admin"]);
  const accounts = await sql<{ name: string; provider_account_id: string; transfers_status: string; details_submitted: boolean; updated_at: Date; owed: number; paid: number }[]>`
    select o.name, a.provider_account_id, a.transfers_status, a.details_submitted, a.updated_at,
      coalesce((select sum(b.organiser_net_cents - b.refunded_cents) from bookings b where b.organiser_id = o.id and b.status in ('confirmed','partially_refunded') and b.currency = 'EUR'), 0)::int as owed,
      coalesce((select sum(p.amount_cents) from payouts p where p.organiser_id = o.id and p.status = 'paid'), 0)::int as paid
    from payment_accounts a join organisers o on o.id = a.organiser_id order by o.name`;
  const payouts = await sql<{ name: string; provider_payout_id: string; amount_cents: number; currency: string; status: string; arrival_date: Date | null; failure_reason: string | null }[]>`
    select o.name, p.provider_payout_id, p.amount_cents, p.currency, p.status, p.arrival_date, p.failure_reason from payouts p join organisers o on o.id = p.organiser_id order by p.created_at desc limit 100`;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div><h1 className="text-[28px] font-semibold tracking-tight">Payouts</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted">Ticket money is charged as Stripe destination charges: funds land in each organiser&apos;s connected Stripe balance and Stripe pays them out. TIVIO.ie never holds organiser funds in its own bank account. Payout data below comes from Stripe webhooks.</p></div>
      <h2 className="font-semibold">Connected accounts</h2>
      <DataTable head={["Organiser", "Stripe account", "Transfers", "Details", "Net sales (EUR)", "Paid out", "Last sync"]} empty="No organiser has started Stripe onboarding yet." rows={accounts.map((a) => [
        a.name, <span key="i" className="font-mono text-xs">{a.provider_account_id}</span>, <Badge key="t" tone={a.transfers_status === "active" ? "success" : "warning"}>{a.transfers_status}</Badge>,
        a.details_submitted ? "Complete" : "Missing", amount(a.owed, "EUR"), amount(a.paid, "EUR"), a.updated_at.toLocaleString("en-IE"),
      ])} />
      <h2 className="font-semibold">Recent payouts</h2>
      <DataTable head={["Organiser", "Payout", "Amount", "Status", "Arrival"]} empty="No payouts reported by Stripe yet." rows={payouts.map((p) => [
        p.name, <span key="i" className="font-mono text-xs">{p.provider_payout_id}</span>, amount(p.amount_cents, p.currency),
        <Badge key="s" tone={p.status === "paid" ? "success" : p.status === "failed" ? "danger" : "warning"}>{p.status}{p.failure_reason ? `: ${p.failure_reason}` : ""}</Badge>, p.arrival_date?.toLocaleDateString("en-IE") ?? "—",
      ])} />
    </div>
  );
}
