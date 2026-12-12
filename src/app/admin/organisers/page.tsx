import type { Metadata } from "next";
import { sql } from "@/lib/db";
import { hasAdminRole, requireAdmin } from "@/lib/auth/session";
import { amount } from "@/lib/format";
import { LinkTabs } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/card";
import { DataTable, SearchBar, str } from "@/components/admin/table";
import { OrganiserStatusButton } from "@/components/admin/action-forms";

export const metadata: Metadata = { title: "Organisers" };
const tone = (s: string) => (s === "approved" ? "success" : s === "pending" ? "warning" : "danger") as "success" | "warning" | "danger";

export default async function AdminOrganisers({ searchParams }: PageProps<"/admin/organisers">) {
  const v = await requireAdmin();
  const sp = await searchParams;
  const status = ["pending", "approved", "suspended", "rejected"].includes(str(sp.status)) ? str(sp.status) : "all";
  const q = str(sp.q);
  const rows = await sql<{ id: string; name: string; slug: string; kind: string; country: string; status: string; contact_email: string; created_at: Date; plan: string | null; events: number; gross: number; payouts: string | null }[]>`
    select o.id, o.name, o.slug, o.kind, o.country, o.status, o.contact_email, o.created_at, p.name as plan,
      (select count(*) from events e where e.organiser_id = o.id and e.status <> 'draft')::int as events,
      (select coalesce(sum(b.total_cents), 0) from bookings b where b.organiser_id = o.id and b.status in ('confirmed','partially_refunded'))::int as gross,
      (select transfers_status from payment_accounts a where a.organiser_id = o.id limit 1) as payouts
    from organisers o left join subscription_plans p on p.id = o.plan_id
    where true ${status !== "all" ? sql`and o.status = ${status}` : sql``} ${q ? sql`and (o.name ilike ${"%" + q + "%"} or o.contact_email ilike ${"%" + q + "%"} or o.slug ilike ${"%" + q + "%"})` : sql``}
    order by (o.status = 'pending') desc, o.created_at desc limit 200`;
  const [{ pending }] = await sql<{ pending: number }[]>`select count(*)::int as pending from organisers where status = 'pending'`;
  const canModerate = hasAdminRole(v, ["super_admin", "support_admin"]);
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <h1 className="text-[28px] font-semibold tracking-tight">Organisers</h1>
      <LinkTabs className="max-w-2xl" active={status} tabs={[{ key: "all", label: "All", href: "/admin/organisers" }, { key: "pending", label: "Pending", href: "/admin/organisers?status=pending", count: pending || undefined }, { key: "approved", label: "Approved", href: "/admin/organisers?status=approved" }, { key: "suspended", label: "Suspended", href: "/admin/organisers?status=suspended" }]} />
      <SearchBar q={q} placeholder="Name, email or slug" />
      <DataTable head={["Organiser", "Type", "Plan", "Events", "Gross sales", "Payouts", "Status", ""]} rows={rows.map((o) => [
        <span key="n"><span className="block font-medium">{o.name}</span><span className="text-muted">{o.contact_email} · {o.country}</span></span>,
        <span key="k" className="capitalize">{o.kind}</span>, o.plan ?? "Free", o.events, amount(o.gross, "EUR"),
        <Badge key="p" tone={o.payouts === "active" ? "success" : o.payouts ? "warning" : "neutral"}>{o.payouts === "active" ? "Active" : o.payouts ? "Pending" : "Not set up"}</Badge>,
        <Badge key="s" tone={tone(o.status)} className="capitalize">{o.status}</Badge>,
        canModerate ? <OrganiserStatusButton key="a" id={o.id} name={o.name} current={o.status} /> : null,
      ])} />
    </div>
  );
}
