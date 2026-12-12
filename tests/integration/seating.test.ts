import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "@/lib/db";
import { reserveBooking, confirmBookingTx } from "@/lib/booking/engine";
import { getSeatMap } from "@/lib/queries/events";
import { createEvent, createOrganiser, createUser, inventory, resetTestDatabase, uniq } from "./fixtures";

let organiserId: string;
const buyer = () => ({ email: `seat-${uniq()}@example.com`, fullName: "Seat Buyer" });

beforeAll(async () => {
  resetTestDatabase();
  organiserId = await createOrganiser(await createUser(`owner-${uniq()}@example.com`), { payments: true });
});

/** A reserved-seating event: one tier, rows A and B with 3 seats each. */
async function seatedEvent(price = 3000) {
  const ev = await createEvent(organiserId, { tickets: [{ name: "Stalls", price, qty: 6 }] });
  await sql`update events set seating_mode = 'reserved' where id = ${ev.eventId}`;
  const [sec] = await sql<{ id: string }[]>`insert into seat_sections (event_id, name) values (${ev.eventId}, 'Stalls') returning id`;
  const seats: string[] = [];
  for (const row of ["A", "B"]) for (let n = 1; n <= 3; n++) {
    const [s] = await sql<{ id: string }[]>`insert into seats (event_id, section_id, ticket_type_id, row_label, seat_number, x, y)
      values (${ev.eventId}, ${sec.id}, ${ev.ticketTypeIds[0]}, ${row}, ${n}, ${n * 30}, ${row === "A" ? 0 : 30}) returning id`;
    seats.push(s.id);
  }
  return { ...ev, seats };
}

describe("reserved seating", () => {
  it("requires one picked seat per ticket", async () => {
    const { eventId, ticketTypeIds, seats } = await seatedEvent();
    await expect(reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 2 }], buyer: buyer(), userId: null, idempotencyKey: uniq() })).rejects.toThrow(/seat/i);
    await expect(reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 2, seatIds: [seats[0]] }], buyer: buyer(), userId: null, idempotencyKey: uniq() })).rejects.toThrow(/seat/i);
    expect(await inventory(ticketTypeIds[0])).toMatchObject({ held: 0, sold: 0 });
  });

  it("holds seats, then sells them and puts them on the tickets after payment", async () => {
    const { eventId, ticketTypeIds, seats } = await seatedEvent();
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 2, seatIds: [seats[0], seats[1]] }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    expect(r.status).toBe("awaiting_payment");
    expect((await getSeatMap(eventId)).seats.filter((s) => s.state !== "available").map((s) => s.id).sort()).toEqual([seats[0], seats[1]].sort());
    await sql.begin((tx) => confirmBookingTx(tx, r.bookingId, { reason: "payment_verified" }));
    const tickets = await sql<{ seat_id: string }[]>`select seat_id from tickets where booking_id = ${r.bookingId}`;
    expect(tickets.map((t) => t.seat_id).sort()).toEqual([seats[0], seats[1]].sort());
    const sold = await sql`select 1 from seats where id in ${sql([seats[0], seats[1]])} and status = 'sold'`;
    expect(sold).toHaveLength(2);
  });

  it("never sells the same seat twice, even under concurrent bookings", async () => {
    const { eventId, ticketTypeIds, seats } = await seatedEvent();
    const attempts = await Promise.allSettled(Array.from({ length: 5 }, () =>
      reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1, seatIds: [seats[2]] }], buyer: buyer(), userId: null, idempotencyKey: uniq() })));
    expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
    expect(await inventory(ticketTypeIds[0])).toMatchObject({ held: 1 });
  });

  it("frees seats when the hold expires, and shows lapsed holds as available straight away", async () => {
    const { eventId, ticketTypeIds, seats } = await seatedEvent();
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1, seatIds: [seats[3]] }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    await sql`update bookings set expires_at = now() - interval '1 minute' where id = ${r.bookingId}`;
    expect((await getSeatMap(eventId)).seats.find((s) => s.id === seats[3])?.state).toBe("available");
    // The next booking for that seat succeeds: expired holds are cleared first.
    const again = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1, seatIds: [seats[3]] }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    expect(again.status).toBe("awaiting_payment");
  });

  it("free seated registrations confirm at once with the seats on the tickets", async () => {
    const { eventId, ticketTypeIds, seats } = await seatedEvent(0);
    await sql`update ticket_types set kind = 'free' where id = ${ticketTypeIds[0]}`;
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1, seatIds: [seats[5]] }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    expect(r.status).toBe("confirmed");
    const [t] = await sql<{ seat_id: string }[]>`select seat_id from tickets where booking_id = ${r.bookingId}`;
    expect(t.seat_id).toBe(seats[5]);
  });
});
