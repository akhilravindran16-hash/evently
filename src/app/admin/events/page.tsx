import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "@/lib/db";
import { hasAdminRole, requireAdmin } from "@/lib/auth/session";
import { amount, formatEventDate } from "@/lib/format";
import { Badge } from "@/components/ui/card";
import { DataTable, SearchBar, str } from "@/components/admin/table";
import { EventModeration } from "@/components/admin/action-forms";

export const metadata: Metadata = { title: "Events" };

export default async function AdminEvents({ searchParams }: PageProps<"/admin/events">) {
  const v = await requireAdmin();
  const sp = await searchParams;
  const q = str(sp.q);
  const status = str(sp.status);
  const rows = await sql<{ id: string; slug: string; title: string; status: string; starts_at: Date; timezone: string; city: string | null; organiser: string; is_featured: boolean; sold: number; total: number; gross: number; currency: string }[]>`
    select e.id, e.slug, e.title, e.status, e.starts_at, e.timezone, e.city, o.name as organiser, e.is_featured, e.currency,
      coalesce((select sum(i.sold) from ticket_types t join ticket_inventory i on i.ticket_type_id = t.id where t.event_id = e.id), 0)::int as sold,
      coalesce((select sum(i.total) from ticket_types t join ticket_inventory i on i.ticket_type_id = t.id where t.event_id = e.id), 0)::int as total,
      coalesce((select sum(b.total_cents) from bookings b where b.event_id = e.id and b.status in ('confirmed','partially_refunded')), 0)::int as gross
    from events e join organisers o on o.id = e.organiser_id
    where e.status <> 'draft' ${status ? sql`and e.status = ${status}` : sql``} ${q ? sql`and (e.title ilike ${"%" + q + "%"} or o.name ilike ${"%" + q + "%"} or e.city ilike ${q + "%"})` : sql``}
    order by e.starts_at desc limit 200`;
  const canModerate = hasAdminRole(v, ["super_admin", "support_admin"]);
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <h1 className="text-[28px] font-semibold tracking-tight">Events</h1>
      <SearchBar q={q} placeholder="Event, organiser or city">
        <select name="status" defaultValue={status} className="h-11 rounded-xl border border-white/10 bg-surface px-3 text-sm"><option value="">Any status</option><option value="published">Published</option><option value="scheduled">Scheduled</option><option value="cancelled">Cancelled</option><option value="removed">Removed</option></select>
      </SearchBar>
      <DataTable head={["Event", "Organiser", "Date", "Sold", "Gross", "Status", ""]} rows={rows.map((e) => [
        <Link key="t" href={`/event/${e.slug}`} target="_blank" className="font-medium hover:underline">{e.title}{e.is_featured ? <Badge tone="accent" className="ml-2">Featured</Badge> : null}</Link>,
        e.organiser, `${formatEventDate(e.starts_at, e.timezone)}${e.city ? ` · ${e.city}` : ""}`, `${e.sold} / ${e.total}`, amount(e.gross, e.currency),
        <Badge key="s" tone={e.status === "published" ? "success" : e.status === "removed" || e.status === "cancelled" ? "danger" : "neutral"} className="capitalize">{e.status}</Badge>,
        canModerate ? <EventModeration key="m" id={e.id} status={e.status} featured={e.is_featured} /> : null,
      ])} />
    </div>
  );
}
