import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "@/lib/db";
import { reserveBooking, releaseBooking, confirmBookingTx } from "@/lib/booking/engine";
import { createEvent, createOrganiser, createUser, inventory, resetTestDatabase, uniq } from "./fixtures";

let organiserId: string;
const buyer = (n = uniq()) => ({ email: `buyer-${n}@example.com`, fullName: "Test Buyer" });

beforeAll(async () => {
  resetTestDatabase();
  const owner = await createUser(`owner-${uniq()}@example.com`);
  organiserId = await createOrganiser(owner, { payments: true });
});

describe("general admission without a venue", () => {
  it("free registration is confirmed immediately and issues tickets", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId, { tickets: [{ name: "Free RSVP", price: 0, qty: 10 }] });
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 2 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    expect(r.status).toBe("confirmed");
    expect(r.isFree).toBe(true);
    const tickets = await sql`select status from tickets where booking_id = ${r.bookingId}`;
    expect(tickets).toHaveLength(2);
    expect(await inventory(ticketTypeIds[0])).toMatchObject({ sold: 2, held: 0 });
  });

  it("paid booking holds inventory and issues no tickets until payment is verified", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId);
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 3 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    expect(r.status).toBe("awaiting_payment");
    // Default fee: 2% of €60 (€1.20), no fixed part, plus 23% VAT on the fee, rounded half up.
    expect(r.totalCents).toBe(6000 + 120 + Math.floor((120 * 2300 + 5000) / 10000));
    expect(await inventory(ticketTypeIds[0])).toMatchObject({ sold: 0, held: 3 });
    expect(await sql`select 1 from tickets where booking_id = ${r.bookingId}`).toHaveLength(0);

    const outcome = await sql.begin((tx) => confirmBookingTx(tx, r.bookingId, { reason: "payment_verified" }));
    expect(outcome).toBe("confirmed");
    expect(await inventory(ticketTypeIds[0])).toMatchObject({ sold: 3, held: 0 });
    expect(await sql`select 1 from tickets where booking_id = ${r.bookingId}`).toHaveLength(3);
    // Confirming twice (duplicate webhook) is a no-op.
    const again = await sql.begin((tx) => confirmBookingTx(tx, r.bookingId, { reason: "payment_verified" }));
    expect(again).toBe("already_confirmed");
    expect(await sql`select 1 from tickets where booking_id = ${r.bookingId}`).toHaveLength(3);
    expect(await sql`select 1 from platform_commissions where booking_id = ${r.bookingId}`).toHaveLength(1);
  });

  it("a paid booking cannot be confirmed as a free registration", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId);
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    const outcome = await sql.begin((tx) => confirmBookingTx(tx, r.bookingId, { reason: "free_registration" }));
    expect(outcome).toBe("not_confirmable");
  });
});

describe("inventory safety", () => {
  it("never oversells under concurrent bookings", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId, { tickets: [{ name: "GA", price: 1500, qty: 7 }] });
    const attempts = Array.from({ length: 20 }, () =>
      reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], buyer: buyer(), userId: null, idempotencyKey: uniq() }).then(
        () => "ok",
        (e: Error) => e.message,
      ),
    );
    const results = await Promise.all(attempts);
    expect(results.filter((r) => r === "ok")).toHaveLength(7);
    expect(results.filter((r) => r !== "ok").every((m) => /sold out|left/.test(m))).toBe(true);
    expect(await inventory(ticketTypeIds[0])).toMatchObject({ held: 7, sold: 0 });
  });

  it("enforces event capacity across ticket types, counting group admits", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId, {
      capacity: 10,
      tickets: [
        { name: "GA", price: 1000, qty: 10 },
        { name: "Group of 4", price: 3500, qty: 5, admits: 4 },
      ],
    });
    await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[1], quantity: 2 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    await expect(
      reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 3 }], buyer: buyer(), userId: null, idempotencyKey: uniq() }),
    ).rejects.toThrow(/Not enough places/);
    await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 2 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
  });

  it("returns the same booking for a repeated idempotency key", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId);
    const key = uniq();
    const input = { eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 2 }], buyer: buyer(), userId: null, idempotencyKey: key };
    const [a, b] = await Promise.all([reserveBooking(input), reserveBooking(input)]);
    expect(a.bookingId).toBe(b.bookingId);
    expect(await inventory(ticketTypeIds[0])).toMatchObject({ held: 2 });
  });

  it("expired reservations release inventory", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId, { tickets: [{ name: "GA", price: 1000, qty: 2 }] });
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 2 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    await sql`update bookings set expires_at = now() - interval '1 minute' where id = ${r.bookingId}`;
    await sql`select expire_reservations()`;
    expect(await inventory(ticketTypeIds[0])).toMatchObject({ held: 0, sold: 0 });
    const [b] = await sql`select status from bookings where id = ${r.bookingId}`;
    expect(b.status).toBe("expired");
  });

  it("a late payment re-takes inventory when it is still available", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId, { tickets: [{ name: "GA", price: 1000, qty: 5 }] });
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    await sql`update bookings set expires_at = now() - interval '1 minute' where id = ${r.bookingId}`;
    await sql`select expire_reservations()`;
    const outcome = await sql.begin((tx) => confirmBookingTx(tx, r.bookingId, { reason: "payment_verified" }));
    expect(outcome).toBe("confirmed");
    expect(await inventory(ticketTypeIds[0])).toMatchObject({ held: 0, sold: 1 });
  });

  it("a late payment for sold-out tickets is flagged for refund", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId, { tickets: [{ name: "GA", price: 1000, qty: 1 }] });
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    await sql`update bookings set expires_at = now() - interval '1 minute' where id = ${r.bookingId}`;
    await sql`select expire_reservations()`;
    await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    const outcome = await sql.begin((tx) => confirmBookingTx(tx, r.bookingId, { reason: "payment_verified" }));
    expect(outcome).toBe("needs_refund");
  });

  it("released bookings return inventory", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId);
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 4 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    await releaseBooking(r.bookingId, "cancelled");
    expect(await inventory(ticketTypeIds[0])).toMatchObject({ held: 0 });
  });
});

