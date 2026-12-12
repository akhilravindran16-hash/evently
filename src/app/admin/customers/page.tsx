import type { Metadata } from "next";
import { sql } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/session";
import { amount } from "@/lib/format";
import { DataTable, SearchBar, str } from "@/components/admin/table";
import { Badge } from "@/components/ui/card";

export const metadata: Metadata = { title: "Customers" };

export default async function AdminCustomers({ searchParams }: PageProps<"/admin/customers">) {
  await requireAdmin();
  const q = str((await searchParams).q);
  const rows = await sql<{ id: string; email: string; full_name: string | null; created_at: Date; bookings: number; spent: number; marketing_consent: boolean; alerts: number }[]>`
    select p.id, p.email, p.full_name, p.created_at, p.marketing_consent,
      (select count(*) from bookings b where b.user_id = p.id and b.status in ('confirmed','partially_refunded','refunded'))::int as bookings,
      (select coalesce(sum(b.total_cents - b.refunded_cents), 0) from bookings b where b.user_id = p.id and b.status in ('confirmed','partially_refunded','refunded') and b.currency = 'EUR')::int as spent,
      (select count(*) from fraud_alerts f where f.user_id = p.id and f.status = 'open')::int as alerts
    from profiles p where p.deleted_at is null ${q ? sql`and (p.email ilike ${"%" + q + "%"} or p.full_name ilike ${"%" + q + "%"})` : sql``}
    order by p.created_at desc limit 200`;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div><h1 className="text-[28px] font-semibold tracking-tight">Customers</h1><p className="mt-1 text-sm text-muted">Account holders. Guest buyers appear under Transactions. Card details are never stored by TIVIO.ie.</p></div>
      <SearchBar q={q} placeholder="Name or email" />
      <DataTable head={["Customer", "Joined", "Bookings", "Spent (EUR, net of refunds)", "Marketing", "Risk"]} rows={rows.map((c) => [
        <span key="n"><span className="block font-medium">{c.full_name ?? "—"}</span><span className="text-muted">{c.email}</span></span>,
        c.created_at.toLocaleDateString("en-IE"), c.bookings, amount(c.spent, "EUR"), c.marketing_consent ? "Opted in" : "—",
        c.alerts ? <Badge key="r" tone="danger">{c.alerts} open</Badge> : "—",
      ])} />
    </div>
  );
}
