import "server-only";
import { sql } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { planRefund, type FeeBreakdown } from "@/lib/fees/engine";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { sendRefundUpdate } from "@/lib/email/templates";
import { provider } from "./service";

interface BookingRow {
  id: string;
  reference: string;
  status: string;
  user_id: string | null;
  organiser_id: string;
  event_id: string;
  currency: string;
  total_cents: number;
  refunded_cents: number;
  fee_snapshot: FeeBreakdown;
  fee_version_id: string | null;
}

/**
 * Refund specific tickets (or all) of a booking. Money moves through the
 * provider first; tickets, inventory and the commission ledger are updated
 * only after the provider accepts the refund.
 */
export async function refundTickets(opts: {
  bookingId: string;
  ticketIds?: string[]; // default: all still-valid tickets
  includeFees: boolean;
  reason: string;
  actorId: string | null;
  returnToInventory?: boolean;
  statusAfter?: "refunded" | "cancelled";
  existingRefundId?: string;
}) {
  const [b] = await sql<BookingRow[]>`
    select id, reference, status, user_id, organiser_id, event_id, currency, total_cents, refunded_cents, fee_snapshot, fee_version_id
    from bookings where id = ${opts.bookingId}`;
  if (!b) throw new UserError("Booking not found.", "not_found", 404);
  if (!["confirmed", "partially_refunded"].includes(b.status)) throw new UserError("Only confirmed bookings can be refunded.", "not_refundable", 409);

  const tickets = await sql<{ id: string; net_price_cents: number; status: string; ticket_type_id: string }[]>`
    select id, net_price_cents, status, ticket_type_id from tickets where booking_id = ${b.id}
    ${opts.ticketIds?.length ? sql`and id in ${sql(opts.ticketIds)}` : sql``}`;
  const refundable = tickets.filter((t) => t.status === "valid");
  if (refundable.length === 0) throw new UserError("No refundable tickets selected (checked-in tickets can't be refunded).", "nothing_to_refund", 409);

  const [{ prev }] = await sql<{ prev: number }[]>`
    select coalesce(sum(net_price_cents), 0)::int as prev from tickets where booking_id = ${b.id} and status = 'refunded'`;
  const portion = refundable.reduce((a, t) => a + t.net_price_cents, 0);
  const plan = planRefund(b.fee_snapshot, { ticketPortionCents: portion, alreadyRefundedTicketCents: prev, includeFees: opts.includeFees });

  const refundId = opts.existingRefundId ?? (await sql<{ id: string }[]>`
    insert into refunds (booking_id, amount_cents, platform_fee_refunded_cents, organiser_reversal_cents, ticket_ids, include_fees, reason, status, requested_by, approved_by)
    values (${b.id}, ${plan.amountCents}, ${plan.applicationFeeRefundCents}, ${plan.organiserReversalCents}, ${refundable.map((t) => t.id)}, ${opts.includeFees}, ${opts.reason}, 'approved', ${opts.actorId}, ${opts.actorId})
    returning id`)[0].id;

  let providerRefundId: string | null = null;
  if (plan.amountCents > 0) {
    const [pay] = await sql<{ id: string; provider_payment_id: string }[]>`
      select id, provider_payment_id from payments where booking_id = ${b.id} and status in ('succeeded', 'partially_refunded') limit 1`;
    if (!pay) throw new UserError("No captured payment found for this booking.", "no_payment", 409);
    await sql`update refunds set status = 'processing', payment_id = ${pay.id}, amount_cents = ${plan.amountCents} where id = ${refundId}`;
    try {
      const r = await provider.refund({
        providerPaymentId: pay.provider_payment_id,
        amountCents: plan.amountCents,
        refundApplicationFee: plan.refundApplicationFee,
        idempotencyKey: `refund-${refundId}`,
        metadata: { booking_id: b.id, refund_id: refundId, reference: b.reference },
      });
      providerRefundId = r.providerRefundId;
    } catch (e) {
      await sql`update refunds set status = 'failed', failure_reason = ${(e as Error).message.slice(0, 500)} where id = ${refundId}`;
      throw e;
    }
  }

  await sql.begin(async (tx) => {
    await tx`update refunds set status = ${plan.amountCents > 0 ? "processing" : "succeeded"}, provider_refund_id = ${providerRefundId},
             amount_cents = ${plan.amountCents} where id = ${refundId}`;
    await tx`update tickets set status = 'refunded' where id in ${tx(refundable.map((t) => t.id))} and status = 'valid'`;
    const allGone = tickets.length === refundable.length && (await tx`select 1 from tickets where booking_id = ${b.id} and status = 'valid'`).length === 0;
    await tx`update bookings set refunded_cents = refunded_cents + ${plan.amountCents},
             status = ${allGone ? (opts.statusAfter ?? "refunded") : "partially_refunded"}, cancelled_at = case when ${allGone} then now() else cancelled_at end
             where id = ${b.id}`;
    if (opts.returnToInventory !== false) {
      const counts = new Map<string, number>();
      refundable.forEach((t) => counts.set(t.ticket_type_id, (counts.get(t.ticket_type_id) ?? 0) + 1));
      for (const [tt, n] of counts) await tx`update ticket_inventory set sold = greatest(sold - ${n}, 0) where ticket_type_id = ${tt}`;
      await tx`update seats set status = 'available', held_by_booking = null where id in (select seat_id from tickets where id in ${tx(refundable.map((t) => t.id))} and seat_id is not null)`;
      // A table goes back on sale once none of its seats has a valid ticket left.
      await tx`update tables tb set status = 'available', held_by_booking = null
               where tb.id in (select table_id from tickets where id in ${tx(refundable.map((t) => t.id))} and table_id is not null)
                 and not exists (select 1 from tickets t where t.table_id = tb.id and t.status = 'valid')`;
    }
    if (plan.commissionReversalCents > 0 || plan.taxReversalCents > 0) {
      const [country] = await tx<{ country: string }[]>`select country from events where id = ${b.event_id}`;
      await tx`insert into platform_commissions (booking_id, refund_id, fee_version_id, organiser_id, event_id, country, currency, commission_cents, tax_cents, processing_cents, bearer)
               values (${b.id}, ${refundId}, ${b.fee_version_id}, ${b.organiser_id}, ${b.event_id}, ${country?.country ?? null}, ${b.currency},
                       ${-plan.commissionReversalCents}, ${-plan.taxReversalCents}, 0, ${b.fee_snapshot.rule.bearer})`;
    }
    await audit(tx, { actorId: opts.actorId, action: "refund.issued", entityType: "booking", entityId: b.id, after: { refundId, plan, reason: opts.reason } });
    if (b.user_id) await notify(tx, { audience: "customer", userId: b.user_id, type: "refund", title: "Refund on its way", body: `${b.reference}: your refund is being processed.`, link: "/my-tickets" });
    await notify(tx, { audience: "organiser", organiserId: b.organiser_id, type: "refund_issued", title: "Refund issued", body: `${b.reference} · ${refundable.length} ticket(s)`, link: `/organiser/events/${b.event_id}` });
  });

  await sendRefundUpdate(b.id, plan.amountCents).catch((e) => console.error("refund email failed", e));
  // Freed tickets may let waitlisted customers in.
  if (opts.returnToInventory !== false) {
    const { notifyWaitlist } = await import("@/lib/waitlist");
    await notifyWaitlist(b.event_id).catch(() => {});
  }
  return { refundId, plan };
}