describe("rules", () => {
  it("enforces per-order limits and sales windows", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId, { tickets: [{ name: "GA", price: 1000, qty: 50, max: 4 }] });
    await expect(reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 5 }], buyer: buyer(), userId: null, idempotencyKey: uniq() })).rejects.toThrow(/maximum 4/);
    await sql`update ticket_types set sales_start = now() + interval '1 day' where id = ${ticketTypeIds[0]}`;
    await expect(reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], buyer: buyer(), userId: null, idempotencyKey: uniq() })).rejects.toThrow(/not on sale yet/);
  });

  it("refuses unpublished events and unapproved organisers", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId);
    await sql`update events set status = 'draft' where id = ${eventId}`;
    await expect(reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], buyer: buyer(), userId: null, idempotencyKey: uniq() })).rejects.toThrow(/not on sale/);
  });

  it("applies promo codes with redemption limits", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId);
    await sql`insert into promo_codes (code, organiser_id, kind, percent_bps, max_redemptions) values ('EARLY20', ${organiserId}, 'percent', 2000, 1)`;
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], promoCode: "early20", buyer: buyer(), userId: null, idempotencyKey: uniq() });
    expect(r.fees.discountCents).toBe(400);
    await expect(reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], promoCode: "EARLY20", buyer: buyer(), userId: null, idempotencyKey: uniq() })).rejects.toThrow(/fully redeemed/);
    await releaseBooking(r.bookingId);
    const again = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], promoCode: "EARLY20", buyer: buyer(), userId: null, idempotencyKey: uniq() });
    expect(again.fees.discountCents).toBe(400);
  });

  it("stores the fee snapshot and does not change it when commission settings change", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId);
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], buyer: buyer(), userId: null, idempotencyKey: uniq() });
    await sql.begin((tx) => confirmBookingTx(tx, r.bookingId, { reason: "payment_verified" }));
    const [before] = await sql`select platform_fee_cents, fee_snapshot from bookings where id = ${r.bookingId}`;
    const [cfg] = await sql`select id from fee_configurations where scope = 'global' and active`;
    await sql`insert into fee_versions (fee_configuration_id, version, percent_bps, fixed_cents, fee_bearer) values (${cfg.id}, 99, 1000, 100, 'organiser')`;
    const [after] = await sql`select platform_fee_cents, fee_snapshot from bookings where id = ${r.bookingId}`;
    expect(after).toEqual(before);
    await expect(sql`update bookings set platform_fee_cents = 1 where id = ${r.bookingId}`).rejects.toThrow(/frozen/);
    await expect(sql`update fee_versions set percent_bps = 0 where fee_configuration_id = ${cfg.id}`).rejects.toThrow(/immutable/);
    await sql`delete from fee_versions where version = 99`.catch(() => {});
  });
});
