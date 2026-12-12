import "server-only";
import { randomBytes } from "node:crypto";
import { sql } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { humanCode, randomToken, sha256 } from "@/lib/security/crypto";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { sendSimple } from "@/lib/email/templates";
import { env } from "@/lib/env";

const TRANSFER_DAYS = 7;

interface Owned { id: string; status: string; owner_user_id: string | null; holder_email: string; transfers_enabled: boolean; ends_at: Date; title: string; booking_status: string }

async function loadOwned(ticketId: string, viewer: { userId: string; email: string }) {
  const [t] = await sql<Owned[]>`
    select t.id, t.status, t.owner_user_id, t.holder_email, e.transfers_enabled, e.ends_at, e.title, b.status as booking_status
    from tickets t join events e on e.id = t.event_id join bookings b on b.id = t.booking_id where t.id = ${ticketId}`;
  if (!t || !(t.owner_user_id === viewer.userId || t.holder_email.toLowerCase() === viewer.email.toLowerCase())) throw new UserError("Ticket not found.", "not_found", 404);
  return t;
}

/** Starts a transfer. The ticket stays valid for the sender until the recipient accepts. */
export async function createTransfer(opts: { ticketId: string; viewer: { userId: string; email: string; name?: string | null }; toEmail: string; toName: string }) {
  const t = await loadOwned(opts.ticketId, opts.viewer);
  const toEmail = opts.toEmail.trim().toLowerCase();
  if (!t.transfers_enabled) throw new UserError("The organiser has turned off transfers for this event.", "transfers_disabled", 409);
  if (t.status !== "valid") throw new UserError("Only unused, valid tickets can be transferred.", "not_transferable", 409);
  if (t.ends_at.getTime() < Date.now()) throw new UserError("This event has ended.", "ended", 409);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) throw new UserError("Enter a valid email address.", "invalid_email", 400);
  if (toEmail === opts.viewer.email.toLowerCase()) throw new UserError("You already hold this ticket.", "self_transfer", 400);
  const token = randomToken(24);
  try {
    await sql`insert into ticket_transfers (ticket_id, from_user_id, to_email, to_name, token_hash, expires_at)
      values (${t.id}, ${opts.viewer.userId}, ${toEmail}, ${opts.toName.trim().slice(0, 120) || toEmail}, ${sha256(token)}, now() + make_interval(days => ${TRANSFER_DAYS}))`;
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new UserError("A transfer for this ticket is already pending. Cancel it first.", "pending", 409);
    throw e;
  }
  await audit(sql, { actorId: opts.viewer.userId, action: "ticket.transfer_created", entityType: "ticket", entityId: t.id, after: { to: toEmail } });
  const link = `${env.appUrl}/transfer/${token}`;
  await sendSimple(toEmail, `${opts.viewer.name ?? "Someone"} sent you a ticket for ${t.title}`, "You've been sent a ticket", [
    `${opts.viewer.name ?? "A friend"} wants to give you their ticket for ${t.title}.`,
    `Accept within ${TRANSFER_DAYS} days to add it to your account. Their copy stops working once you accept.`,
  ], { href: link, label: "Accept ticket" }, "ticket_transfer");
  return { link };
}

export async function cancelTransfer(ticketId: string, viewer: { userId: string; email: string }) {
  await loadOwned(ticketId, viewer);
  await sql`update ticket_transfers set status = 'cancelled' where ticket_id = ${ticketId} and status = 'pending'`;
}

export async function pendingTransfer(ticketId: string) {
  const [p] = await sql<{ to_email: string; to_name: string; expires_at: Date }[]>`
    select to_email, to_name, expires_at from ticket_transfers where ticket_id = ${ticketId} and status = 'pending' and expires_at > now()`;
  return p ?? null;
}

export async function loadTransferByToken(token: string) {
  const [x] = await sql<{ id: string; ticket_id: string; to_email: string; to_name: string; status: string; expires_at: Date; title: string; slug: string; starts_at: Date; timezone: string; cover_image_url: string | null; type_name: string }[]>`
    select x.id, x.ticket_id, x.to_email, x.to_name, x.status, x.expires_at, e.title, e.slug, e.starts_at, e.timezone, e.cover_image_url, tt.name as type_name
    from ticket_transfers x join tickets t on t.id = x.ticket_id join events e on e.id = t.event_id join ticket_types tt on tt.id = t.ticket_type_id
    where x.token_hash = ${sha256(token)}`;
  return x ?? null;
}

/**
 * Accepts a transfer: reassigns the ticket and rotates its QR secret and code,
 * so the sender's copy (screenshots included) can no longer be scanned.
 */
export async function acceptTransfer(token: string, viewer: { userId: string; email: string; name?: string | null }) {
  return sql.begin(async (tx) => {
    const [x] = await tx<{ id: string; ticket_id: string; to_email: string; to_name: string; from_user_id: string | null }[]>`
      select id, ticket_id, to_email, to_name, from_user_id from ticket_transfers
      where token_hash = ${sha256(token)} and status = 'pending' and expires_at > now() for update`;
    if (!x) throw new UserError("This transfer link has expired or was already used.", "invalid_transfer", 410);
    if (x.to_email.toLowerCase() !== viewer.email.toLowerCase()) throw new UserError(`This ticket was sent to ${x.to_email}. Sign in with that email to accept it.`, "wrong_recipient", 403);
    const [t] = await tx<{ id: string; organiser_id: string }[]>`
      update tickets t set owner_user_id = ${viewer.userId}, holder_email = ${viewer.email.toLowerCase()}, holder_name = ${viewer.name || x.to_name},
        qr_secret = ${randomBytes(24).toString("base64url")}, code = ${humanCode(10)}
      from bookings b where t.id = ${x.ticket_id} and b.id = t.booking_id and t.status = 'valid' returning t.id, b.organiser_id`;
    if (!t) throw new UserError("This ticket can no longer be transferred.", "not_transferable", 409);
    await tx`update ticket_transfers set status = 'accepted', accepted_at = now(), new_ticket_id = ${t.id} where id = ${x.id}`;
    await audit(tx, { actorId: viewer.userId, action: "ticket.transfer_accepted", entityType: "ticket", entityId: t.id, before: { from: x.from_user_id } });
    if (x.from_user_id) await notify(tx, { audience: "customer", userId: x.from_user_id, type: "transfer_accepted", title: "Ticket transferred", body: `${x.to_name} accepted your ticket.`, link: "/my-tickets" });
    return { ticketId: t.id };
  });
}
