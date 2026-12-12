"use server";
import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { refundTickets } from "@/lib/payments/refunds";
import { sendBookingConfirmation, sendSimple } from "@/lib/email/templates";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/security/rate-limit";

export type AttendeeResult = { ok: boolean; message: string } | null;

async function ownedBooking(bookingId: string, organiserId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(bookingId)) throw new UserError("Booking not found.", "not_found", 404);
  const [b] = await sql<{ id: string; reference: string; email: string }[]>`select id, reference, email from bookings where id = ${bookingId} and organiser_id = ${organiserId}`;
  if (!b) throw new UserError("Booking not found.", "not_found", 404);
  return b;
}
const fail = (e: unknown): AttendeeResult => {
  if (e instanceof UserError) return { ok: false, message: e.message };
  console.error(e);
  return { ok: false, message: (e as Error).message?.includes("not configured") ? "Payments aren't configured, so refunds can't be sent yet." : "The refund couldn't be sent. Try again or contact support." };
};

/** Organiser-initiated refund of a booking (optionally specific tickets). */
export async function refundBookingAction(_: AttendeeResult, form: FormData): Promise<AttendeeResult> {
  const { organiserId, viewer } = await requireOrganiser(["owner", "admin"]);
  try {
    const b = await ownedBooking(String(form.get("bookingId")), organiserId);
    const ticketIds = form.getAll("ticketId").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
    await refundTickets({ bookingId: b.id, ticketIds: ticketIds.length ? ticketIds : undefined, includeFees: form.get("includeFees") === "on", reason: String(form.get("reason") || "organiser_refund").slice(0, 300), actorId: viewer.userId });
    revalidatePath("/organiser/attendees");
    return { ok: true, message: `Refund sent for ${b.reference}. It usually reaches the buyer in 5–10 working days.` };
  } catch (e) { return fail(e); }
}

export async function decideRefundRequest(_: AttendeeResult, form: FormData): Promise<AttendeeResult> {
  const { organiserId, viewer } = await requireOrganiser(["owner", "admin"]);
  const refundId = String(form.get("refundId"));
  const decision = String(form.get("decision"));
  const [r] = await sql<{ id: string; booking_id: string; reference: string; email: string }[]>`
    select r.id, r.booking_id, b.reference, b.email from refunds r join bookings b on b.id = r.booking_id
    where r.id = ${refundId} and b.organiser_id = ${organiserId} and r.status = 'requested'`;
  if (!r) return { ok: false, message: "This request was already handled." };
  try {
    if (decision === "approve") {
      await sql`update refunds set approved_by = ${viewer.userId}, status = 'approved' where id = ${r.id}`;
      await refundTickets({ bookingId: r.booking_id, includeFees: form.get("includeFees") === "on", reason: "customer_request", actorId: viewer.userId, existingRefundId: r.id });
    } else {
      const note = String(form.get("note") ?? "").trim().slice(0, 500);
      await sql`update refunds set status = 'rejected', approved_by = ${viewer.userId}, failure_reason = ${note || null} where id = ${r.id}`;
      await audit(sql, { actorId: viewer.userId, action: "refund.rejected", entityType: "booking", entityId: r.booking_id, after: { note } });
      await sendSimple(r.email, `Your refund request for ${r.reference}`, "Refund request declined", [`The organiser declined your refund request for booking ${r.reference}.`, note ? `Their note: ${note}` : "Your tickets are still valid."], undefined, "refund_declined");
    }
  } catch (e) { return fail(e); }
  revalidatePath("/organiser/attendees");
  return { ok: true, message: decision === "approve" ? `Refund approved for ${r.reference}.` : `Request declined. We've let the buyer know.` };
}

export async function resendTicketsAction(form: FormData) {
  const { organiserId, viewer } = await requireOrganiser(["owner", "admin", "staff"]);
  const b = await ownedBooking(String(form.get("bookingId")), organiserId);
  if (!(await rateLimit(`resend:${b.id}`, 3, 3600))) return;
  await sendBookingConfirmation(b.id);
  await audit(sql, { actorId: viewer.userId, action: "booking.tickets_resent", entityType: "booking", entityId: b.id });
}