export async function refundWholeBooking(bookingId: string, o: { reason: string; includeFees: boolean; actorId: string | null; statusAfter?: "refunded" | "cancelled" }) {
  const [b] = await sql<{ status: string }[]>`select status from bookings where id = ${bookingId}`;
  if (b?.status === "cancelled" || b?.status === "expired") {
    // Late payment on a booking with no tickets: refund the full charge directly.
    const [pay] = await sql<{ id: string; provider_payment_id: string; amount_cents: number }[]>`
      select id, provider_payment_id, amount_cents from payments where booking_id = ${bookingId} and status = 'succeeded'`;
    if (!pay) return;
    const [r] = await sql<{ id: string }[]>`insert into refunds (booking_id, payment_id, amount_cents, include_fees, reason, status)
      values (${bookingId}, ${pay.id}, ${pay.amount_cents}, true, ${o.reason}, 'processing') returning id`;
    const res = await provider.refund({ providerPaymentId: pay.provider_payment_id, amountCents: pay.amount_cents, refundApplicationFee: true, idempotencyKey: `refund-${r.id}`, metadata: { booking_id: bookingId, refund_id: r.id } });
    await sql`update refunds set provider_refund_id = ${res.providerRefundId} where id = ${r.id}`;
    await sql`update payments set status = 'refunded' where id = ${pay.id}`;
    return;
  }
  return refundTickets({ bookingId, includeFees: o.includeFees, reason: o.reason, actorId: o.actorId, statusAfter: o.statusAfter });
}

