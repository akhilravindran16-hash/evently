import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "@/lib/db";
import { reserveBooking, confirmBookingTx, releaseBooking } from "@/lib/booking/engine";
import { getSeatMap } from "@/lib/queries/events";
import { applyLayout, parseLayout, saveReusableLayout, listLayouts } from "@/lib/organiser/seating";
import { saveTickets } from "@/lib/organiser/events";
import { generate, rowLabels, type LayoutSpec } from "@/lib/seating/layout";
import { createEvent, createOrganiser, createUser, inventory, resetTestDatabase, uniq } from "./fixtures";

let organiserId: string, ownerId: string;
const buyer = () => ({ email: `mix-${uniq()}@example.com`, fullName: "Mixed Buyer" });

beforeAll(async () => {
  resetTestDatabase();
  ownerId = await createUser(`owner-${uniq()}@example.com`);
  organiserId = await createOrganiser(ownerId, { payments: true });
});

/** Stalls (2 rows of 4, one accessible, one blocked), a standing pit and 2 tables of 4. */
async function mixedEvent() {
  const ev = await createEvent(organiserId, { tickets: [{ name: "Stalls", price: 4000, qty: 1 }, { name: "Standing", price: 2500, qty: 1 }, { name: "Table seat", price: 6000, qty: 1, max: 4 }] });
  const [stalls, standing, table] = ev.ticketTypeIds;
  const spec: LayoutSpec = parseLayout({ version: 1, sections: [
    { key: "pit", name: "Pit", kind: "standing", tier: standing, capacity: 50 },
    { key: "st", name: "Stalls", kind: "seated", tier: stalls, rows: 2, seatsPerRow: 4, growth: 0, startRow: "A", aisles: [], curve: 0, accessible: ["A:1"], blocked: ["B:4"] },
    { key: "tb", name: "Tables", kind: "tables", tier: table, tables: 2, seatsPerTable: 4 },
  ] });
  const res = await applyLayout(ev.eventId, organiserId, ownerId, spec);
  return { ...ev, stalls, standing, table, res };
}

describe("seat map generator", () => {
  it("labels rows without I or O and counts capacity", () => {
    expect(rowLabels("G", 4)).toEqual(["G", "H", "J", "K"]);
    const g = generate({ version: 1, sections: [
      { key: "a", name: "A", kind: "seated", tier: null, rows: 3, seatsPerRow: 10, growth: 1, startRow: "A", aisles: [5], curve: 0.3, accessible: [], blocked: ["A:1"] },
      { key: "b", name: "B", kind: "tables", tier: null, tables: 3, seatsPerTable: 6 },
    ] });
    expect(g.seats).toHaveLength(10 + 11 + 12);
    expect(g.tables.map((t) => t.label)).toEqual(["1", "2", "3"]);
    expect(g.capacity).toBe(32 + 18);
  });

  it("rejects invalid layouts", () => {
    expect(() => parseLayout({ version: 1, sections: [{ key: "x", name: "", kind: "standing", tier: null, capacity: 10 }] })).toThrow();
  });
});

