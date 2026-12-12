import { z } from "zod";
import { sql, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { generate, type LayoutSpec } from "@/lib/seating/layout";
import { ownedEvent } from "./events";

const key = z.string().regex(/^[a-z0-9]{1,24}$/i);
const tier = z.string().uuid().nullable();
const name = z.string().trim().min(1, "Name each section.").max(60);
const seatKeys = z.array(z.string().regex(/^[A-Z]{1,3}:\d{1,3}$/)).max(2000);
export const layoutSchema = z.object({
  version: z.literal(1),
  sections: z.array(z.discriminatedUnion("kind", [
    z.object({
      key, name, tier, kind: z.literal("seated"),
      rows: z.number().int().min(1).max(60), seatsPerRow: z.number().int().min(1).max(120), growth: z.number().min(-4).max(4),
      startRow: z.string().regex(/^[A-Z]$/), aisles: z.array(z.number().int().min(1).max(119)).max(6), curve: z.number().min(0).max(1),
      accessible: seatKeys, blocked: seatKeys,
    }),
    z.object({ key, name, tier, kind: z.literal("standing"), capacity: z.number().int().min(1).max(100_000) }),
    z.object({ key, name, tier, kind: z.literal("tables"), tables: z.number().int().min(1).max(200), seatsPerTable: z.number().int().min(1).max(20) }),
  ])).max(30),
});

export function parseLayout(input: unknown): LayoutSpec {
  const p = layoutSchema.safeParse(input);
  if (!p.success) throw new UserError(p.error.issues[0]?.message ?? "That seat map isn't valid.", "invalid_layout", 400);
  const g = generate(p.data);
  if (g.seats.length > 20_000) throw new UserError("Seat maps can hold up to 20,000 seats.", "too_big", 400);
  return p.data;
}

/** "general_admission" when nothing is drawn, "reserved" when everything is, otherwise "mixed". */
export function modeFor(spec: LayoutSpec) {
  const placed = spec.sections.some((s) => s.kind !== "standing");
  const standing = spec.sections.some((s) => s.kind === "standing");
  return !placed ? "general_admission" : standing ? "mixed" : "reserved";
}

/**
 * Inventory for tiers on the seat map follows the map: one ticket per bookable seat,
 * one per table seat, and a standing area's capacity. Never drops below what's sold or held.
 */
export async function syncMapInventory(tx: Tx, eventId: string) {
  await tx`
    with counts as (
      select ticket_type_id as t, count(*) filter (where status <> 'blocked')::int as n from seats where event_id = ${eventId} and ticket_type_id is not null group by 1
      union all select ticket_type_id, sum(seats)::int from tables where event_id = ${eventId} and ticket_type_id is not null group by 1
      union all select ticket_type_id, sum(capacity)::int from seat_sections where event_id = ${eventId} and kind = 'standing' and ticket_type_id is not null group by 1
    ), totals as (select t, sum(n)::int as n from counts group by t)
    update ticket_inventory i set total = greatest(totals.n, i.sold + i.held), updated_at = now()
    from totals where i.ticket_type_id = totals.t`;
  // Table tiers sell whole tables, so an order must be allowed to hold a full table.
  await tx`
    update ticket_types tt set max_per_order = greatest(tt.max_per_order, x.m), min_per_order = least(tt.min_per_order, x.lo)
    from (select ticket_type_id, max(seats) as m, min(seats) as lo from tables where event_id = ${eventId} and ticket_type_id is not null group by 1) x
    where tt.id = x.ticket_type_id`;
}

/** Replace the event's seat map with the layout. Refused once any seat or table is held or sold. */
export async function applyLayout(eventId: string, organiserId: string, userId: string, spec: LayoutSpec) {
  return sql.begin(async (tx) => {
    const e = await ownedEvent(tx, eventId, organiserId, true);
    if (["cancelled", "removed", "completed"].includes(e.status)) throw new UserError("This event can no longer be edited.", "locked", 409);
    const [busy] = await tx<{ n: number }[]>`
      select ((select count(*) from seats where event_id = ${eventId} and status in ('held', 'sold'))
            + (select count(*) from tables where event_id = ${eventId} and status in ('held', 'sold'))
            + (select count(*) from tickets where event_id = ${eventId} and (seat_id is not null or table_id is not null))
            + (select count(*) from booking_items bi join bookings b on b.id = bi.booking_id where b.event_id = ${eventId} and bi.table_id is not null))::int as n`;
    if (busy.n > 0) throw new UserError("Seats on this map are already booked, so the layout is locked. You can still change prices on the Tickets step.", "map_locked", 409);
    const tiers = new Set((await tx<{ id: string }[]>`select id from ticket_types where event_id = ${eventId} and active`).map((r) => r.id));
    for (const s of spec.sections) if (s.tier && !tiers.has(s.tier)) throw new UserError(`"${s.name}" is linked to a ticket that no longer exists.`, "bad_tier", 400);
    // Seated and table tiers can't also be standing tiers: one way to choose per ticket.
    const placedTiers = new Set(spec.sections.filter((s) => s.kind !== "standing" && s.tier).map((s) => s.tier));
    for (const s of spec.sections) if (s.kind === "standing" && s.tier && placedTiers.has(s.tier)) throw new UserError(`"${s.name}" uses a ticket that's already on seats or tables. Give standing areas their own ticket.`, "tier_clash", 400);
    const kindOf = new Map<string, string>();
    for (const s of spec.sections) if (s.tier && s.kind !== "standing") {
      if (kindOf.has(s.tier) && kindOf.get(s.tier) !== s.kind) throw new UserError("A ticket can be for seats or for tables, not both.", "tier_clash", 400);
      kindOf.set(s.tier, s.kind);
    }

    const g = generate(spec);
    await tx`delete from seats where event_id = ${eventId}`;
    await tx`delete from tables where event_id = ${eventId}`;
    await tx`delete from seat_sections where event_id = ${eventId}`;
    const ids = new Map<string, string>();
    for (const [i, s] of spec.sections.entries()) {
      const a = g.areas.find((x) => x.section === s.key)!;
      const [row] = await tx<{ id: string }[]>`
        insert into seat_sections (event_id, name, kind, sort, ticket_type_id, capacity, x, y, w, h)
        values (${eventId}, ${s.name}, ${s.kind}, ${i}, ${s.tier}, ${a.capacity}, ${Math.round(a.x)}, ${Math.round(a.y)}, ${Math.round(a.w)}, ${Math.round(a.h)}) returning id`;
      ids.set(s.key, row.id);
    }
    for (let i = 0; i < g.seats.length; i += 1000) {
      const chunk = g.seats.slice(i, i + 1000).map((s) => ({
        event_id: eventId, section_id: ids.get(s.section)!, ticket_type_id: s.tier, row_label: s.row, seat_number: s.number,
        x: s.x, y: s.y, status: s.blocked ? "blocked" : "available", accessible: s.accessible,
      }));
      await tx`insert into seats ${tx(chunk)}`;
    }
    if (g.tables.length) {
      // Table labels run across every table section, so they are unique per event.
      const rows = g.tables.map((t) => ({ event_id: eventId, section_id: ids.get(t.section)!, ticket_type_id: t.tier, label: t.label, seats: t.seats, x: t.x, y: t.y }));
      await tx`insert into tables ${tx(rows)}`;
    }
    const mode = modeFor(spec);
    await tx`update events set seating_layout = ${tx.json(spec as never)}, seating_mode = ${mode},
             capacity = case when capacity is null then null else greatest(capacity, ${g.capacity}) end where id = ${eventId}`;
    await syncMapInventory(tx, eventId);
    await audit(tx, { actorId: userId, action: "event.seating_saved", entityType: "event", entityId: eventId, after: { mode, seats: g.seats.length, tables: g.tables.length, capacity: g.capacity } });
    return { mode, seats: g.seats.length, tables: g.tables.length, capacity: g.capacity };
  });
}

/** Switch an event back to general admission: removes an unbooked map. */
export async function clearLayout(eventId: string, organiserId: string, userId: string) {
  return applyLayout(eventId, organiserId, userId, { version: 1, sections: [] });
}

/** Save the layout for reuse at other events. Ticket links are dropped: they belong to one event. */
export async function saveReusableLayout(organiserId: string, userId: string, layoutName: string, spec: LayoutSpec) {
  const nm = layoutName.trim().slice(0, 80);
  if (!nm) throw new UserError("Name the layout.", "name", 400);
  const clean: LayoutSpec = { version: 1, sections: spec.sections.map((s) => ({ ...s, tier: null })) };
  const capacity = generate(clean).capacity;
  await sql`
    insert into seating_layouts (organiser_id, name, layout, capacity, created_by) values (${organiserId}, ${nm}, ${sql.json(clean as never)}, ${capacity}, ${userId})
    on conflict (organiser_id, name) do update set layout = excluded.layout, capacity = excluded.capacity`;
  await audit(sql, { actorId: userId, action: "seating_layout.saved", entityType: "organiser", entityId: organiserId, after: { name: nm, capacity } });
}

export async function listLayouts(organiserId: string) {
  return sql<{ id: string; name: string; capacity: number; layout: LayoutSpec }[]>`
    select id, name, capacity, layout from seating_layouts where organiser_id = ${organiserId} order by created_at desc limit 50`;
}