/** Apply a provider refund status update (from webhooks). */
export async function applyRefundStatus(providerRefundId: string, status: string, failureReason?: string | null) {
  const mapped = status === "succeeded" ? "succeeded" : status === "failed" || status === "canceled" ? "failed" : "processing";
  const [r] = await sql<{ booking_id: string; payment_id: string | null }[]>`
    update refunds set status = ${mapped}, failure_reason = ${failureReason ?? null} where provider_refund_id = ${providerRefundId} returning booking_id, payment_id`;
  if (!r) return;
  if (mapped === "failed") {
    await notify(sql, { audience: "admin", type: "refund_failed", title: "Refund failed", body: `Refund ${providerRefundId}: ${failureReason ?? status}` });
  }
  if (mapped === "succeeded" && r.payment_id) {
    await sql`update payments p set status = case when b.refunded_cents >= p.amount_cents then 'refunded'::payment_status else 'partially_refunded'::payment_status end
              from bookings b where p.id = ${r.payment_id} and b.id = p.booking_id and p.status <> 'disputed'`;
  }
}

/** Customer asks for a refund; the organiser or an admin approves it. */
export async function requestRefund(opts: { bookingId: string; userId: string; reason: string }) {
  const [b] = await sql<{ id: string; status: string; user_id: string | null; organiser_id: string; refund_policy: string; starts_at: Date; reference: string }[]>`
    select b.id, b.status, b.user_id, b.organiser_id, e.refund_policy, e.starts_at, b.reference
    from bookings b join events e on e.id = b.event_id where b.id = ${opts.bookingId}`;
  if (!b || b.user_id !== opts.userId) throw new UserError("Booking not found.", "not_found", 404);
  if (!["confirmed", "partially_refunded"].includes(b.status)) throw new UserError("This booking can't be refunded.", "not_refundable", 409);
  const hours = (b.starts_at.getTime() - Date.now()) / 3_600_000;
  const allowed = b.refund_policy === "any_time" ? hours > 0 : b.refund_policy === "until_7_days" ? hours >= 168 : b.refund_policy === "until_24_hours" ? hours >= 24 : false;
  const [open] = await sql`select 1 from refunds where booking_id = ${b.id} and status = 'requested'`;
  if (open) throw new UserError("You already have a refund request open for this booking.", "duplicate", 409);
  await sql`insert into refunds (booking_id, amount_cents, reason, status, requested_by) values (${b.id}, 0, ${opts.reason.slice(0, 500)}, 'requested', ${opts.userId})`;
  await notify(sql, { audience: "organiser", organiserId: b.organiser_id, type: "refund_request", title: "Refund requested", body: `${b.reference}${allowed ? "" : " (outside the event's refund policy)"}`, link: "/organiser/attendees?tab=refunds" });
  return { withinPolicy: allowed };
}