describe("mixed seating and tables", () => {
  it("builds the map and sets inventory from it", async () => {
    const { eventId, stalls, standing, table, res } = await mixedEvent();
    expect(res.mode).toBe("mixed");
    expect(await inventory(stalls)).toMatchObject({ total: 7 }); // 8 seats, one blocked
    expect(await inventory(standing)).toMatchObject({ total: 50 });
    expect(await inventory(table)).toMatchObject({ total: 8 });
    const map = await getSeatMap(eventId);
    expect(map.seats.find((s) => s.row === "A" && s.number === 1)?.accessible).toBe(true);
    expect(map.seats.find((s) => s.row === "B" && s.number === 4)?.state).toBe("blocked");
    expect(map.tables).toHaveLength(2);
    expect(map.sections.find((s) => s.kind === "standing")?.capacity).toBe(50);
  });

  it("books standing without a seat map, seats with seats, and a whole table", async () => {
    const { eventId, stalls, standing, table } = await mixedEvent();
    const map = await getSeatMap(eventId);
    // Standing needs no seats.
    const a = await reserveBooking({ eventId, items: [{ ticketTypeId: standing, quantity: 3 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    expect(a.status).toBe("awaiting_payment");
    // Seated tiers still need their seats.
    await expect(reserveBooking({ eventId, items: [{ ticketTypeId: stalls, quantity: 1 }], buyer: buyer(), userId: null, idempotencyKey: uniq() })).rejects.toThrow(/seat/i);
    // Blocked seats can't be booked.
    const blocked = map.seats.find((s) => s.state === "blocked")!;
    await expect(reserveBooking({ eventId, items: [{ ticketTypeId: stalls, quantity: 1, seatIds: [blocked.id] }], buyer: buyer(), userId: null, idempotencyKey: uniq() })).rejects.toThrow(/taken/i);
    // Tables need a table, booked whole.
    await expect(reserveBooking({ eventId, items: [{ ticketTypeId: table, quantity: 4 }], buyer: buyer(), userId: null, idempotencyKey: uniq() })).rejects.toThrow(/table/i);
    await expect(reserveBooking({ eventId, items: [{ ticketTypeId: table, quantity: 2, tableId: map.tables[0].id }], buyer: buyer(), userId: null, idempotencyKey: uniq() })).rejects.toThrow(/seats 4/i);
    const b = await reserveBooking({ eventId, items: [{ ticketTypeId: table, quantity: 4, tableId: map.tables[0].id }, { ticketTypeId: stalls, quantity: 1, seatIds: [map.seats[0].id] }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    await sql.begin((tx) => confirmBookingTx(tx, b.bookingId, { reason: "payment_verified" }));
    const tickets = await sql<{ table_id: string | null; seat_id: string | null }[]>`select table_id, seat_id from tickets where booking_id = ${b.bookingId}`;
    expect(tickets.filter((t) => t.table_id === map.tables[0].id)).toHaveLength(4);
    expect(tickets.filter((t) => t.seat_id === map.seats[0].id)).toHaveLength(1);
    const after = await getSeatMap(eventId);
    expect(after.tables.find((t) => t.id === map.tables[0].id)?.state).toBe("sold");
    // The same table can't be sold twice.
    await expect(reserveBooking({ eventId, items: [{ ticketTypeId: table, quantity: 4, tableId: map.tables[0].id }], buyer: buyer(), userId: null, idempotencyKey: uniq() })).rejects.toThrow(/table/i);
    // And the map is now locked.
    await expect(applyLayout(eventId, organiserId, ownerId, { version: 1, sections: [] })).rejects.toThrow(/locked/i);
  });

  it("keeps seat tiers' quantities tied to the map when tickets are saved", async () => {
    const { eventId, stalls, standing, table } = await mixedEvent();
    const types = await sql<{ id: string; name: string; price_cents: number }[]>`select id, name, price_cents from ticket_types where event_id = ${eventId} order by sort`;
    await saveTickets(eventId, organiserId, ownerId, types.map((t) => ({ id: t.id, name: t.name, description: "", kind: "standard" as const, priceCents: t.price_cents, quantity: 999, admits: 1, maxPerOrder: 10, visibility: "public" as const })));
    expect(await inventory(stalls)).toMatchObject({ total: 7 });
    expect(await inventory(standing)).toMatchObject({ total: 50 });
    expect(await inventory(table)).toMatchObject({ total: 8 });
  });

  it("refunds a seated booking paid after its hold expired instead of issuing seatless tickets", async () => {
    const { eventId, stalls } = await mixedEvent();
    const map = await getSeatMap(eventId);
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: stalls, quantity: 1, seatIds: [map.seats[1].id] }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    await releaseBooking(r.bookingId, "expired");
    const out = await sql.begin((tx) => confirmBookingTx(tx, r.bookingId, { reason: "payment_verified" }));
    expect(out).toBe("needs_refund");
    expect(await sql`select 1 from tickets where booking_id = ${r.bookingId}`).toHaveLength(0);
    expect(await inventory(stalls)).toMatchObject({ sold: 0, held: 0 });
  });

  it("general admission never needs a seat map", async () => {
    const ev = await createEvent(organiserId);
    const r = await reserveBooking({ eventId: ev.eventId, items: [{ ticketTypeId: ev.ticketTypeIds[0], quantity: 2 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    expect(r.status).toBe("awaiting_payment");
  });

  it("saves reusable layouts without event-specific ticket links", async () => {
    await saveReusableLayout(organiserId, ownerId, "Main hall", { version: 1, sections: [{ key: "x", name: "Floor", kind: "standing", tier: "00000000-0000-0000-0000-000000000000", capacity: 300 }] });
    const [l] = await listLayouts(organiserId);
    expect(l.name).toBe("Main hall");
    expect(l.capacity).toBe(300);
    expect(l.layout.sections[0].tier).toBeNull();
  });
});
