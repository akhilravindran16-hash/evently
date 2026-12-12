import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "@/lib/db";
import { reserveBooking } from "@/lib/booking/engine";
import { deleteAccount } from "@/lib/account";
import { expireHolds } from "@/lib/jobs";
import { resolveFeeRule } from "@/lib/fees/resolve";
import { createEvent, createOrganiser, createUser, inventory, resetTestDatabase, uniq } from "./fixtures";

let organiserId: string;
beforeAll(async () => {
  resetTestDatabase();
  organiserId = await createOrganiser(await createUser(`owner-${uniq()}@example.com`), { payments: true });
});

describe("account deletion", () => {
  it("is blocked while the user holds tickets for an upcoming event, then anonymises once it has passed", async () => {
    const email = `del-${uniq()}@example.com`;
    const userId = await createUser(email);
    const { eventId, ticketTypeIds } = await createEvent(organiserId, { tickets: [{ name: "RSVP", price: 0, qty: 5 }] });
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], buyer: { email, fullName: "Del User" }, userId, idempotencyKey: uniq() });

    await expect(deleteAccount(userId)).rejects.toThrow(/upcoming events/);

    await sql`update events set starts_at = now() - interval '2 days', ends_at = now() - interval '1 day' where id = ${eventId}`;
    await deleteAccount(userId);

    const [b] = await sql<{ user_id: string | null; email: string; full_name: string }[]>`select user_id, email, full_name from bookings where id = ${r.bookingId}`;
    expect(b.user_id).toBeNull();
    expect(b.email).not.toBe(email);
    expect(b.full_name).toBe("Deleted user");
    const users = await sql`select 1 from auth.users where id = ${userId}`;
    expect(users.length).toBe(0);
  });

  it("is blocked for the owner of an active organiser", async () => {
    const owner = await createUser(`own-${uniq()}@example.com`);
    await createOrganiser(owner);
    await expect(deleteAccount(owner)).rejects.toThrow(/own an organiser/);
  });
});

describe("scheduled jobs", () => {
  it("releases expired holds back to inventory", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId, { tickets: [{ name: "GA", price: 2000, qty: 10 }] });
    const r = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 3 }], buyer: { email: `h-${uniq()}@example.com`, fullName: "Hold" }, userId: null, idempotencyKey: uniq() });
    expect((await inventory(ticketTypeIds[0])).held).toBe(3);
    await sql`update bookings set expires_at = now() - interval '1 minute' where id = ${r.bookingId}`;
    const res = await expireHolds();
    expect(res.expired).toBeGreaterThanOrEqual(1);
    expect((await inventory(ticketTypeIds[0])).held).toBe(0);
    const [b] = await sql<{ status: string }[]>`select status from bookings where id = ${r.bookingId}`;
    expect(b.status).toBe("expired");
  });
});

describe("fee versioning", () => {
  it("applies the newest version to new bookings and leaves earlier snapshots unchanged", async () => {
    const { eventId, ticketTypeIds } = await createEvent(organiserId, { tickets: [{ name: "GA", price: 2000, qty: 10 }] });
    const first = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], buyer: { email: `f-${uniq()}@example.com`, fullName: "Fee" }, userId: null, idempotencyKey: uniq() });
    const before = await resolveFeeRule(sql, { eventId, organiserId, country: "IE" });

    const [cfg] = await sql<{ id: string }[]>`insert into fee_configurations (name, scope, event_id) values ('Test override', 'event', ${eventId}) returning id`;
    await sql`insert into fee_versions (fee_configuration_id, version, percent_bps, fixed_cents, fee_bearer, tax_rate_bps, processing_percent_bps, processing_fixed_cents, notes)
              values (${cfg.id}, 1, 1000, 0, 'customer', 0, 0, 0, 'v1'), (${cfg.id}, 2, 200, 0, 'customer', 0, 0, 0, 'v2')`;
    const after = await resolveFeeRule(sql, { eventId, organiserId, country: "IE" });
    expect(after.scope).toBe("event");
    expect(after.percentBps).toBe(200);

    const second = await reserveBooking({ eventId, items: [{ ticketTypeId: ticketTypeIds[0], quantity: 1 }], buyer: { email: `f-${uniq()}@example.com`, fullName: "Fee" }, userId: null, idempotencyKey: uniq() });
    const rows = await sql<{ id: string; fee_snapshot: { rule: { percentBps: number }; customerFeeCents: number } }[]>`select id, fee_snapshot from bookings where id in (${first.bookingId}, ${second.bookingId})`;
    const snap = Object.fromEntries(rows.map((r) => [r.id, r.fee_snapshot]));
    expect(snap[first.bookingId].rule.percentBps).toBe(before.percentBps);
    expect(snap[second.bookingId].rule.percentBps).toBe(200);
    expect(snap[second.bookingId].customerFeeCents).toBe(40);
  });
});
