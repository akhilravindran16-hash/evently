import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { amount, shortDay } from "@/lib/format";
import { Badge } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Tickets" };

const kinds: Record<string, string> = { general_admission: "General admission", early_bird: "Early bird", standard: "Standard", vip: "VIP", group: "Group", free: "Free" };

/** Every ticket tier across upcoming events: price, how it's sold and what's left. */
export default async function OrganiserTicketsPage() {
  const { organiserId } = await requireOrganiser(["owner", "admin", "staff"]);
  const rows = await sql<{ event_id: string; title: string; starts_at: Date; timezone: string; currency: string; id: string; name: string; kind: string; price_cents: number;
    total: number; sold: number; held: number; visibility: string; on_map: string | null; sales_end: Date | null }[]>`
    select e.id as event_id, e.title, e.starts_at, e.timezone, e.currency, t.id, t.name, t.kind, t.price_cents, i.total, i.sold, i.held, t.visibility, t.sales_end,
      case when exists (select 1 from tables x where x.ticket_type_id = t.id) then 'Tables'
           when exists (select 1 from seats x where x.ticket_type_id = t.id) then 'Reserved seats'
           when exists (select 1 from seat_sections x where x.ticket_type_id = t.id and x.kind = 'standing') then 'Standing area' end as on_map
    from ticket_types t join ticket_inventory i on i.ticket_type_id = t.id join events e on e.id = t.event_id
    where e.organiser_id = ${organiserId} and t.active and e.ends_at >= now() and e.status not in ('cancelled', 'removed')
    order by e.starts_at, t.sort`;
  const events = [...new Map(rows.map((r) => [r.event_id, r])).values()];
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-[28px] font-semibold tracking-tight">Tickets</h1><p className="mt-1 text-muted">Prices, quantities and what&apos;s left for every upcoming event.</p></div>
      </div>
      {events.length === 0 ? <EmptyState title="No upcoming tickets" body="Tickets for your upcoming events show up here." action={<LinkButton href="/organiser/events/new">Create event</LinkButton>} /> : events.map((e) => (
        <section key={e.event_id} className="overflow-hidden rounded-card border border-edge bg-surface">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-edge px-5 py-4">
            <div><p className="font-semibold">{e.title}</p><p className="text-sm text-muted">{shortDay(e.starts_at, e.timezone)}</p></div>
            <div className="flex gap-4 text-sm">
              <Link href={`/organiser/events/${e.event_id}/seating`} className="text-muted hover:text-fg">Seating</Link>
              <Link href={`/organiser/events/${e.event_id}/edit?step=5`} className="text-accent">Edit tickets</Link>
            </div>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] table-fixed text-left text-sm">
              <thead className="text-muted"><tr className="border-b border-edge"><th className="w-[34%] px-5 py-3 font-normal">Ticket</th><th className="w-[14%] font-normal">Price</th><th className="w-[20%] font-normal">Sold</th><th className="w-[16%] font-normal">Left</th><th className="pr-5 font-normal">Sold by</th></tr></thead>
              <tbody>
                {rows.filter((r) => r.event_id === e.event_id).map((t) => {
                  const left = Math.max(t.total - t.sold - t.held, 0);
                  const pct = t.total ? Math.round((t.sold / t.total) * 100) : 0;
                  return (
                    <tr key={t.id} className="border-b border-edge last:border-0">
                      <td className="px-5 py-3"><span className="font-medium">{t.name}</span><span className="block text-xs text-muted">{kinds[t.kind] ?? t.kind}{t.visibility !== "public" ? ` · ${t.visibility === "code_only" ? "access code" : "hidden"}` : ""}</span></td>
                      <td className="tabular-nums">{t.price_cents === 0 ? "Free" : amount(t.price_cents, t.currency)}</td>
                      <td className="tabular-nums">{t.sold} / {t.total}<span className="mt-1 block h-1 w-24 overflow-hidden rounded-full bg-raised"><span className="block h-full bg-accent" style={{ width: `${pct}%` }} /></span></td>
                      <td>{left === 0 ? <Badge tone="danger">Sold out</Badge> : <span className="tabular-nums">{left}{t.held ? <span className="text-xs text-muted"> · {t.held} in checkout</span> : null}</span>}</td>
                      <td className="pr-5 text-muted">{t.on_map ?? "Quantity"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
