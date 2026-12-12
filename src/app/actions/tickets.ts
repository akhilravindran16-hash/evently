"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getViewer } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { rateLimit } from "@/lib/security/rate-limit";
import { acceptTransfer, cancelTransfer, createTransfer } from "@/lib/tickets/transfer";
import { requestRefund } from "@/lib/payments/refunds";

export type ActionResult = { ok: boolean; message: string } | null;

function fail(e: unknown): ActionResult {
  if (e instanceof UserError) return { ok: false, message: e.message };
  console.error(e);
  return { ok: false, message: "Something went wrong. Please try again." };
}

const transferSchema = z.object({ ticketId: z.string().uuid(), toEmail: z.string().email().max(254), toName: z.string().max(120) });

export async function transferTicket(_: ActionResult, form: FormData): Promise<ActionResult> {
  const v = await getViewer();
  if (!v) return { ok: false, message: "Please log in again." };
  const p = transferSchema.safeParse({ ticketId: form.get("ticketId"), toEmail: String(form.get("toEmail") ?? "").trim(), toName: String(form.get("toName") ?? "") });
  if (!p.success) return { ok: false, message: "Enter your friend's name and a valid email." };
  if (!(await rateLimit(`transfer:${v.userId}`, 10, 3600))) return { ok: false, message: "Too many transfers. Try again later." };
  try {
    await createTransfer({ ticketId: p.data.ticketId, viewer: { userId: v.userId, email: v.email, name: v.fullName }, toEmail: p.data.toEmail, toName: p.data.toName });
  } catch (e) { return fail(e); }
  revalidatePath(`/my-tickets/${p.data.ticketId}`);
  return { ok: true, message: `We've emailed ${p.data.toEmail}. Your ticket stays valid until they accept.` };
}

export async function cancelTicketTransfer(form: FormData) {
  const v = await getViewer();
  const id = String(form.get("ticketId") ?? "");
  if (!v || !z.string().uuid().safeParse(id).success) return;
  await cancelTransfer(id, v);
  revalidatePath(`/my-tickets/${id}`);
}

export async function acceptTicketTransfer(_: ActionResult, form: FormData): Promise<ActionResult> {
  const v = await getViewer();
  const token = String(form.get("token") ?? "");
  if (!v) redirect(`/login?next=/transfer/${encodeURIComponent(token)}`);
  let ticketId: string;
  try {
    ({ ticketId } = await acceptTransfer(token, { userId: v.userId, email: v.email, name: v.fullName }));
  } catch (e) { return fail(e); }
  redirect(`/my-tickets/${ticketId}`);
}

export async function requestBookingRefund(_: ActionResult, form: FormData): Promise<ActionResult> {
  const v = await getViewer();
  if (!v) return { ok: false, message: "Please log in again." };
  const bookingId = String(form.get("bookingId") ?? "");
  const reason = String(form.get("reason") ?? "").trim();
  if (!z.string().uuid().safeParse(bookingId).success) return { ok: false, message: "Booking not found." };
  if (reason.length < 3) return { ok: false, message: "Tell the organiser briefly why." };
  try {
    const r = await requestRefund({ bookingId, userId: v.userId, reason });
    return { ok: true, message: r.withinPolicy ? "Request sent. The organiser will review it, and refunds go back to your original payment method." : "Request sent. It's outside this event's refund policy, so the organiser decides." };
  } catch (e) { return fail(e); }
}
