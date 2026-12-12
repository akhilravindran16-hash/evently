import "server-only";
import { randomInt } from "node:crypto";
import { sql, type Db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { calculateFees, perTicketNetPrices, applyBps, type FeeBreakdown } from "@/lib/fees/engine";
import { resolveFeeRule } from "@/lib/fees/resolve";
import { humanCode, randomToken, sha256 } from "@/lib/security/crypto";
import { notify } from "@/lib/notifications";

export const RESERVATION_MINUTES = 15;

export interface ReserveInput {
  eventId: string;
  items: { ticketTypeId: string; quantity: number; seatIds?: string[]; tableId?: string }[];
  accessCode?: string | null;
  promoCode?: string | null;
  buyer: { email: string; fullName: string; phone?: string | null };
  userId: string | null;
  idempotencyKey: string;
  source?: Record<string, string>;
  ipHash?: string | null;
}

export interface ReserveResult {
  bookingId: string;
  reference: string;
  status: string;
  totalCents: number;
  currency: string;
  isFree: boolean;
  expiresAt: Date | null;
  guestToken: string | null; // only returned on creation; stored hashed
  fees: FeeBreakdown;
}

interface EventRow {
  id: string;
  organiser_id: string;
  status: string;
  starts_at: Date;
  ends_at: Date;
  capacity: number | null;
  currency: string;
  country: string;
  seating_mode: string;
  organiser_status: string;
}

interface TicketTypeRow {
  id: string;
  name: string;
  price_cents: number;
  admits: number;
  min_per_order: number;
  max_per_order: number;
  sales_start: Date | null;
  sales_end: Date | null;
  visibility: string;
  access_code: string | null;
  active: boolean;
  seat_section_id: string | null;
}

function newReference() {
  const digits = () => String(randomInt(0, 10000)).padStart(4, "0");
  return `TIV-${digits()}-${digits()}`;
}

/**
 * Reserve inventory for a booking inside one transaction. Inventory rows are
 * updated with guarded increments and a CHECK constraint, so concurrent
 * buyers can never oversell. Free orders are confirmed immediately; paid
 * orders hold inventory until payment is verified or the hold expires.
 */
export async function reserveBooking(input: ReserveInput): Promise<ReserveResult> {
  const email = input.buyer.email.trim().toLowerCase();
  const fullName = input.buyer.fullName.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("Enter a valid email address.");
  if (fullName.length < 2) throw new UserError("Enter the name for the booking.");
  const items = input.items.filter((i) => i.quantity > 0);
  if (items.length === 0) throw new UserError("Choose at least one ticket.");
  if (new Set(items.map((i) => i.ticketTypeId)).size !== items.length) throw new UserError("Duplicate ticket selection.");

  await sql`select expire_reservations()`;

  // Idempotent retry: same key returns the same booking.
  const [existing] = await sql<{ id: string }[]>`select id from bookings where idempotency_key = ${input.idempotencyKey}`;
  if (existing) return describeBooking(sql, existing.id);

  const guestToken = input.userId ? null : randomToken(24);

  try {
    return await sql.begin(async (tx) => {
      const [ev] = await tx<EventRow[]>`
        select e.id, e.organiser_id, e.status, e.starts_at, e.ends_at, e.capacity, e.currency, e.country, e.seating_mode,
               o.status as organiser_status
        from events e join organisers o on o.id = e.organiser_id
        where e.id = ${input.eventId}
        for update of e`;
      if (!ev || ev.status !== "published") throw new UserError("This event is not on sale.", "not_on_sale", 409);
      if (ev.organiser_status !== "approved") throw new UserError("This event is not on sale.", "not_on_sale", 409);
      if (ev.ends_at <= new Date()) throw new UserError("This event has ended.", "ended", 409);

      const types = await tx<TicketTypeRow[]>`
        select id, name, price_cents, admits, min_per_order, max_per_order, sales_start, sales_end, visibility, access_code, active, seat_section_id
        from ticket_types where event_id = ${ev.id} and id in ${tx(items.map((i) => i.ticketTypeId))}`;
      const byId = new Map(types.map((t) => [t.id, t]));
      const now = new Date();

      for (const item of items) {
        const t = byId.get(item.ticketTypeId);
        if (!t || !t.active) throw new UserError("That ticket type is no longer available.", "unavailable", 409);
        if (!Number.isInteger(item.quantity)) throw new UserError("Invalid quantity.");
        if (t.sales_start && t.sales_start > now) throw new UserError(`${t.name} tickets are not on sale yet.`, "not_started", 409);
        if (t.sales_end && t.sales_end <= now) throw new UserError(`${t.name} sales have ended.`, "sales_ended", 409);
        if (item.quantity < t.min_per_order) throw new UserError(`${t.name}: minimum ${t.min_per_order} per order.`);
        if (item.quantity > t.max_per_order) throw new UserError(`${t.name}: maximum ${t.max_per_order} per order.`);
        if (t.visibility === "code_only") {
          if (!input.accessCode || input.accessCode.trim().toLowerCase() !== (t.access_code ?? "").toLowerCase()) {
            throw new UserError(`${t.name} needs a valid access code.`, "access_code", 403);
          }
        }
      }

      // Guarded inventory increments: the WHERE clause and CHECK constraint prevent overselling.
      for (const item of items) {
        const t = byId.get(item.ticketTypeId)!;
        const updated = await tx`
          update ticket_inventory set held = held + ${item.quantity}, updated_at = now()
          where ticket_type_id = ${item.ticketTypeId} and sold + held + ${item.quantity} <= total
          returning ticket_type_id`;
        if (updated.length === 0) {
          const [inv] = await tx<{ left: number }[]>`select greatest(total - sold - held, 0)::int as left from ticket_inventory where ticket_type_id = ${item.ticketTypeId}`;
          const left = inv?.left ?? 0;
          throw new UserError(left === 0 ? `${t.name} is sold out.` : `Only ${left} ${t.name} left.`, "sold_out", 409);
        }
      }

      if (ev.capacity != null) {
        const [cap] = await tx<{ used: number }[]>`
          select coalesce(sum((i.sold + i.held) * t.admits), 0)::int as used
          from ticket_inventory i join ticket_types t on t.id = i.ticket_type_id where t.event_id = ${ev.id}`;
        if (cap.used > ev.capacity) throw new UserError("Not enough places left for this event.", "sold_out", 409);
      }

      const [{ id: bookingId }] = await tx<{ id: string }[]>`select gen_random_uuid() as id`;

      // Seat maps. General admission never needs one. On reserved and mixed events a
      // tier drawn as seats needs one seat per ticket, and a table tier books a whole
      // table (one table per line, quantity = the table's seats). Standing tiers on a
      // mixed event need neither.
      if (ev.seating_mode !== "general_admission") {
        const seatTiers = new Set((await tx<{ t: string }[]>`
          select distinct coalesce(ticket_type_id::text, '*') as t from seats where event_id = ${ev.id}`).map((r) => r.t));
        const tableTiers = new Set((await tx<{ t: string }[]>`
          select distinct coalesce(ticket_type_id::text, '*') as t from tables where event_id = ${ev.id}`).map((r) => r.t));
        for (const item of items) {
          if (tableTiers.has(item.ticketTypeId)) {
            if (!item.tableId) throw new UserError("Pick a table on the seat map first.", "seats_required");
          } else if (seatTiers.has(item.ticketTypeId) || (seatTiers.has("*") && ev.seating_mode === "reserved")) {
            if ((item.seatIds?.length ?? 0) !== item.quantity) throw new UserError("Pick your seats on the seat map first.", "seats_required");
          }
        }
        const all = items.flatMap((i) => i.seatIds ?? []);
        if (new Set(all).size !== all.length) throw new UserError("Each seat can only be picked once.");
        const tbl = items.flatMap((i) => (i.tableId ? [i.tableId] : []));
        if (new Set(tbl).size !== tbl.length) throw new UserError("Each table can only be picked once.");
      }

      for (const item of items) {
        if (item.seatIds?.length) {
          if (item.seatIds.length !== item.quantity) throw new UserError("Choose one seat per ticket.");
          const held = await tx`
            update seats set status = 'held', held_by_booking = ${bookingId}
            where id in ${tx(item.seatIds)} and event_id = ${ev.id} and status = 'available'
              and (ticket_type_id is null or ticket_type_id = ${item.ticketTypeId})
            returning id`;
          if (held.length !== item.seatIds.length) throw new UserError("One of those seats was just taken. Please choose again.", "seat_taken", 409);
        }
        if (item.tableId) {
          const held = await tx<{ seats: number }[]>`
            update tables set status = 'held', held_by_booking = ${bookingId}
            where id = ${item.tableId} and event_id = ${ev.id} and status = 'available'
              and (ticket_type_id is null or ticket_type_id = ${item.ticketTypeId})
            returning seats`;
          if (held.length !== 1) throw new UserError("That table was just booked. Please choose another.", "table_taken", 409);
          if (held[0].seats !== item.quantity) throw new UserError(`That table seats ${held[0].seats}. Tables are booked whole.`, "table_size");
        }
      }

      const lines = items.map((i) => {
        const t = byId.get(i.ticketTypeId)!;
        return { ticketTypeId: t.id, name: t.name, unitPriceCents: t.price_cents, quantity: i.quantity };
      });
      const subtotal = lines.reduce((a, l) => a + l.unitPriceCents * l.quantity, 0);

      // Promo code
      let promo: { id: string; discount: number } | null = null;
      if (input.promoCode?.trim()) {
        promo = await applyPromo(tx, { code: input.promoCode.trim(), eventId: ev.id, organiserId: ev.organiser_id, email, subtotal });
      }

      const rule = await resolveFeeRule(tx, { eventId: ev.id, organiserId: ev.organiser_id, country: ev.country });
      const fees = calculateFees({ currency: ev.currency, lines, discountCents: promo?.discount ?? 0, rule });

      const isFree = fees.totalCents === 0;
      const expiresAt = isFree ? null : new Date(Date.now() + RESERVATION_MINUTES * 60_000);
      let reference = newReference();
      for (let i = 0; i < 3; i++) {
        const [clash] = await tx`select 1 from bookings where reference = ${reference}`;
        if (!clash) break;
        reference = newReference();
      }

      await tx`
        insert into bookings (id, reference, event_id, organiser_id, user_id, email, full_name, phone, status, currency,
          subtotal_cents, discount_cents, platform_fee_cents, platform_fee_tax_cents, customer_fee_cents, total_cents,
          organiser_net_cents, platform_net_cents, processing_fee_estimate_cents, fee_version_id, fee_snapshot, promo_code_id,
          idempotency_key, guest_token_hash, expires_at, source, ip_hash)
        values (${bookingId}, ${reference}, ${ev.id}, ${ev.organiser_id}, ${input.userId}, ${email}, ${fullName}, ${input.buyer.phone ?? null},
          ${isFree ? "pending" : "awaiting_payment"}, ${ev.currency},
          ${fees.subtotalCents}, ${fees.discountCents}, ${fees.commissionCents}, ${fees.commissionTaxCents}, ${fees.customerFeeCents}, ${fees.totalCents},
          ${fees.organiserNetCents}, ${fees.platformNetCents}, ${fees.processingEstimateCents}, ${rule.feeVersionId}, ${tx.json(fees as never)}, ${promo?.id ?? null},
          ${input.idempotencyKey}, ${guestToken ? sha256(guestToken) : null}, ${expiresAt}, ${tx.json((input.source ?? {}) as never)}, ${input.ipHash ?? null})`;

      for (const [idx, l] of fees.lines.entries()) {
        const item = items[idx];
        await tx`
          insert into booking_items (booking_id, ticket_type_id, quantity, unit_price_cents, line_subtotal_cents, line_fee_cents, table_id)
          values (${bookingId}, ${l.ticketTypeId}, ${l.quantity}, ${l.unitPriceCents}, ${l.lineNetCents}, ${l.lineCommissionCents}, ${item.tableId ?? null})`;
      }
      if (promo) {
        await tx`insert into promo_redemptions (promo_code_id, booking_id, user_id, email, discount_cents)
                 values (${promo.id}, ${bookingId}, ${input.userId}, ${email}, ${promo.discount})`;
      }

      if (isFree) await confirmBookingTx(tx, bookingId, { reason: "free_registration" });
      await fraudChecks(tx, { bookingId, email, ipHash: input.ipHash ?? null, totalCents: fees.totalCents, tickets: fees.ticketCount });

      const result = await describeBooking(tx, bookingId);
      return { ...result, guestToken };
    });
  } catch (e) {
    // A concurrent retry with the same idempotency key won the race: return its booking.
    if ((e as { code?: string }).code === "23505" && String((e as Error).message).includes("idempotency_key")) {
      const [b] = await sql<{ id: string }[]>`select id from bookings where idempotency_key = ${input.idempotencyKey}`;
      if (b) return describeBooking(sql, b.id);
    }
    throw e;
  }
}

async function applyPromo(tx: Tx, p: { code: string; eventId: string; organiserId: string; email: string; subtotal: number }) {
  const [promo] = await tx<{ id: string; kind: string; percent_bps: number | null; amount_cents: number | null; per_customer_limit: number; max_redemptions: number | null }[]>`
    select id, kind, percent_bps, amount_cents, per_customer_limit, max_redemptions from promo_codes
    where code = ${p.code} and active
      and (event_id is null or event_id = ${p.eventId})
      and (organiser_id is null or organiser_id = ${p.organiserId})
      and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
    order by event_id nulls last, organiser_id nulls last limit 1
    for update`;
  if (!promo) throw new UserError("That promo code isn't valid for this event.", "promo_invalid");
  const [{ used }] = await tx<{ used: number }[]>`
    select count(*)::int as used from promo_redemptions where promo_code_id = ${promo.id} and email = ${p.email} and status <> 'released'`;
  if (used >= promo.per_customer_limit) throw new UserError("You've already used that promo code.", "promo_used");
  const ok = await tx`update promo_codes set redeemed_count = redeemed_count + 1
    where id = ${promo.id} and (max_redemptions is null or redeemed_count < max_redemptions) returning id`;
  if (ok.length === 0) throw new UserError("That promo code has been fully redeemed.", "promo_exhausted");
  const discount = promo.kind === "percent" ? applyBps(p.subtotal, promo.percent_bps ?? 0) : Math.min(promo.amount_cents ?? 0, p.subtotal);
  return { id: promo.id, discount };
}

async function fraudChecks(tx: Tx, c: { bookingId: string; email: string; ipHash: string | null; totalCents: number; tickets: number }) {
  const [recent] = await tx<{ n: number }[]>`
    select count(*)::int as n from bookings
    where (email = ${c.email} or (${c.ipHash}::text is not null and ip_hash = ${c.ipHash})) and created_at > now() - interval '10 minutes'`;
  if (recent.n > 8) {
    await tx`insert into fraud_alerts (kind, severity, booking_id, email, details)
             values ('booking_velocity', 'medium', ${c.bookingId}, ${c.email}, ${tx.json({ recentBookings: recent.n })})`;
  }
  if (c.totalCents >= 200000 || c.tickets >= 30) {
    await tx`insert into fraud_alerts (kind, severity, booking_id, email, details)
             values ('large_order', 'low', ${c.bookingId}, ${c.email}, ${tx.json({ totalCents: c.totalCents, tickets: c.tickets })})`;
  }
}

export async function describeBooking(db: Db, bookingId: string): Promise<ReserveResult> {
  const [b] = await db<{ id: string; reference: string; status: string; total_cents: number; currency: string; expires_at: Date | null; fee_snapshot: FeeBreakdown }[]>`
    select id, reference, status, total_cents, currency, expires_at, fee_snapshot from bookings where id = ${bookingId}`;
  return {
    bookingId: b.id,
    reference: b.reference,
    status: b.status,
    totalCents: b.total_cents,
    currency: b.currency,
    isFree: b.total_cents === 0,
    expiresAt: b.expires_at,
    guestToken: null,
    fees: b.fee_snapshot,
  };
}

export type ConfirmOutcome = "confirmed" | "already_confirmed" | "needs_refund" | "not_confirmable";

/**
 * Turn a booking into valid tickets. Only called for a free registration or
 * after the payment provider has verified payment server-side. Idempotent.
 */
export async function confirmBookingTx(tx: Tx, bookingId: string, ctx: { reason: "free_registration" | "payment_verified"; providerFeeCents?: number | null }): Promise<ConfirmOutcome> {
  const [b] = await tx<{ id: string; status: string; event_id: string; organiser_id: string; email: string; full_name: string; user_id: string | null; fee_snapshot: FeeBreakdown; fee_version_id: string | null; currency: string; total_cents: number; reference: string }[]>`
    select id, status, event_id, organiser_id, email, full_name, user_id, fee_snapshot, fee_version_id, currency, total_cents, reference
    from bookings where id = ${bookingId} for update`;
  if (!b) return "not_confirmable";
  if (b.status === "confirmed" || b.status === "partially_refunded" || b.status === "refunded") return "already_confirmed";
  if (ctx.reason === "free_registration" && b.total_cents !== 0) return "not_confirmable";

  const items = await tx<{ id: string; ticket_type_id: string; quantity: number; table_id: string | null }[]>`
    select id, ticket_type_id, quantity, table_id from booking_items where booking_id = ${bookingId} order by id`;

  if (b.status === "pending" || b.status === "awaiting_payment") {
    for (const it of items) {
      await tx`update ticket_inventory set held = held - ${it.quantity}, sold = sold + ${it.quantity}, updated_at = now() where ticket_type_id = ${it.ticket_type_id}`;
    }
    await tx`update seats set status = 'sold' where held_by_booking = ${bookingId} and status = 'held'`;
    await tx`update tables set status = 'sold' where held_by_booking = ${bookingId} and status = 'held'`;
  } else if (b.status === "expired" || b.status === "cancelled" || b.status === "failed") {
    // Payment arrived after the hold lapsed. Picked seats and tables were released
    // when the hold expired and may now belong to someone else, so a seated booking
    // can't be honoured: refund it. Otherwise take inventory again if it's still there,
    // all or nothing.
    const [placed] = await tx<{ n: number }[]>`
      select ((select count(*) from booking_items where booking_id = ${bookingId} and table_id is not null)
            + (select count(*) from seats s join booking_items bi on bi.ticket_type_id = s.ticket_type_id where bi.booking_id = ${bookingId})
            + (select count(*) from events where id = ${b.event_id} and seating_mode = 'reserved'))::int as n`;
    if (placed.n > 0) return "needs_refund";
    const taken: { ticket_type_id: string; quantity: number }[] = [];
    for (const it of items) {
      const ok = await tx`update ticket_inventory set sold = sold + ${it.quantity}, updated_at = now()
                          where ticket_type_id = ${it.ticket_type_id} and sold + held + ${it.quantity} <= total returning 1`;
      if (ok.length === 0) {
        for (const t of taken) await tx`update ticket_inventory set sold = sold - ${t.quantity}, updated_at = now() where ticket_type_id = ${t.ticket_type_id}`;
        return "needs_refund";
      }
      taken.push(it);
    }
  } else {
    return "not_confirmable";
  }

  await tx`update promo_redemptions set status = 'redeemed' where booking_id = ${bookingId}`;

  const prices = perTicketNetPrices(b.fee_snapshot);
  const cursor = new Map<string, number>();
  const seatRows = await tx<{ id: string; ticket_type_id: string | null }[]>`select id, ticket_type_id from seats where held_by_booking = ${bookingId} order by row_label, seat_number`;
  for (const it of items) {
    for (let i = 0; i < it.quantity; i++) {
      const idx = cursor.get(it.ticket_type_id) ?? 0;
      cursor.set(it.ticket_type_id, idx + 1);
      const price = prices.get(it.ticket_type_id)?.[idx] ?? 0;
      const seatIdx = seatRows.findIndex((s) => s.ticket_type_id === it.ticket_type_id || s.ticket_type_id === null);
      const seat = seatIdx >= 0 ? seatRows.splice(seatIdx, 1)[0] : null;
      await tx`
        insert into tickets (booking_id, booking_item_id, event_id, ticket_type_id, owner_user_id, holder_name, holder_email, net_price_cents, code, qr_secret, seat_id, table_id)
        values (${bookingId}, ${it.id}, ${b.event_id}, ${it.ticket_type_id}, ${b.user_id}, ${b.full_name}, ${b.email}, ${price},
                ${humanCode(10)}, ${randomToken(24)}, ${seat?.id ?? null}, ${it.table_id})`;
    }
  }

  await tx`update bookings set status = 'confirmed', confirmed_at = now(), expires_at = null,
           processing_fee_actual_cents = coalesce(${ctx.providerFeeCents ?? null}, processing_fee_actual_cents)
           where id = ${bookingId}`;

  const f = b.fee_snapshot;
  const [country] = await tx<{ country: string }[]>`select country from events where id = ${b.event_id}`;
  await tx`
    insert into platform_commissions (booking_id, fee_version_id, organiser_id, event_id, country, currency, commission_cents, tax_cents, processing_cents, bearer)
    values (${bookingId}, ${b.fee_version_id}, ${b.organiser_id}, ${b.event_id}, ${country?.country ?? null}, ${b.currency},
            ${f.commissionCents}, ${f.commissionTaxCents}, ${ctx.providerFeeCents ?? f.processingEstimateCents}, ${f.rule.bearer})`;

  if (b.user_id) {
    await tx`delete from waitlists where event_id = ${b.event_id} and email = ${b.email}`;
  }

  await notifyInventory(tx, b.event_id, b.organiser_id, b.reference, f);
  await tx`insert into analytics_events (kind, event_id, user_id, value_cents) values ('purchase', ${b.event_id}, ${b.user_id}, ${b.total_cents})`;
  return "confirmed";
}

async function notifyInventory(tx: Tx, eventId: string, organiserId: string, reference: string, f: FeeBreakdown) {
  const [ev] = await tx<{ title: string; slug: string; total: number; sold: number }[]>`
    select e.title, e.slug, coalesce(sum(i.total), 0)::int as total, coalesce(sum(i.sold), 0)::int as sold
    from events e left join ticket_types t on t.event_id = e.id left join ticket_inventory i on i.ticket_type_id = t.id
    where e.id = ${eventId} group by e.id`;
  await notify(tx, {
    audience: "organiser",
    organiserId,
    type: "new_sale",
    title: `New booking for ${ev.title}`,
    body: `${f.ticketCount} ticket${f.ticketCount === 1 ? "" : "s"} · ${reference}`,
    link: `/organiser/events/${eventId}`,
  });
  if (ev.total > 0 && ev.sold >= ev.total) {
    await notify(tx, { audience: "organiser", organiserId, type: "sold_out", title: `${ev.title} is sold out`, body: "Every ticket has been sold.", link: `/organiser/events/${eventId}` });
  } else if (ev.total > 0 && ev.total - ev.sold <= Math.max(5, Math.ceil(ev.total * 0.1))) {
    const [already] = await tx`select 1 from notifications where organiser_id = ${organiserId} and type = 'low_inventory' and data->>'eventId' = ${eventId}`;
    if (!already) {
      await notify(tx, { audience: "organiser", organiserId, type: "low_inventory", title: `${ev.title} is almost sold out`, body: `${ev.total - ev.sold} tickets left.`, link: `/organiser/events/${eventId}`, data: { eventId } });
    }
  }
}

/** Release a reservation the buyer abandoned or whose payment failed. */
export async function releaseBooking(bookingId: string, status: "cancelled" | "failed" | "expired" = "cancelled") {
  await sql.begin(async (tx) => {
    const [b] = await tx<{ status: string }[]>`select status from bookings where id = ${bookingId} for update`;
    if (!b || !["pending", "awaiting_payment"].includes(b.status)) return;
    await tx`update ticket_inventory ti set held = ti.held - x.q, updated_at = now()
             from (select ticket_type_id, sum(quantity)::int q from booking_items where booking_id = ${bookingId} group by 1) x
             where ti.ticket_type_id = x.ticket_type_id`;
    await tx`update seats set status = 'available', held_by_booking = null where held_by_booking = ${bookingId} and status = 'held'`;
    await tx`update tables set status = 'available', held_by_booking = null where held_by_booking = ${bookingId} and status = 'held'`;
    await tx`update promo_codes p set redeemed_count = greatest(p.redeemed_count - 1, 0)
             from promo_redemptions r where r.booking_id = ${bookingId} and r.promo_code_id = p.id and r.status = 'held'`;
    await tx`update promo_redemptions set status = 'released' where booking_id = ${bookingId} and status = 'held'`;
    await tx`update bookings set status = ${status}, cancelled_at = now() where id = ${bookingId}`;
  });
}
