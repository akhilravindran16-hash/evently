import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "@/lib/db";
import { reserveBooking } from "@/lib/booking/engine";
import { checkInTicket } from "@/lib/tickets/checkin";
import { qrPayload, parseQrPayload } from "@/lib/tickets/qr";
import { createEvent, createOrganiser, createUser, resetTestDatabase, uniq } from "./fixtures";

let organiserId: string, scanner: string;
beforeAll(async () => {
  resetTestDatabase();
  scanner = await createUser(`scanner-${uniq()}@example.com`);
  organiserId = await createOrganiser(scanner);
});

async function freeTicket() {
  const { eventId, ticketTypeIds } = await createEvent(organiserId, { tickets: [{ name: "RSVP", price: 0, qty: 50 }] });
  const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], buyer: { email: `g-${uniq()}@example.com`, fullName: "Guest" }, userId: null, idempotencyKey: uniq() });
  const [t] = await sql<{ id: string; qr_secret: string; code: string }[]>`select id, qr_secret, code from tickets where booking_id = ${r.bookingId}`;
  return { eventId, ticket: t };
}

describe("QR tickets and check-in", () => {
  it("generates a signed, parseable QR payload", async () => {
    const { ticket } = await freeTicket();
    const p = qrPayload(ticket.id, ticket.qr_secret);
    expect(parseQrPayload(p)?.ticketId).toBe(ticket.id);
  });

  it("accepts a valid ticket once and rejects the duplicate scan", async () => {
    const { eventId, ticket } = await freeTicket();
    const payload = qrPayload(ticket.id, ticket.qr_secret);
    expect((await checkInTicket({ eventId, scannedBy: scanner, input: payload })).result).toBe("accepted");
    const second = await checkInTicket({ eventId, scannedBy: scanner, input: payload });
    expect(second.result).toBe("duplicate");
    const log = await sql`select result from check_ins where ticket_id = ${ticket.id} order by id`;
    expect(log.map((l) => l.result)).toEqual(["accepted", "duplicate"]);
  });

  it("lets exactly one of two simultaneous scans through", async () => {
    const { eventId, ticket } = await freeTicket();
    const payload = qrPayload(ticket.id, ticket.qr_secret);
    const results = await Promise.all([1, 2, 3, 4].map(() => checkInTicket({ eventId, scannedBy: scanner, input: payload })));
    expect(results.filter((r) => r.result === "accepted")).toHaveLength(1);
  });

  it("rejects forged signatures, wrong events and cancelled tickets", async () => {
    const { eventId, ticket } = await freeTicket();
    const forged = qrPayload(ticket.id, "not-the-secret");
    expect((await checkInTicket({ eventId, scannedBy: scanner, input: forged })).result).toBe("invalid");
    const other = await freeTicket();
    expect((await checkInTicket({ eventId: other.eventId, scannedBy: scanner, input: qrPayload(ticket.id, ticket.qr_secret) })).result).toBe("wrong_event");
    await sql`update tickets set status = 'refunded' where id = ${ticket.id}`;
    expect((await checkInTicket({ eventId, scannedBy: scanner, input: ticket.code })).result).toBe("not_valid");
  });

  it("accepts the printed ticket code as a fallback", async () => {
    const { eventId, ticket } = await freeTicket();
    expect((await checkInTicket({ eventId, scannedBy: scanner, input: ticket.code.toLowerCase() })).result).toBe("accepted");
  });

  it("invalidates the old QR when the secret is rotated (transfer)", async () => {
    const { eventId, ticket } = await freeTicket();
    const old = qrPayload(ticket.id, ticket.qr_secret);
    await sql`update tickets set qr_secret = 'rotated-secret' where id = ${ticket.id}`;
    expect((await checkInTicket({ eventId, scannedBy: scanner, input: old })).result).toBe("invalid");
  });
});
