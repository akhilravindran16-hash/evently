import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { ownedEvent, type EventRow } from "@/lib/organiser/events";
import { listLayouts } from "@/lib/organiser/seating";
import { money } from "@/lib/format";
import { SeatingBuilder } from "@/components/organiser/seating-builder";

export const metadata: Metadata = { title: "Seating" };

export default async function SeatingPage({ params }: PageProps<"/organiser/events/[id]/seating">) {
  const { organiserId } = await requireOrganiser(["owner", "admin", "staff"]);
  const { id } = await params;
  let e: EventRow;
  try { e = await ownedEvent(sql, id, organiserId); } catch (err) { if (err instanceof UserError) notFound(); throw err; }
  const [tiers, saved, [state]] = await Promise.all([
    sql<{ id: string; name: string; price_cents: number; sold: number }[]>`
      select t.id, t.name, t.price_cents, i.sold from ticket_types t join ticket_inventory i on i.ticket_type_id = t.id where t.event_id = ${id} and t.active order by t.sort`,
    listLayouts(organiserId),
    sql<{ booked: number; mapped: number }[]>`
      select ((select count(*) from seats where event_id = ${id} and status in ('held', 'sold'))
            + (select count(*) from tables where event_id = ${id} and status in ('held', 'sold'))
            + (select count(*) from tickets where event_id = ${id} and (seat_id is not null or table_id is not null))
            + (select count(*) from booking_items bi join bookings b on b.id = bi.booking_id where b.event_id = ${id} and bi.table_id is not null))::int as booked,
             ((select count(*) from seats where event_id = ${id}) + (select count(*) from tables where event_id = ${id}))::int as mapped`,
  ]);
  const mode = e.seating_mode === "tables" ? "reserved" : e.seating_mode;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div>
        <Link href={`/organiser/events/${id}`} className="text-sm text-muted hover:text-fg">← {e.title}</Link>
        <h1 className="text-[28px] font-semibold tracking-tight">Seating</h1>
        <p className="mt-1 max-w-2xl text-muted">Choose general admission, reserved seating or a mix. Build sections of rows and seats, tables and standing areas, and link each to a ticket price.</p>
      </div>
      {tiers.length === 0 ? (
        <p className="rounded-card border border-edge bg-surface p-5 text-muted">Add your tickets first, then come back to put them on the map. <Link className="text-accent" href={`/organiser/events/${id}/edit?step=5`}>Add tickets</Link></p>
      ) : (
        <section className="rounded-card border border-edge bg-surface p-5 md:p-7">
          <SeatingBuilder eventId={id} initial={e.seating_layout} initialMode={mode} locked={state.booked > 0}
            legacy={!e.seating_layout && state.mapped > 0}
            tiers={tiers.map((t) => ({ id: t.id, name: t.name, price: t.price_cents === 0 ? "Free" : money(t.price_cents, e.currency), sold: t.sold }))}
            saved={saved} />
        </section>
      )}
    </div>
  );
}
