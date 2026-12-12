import "server-only";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { formatMoney } from "@/lib/fees/engine";
import { formatEventDate } from "@/lib/format";
import { sendEmail } from "./send";
import { guestLinkSig } from "@/lib/security/crypto";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#0B0B0C;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#F4F4F2">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#151517;border-radius:20px;padding:32px">
<tr><td style="font-size:22px;font-weight:700;letter-spacing:-0.02em"><span style="color:#d7ff3a">&#9654;</span> TIVIO<span style="color:#d7ff3a">.ie</span></td></tr>
<tr><td style="padding-top:24px"><h1 style="margin:0 0 12px;font-size:24px;letter-spacing:-0.02em">${esc(title)}</h1>${body}</td></tr>
<tr><td style="padding-top:32px;color:#8A8A8F;font-size:12px">You received this email because of a booking on TIVIO.ie. <a style="color:#8A8A8F" href="${env.appUrl}/profile/settings">Email preferences</a></td></tr>
</table></td></tr></table></body></html>`;
}

const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#D7FF3A;color:#0B0B0C;font-weight:600;text-decoration:none;padding:14px 22px;border-radius:999px">${esc(label)}</a>`;

export async function sendBookingConfirmation(bookingId: string) {
  const [b] = await sql<{ user_id: string | null; reference: string; email: string; full_name: string; total_cents: number; currency: string; title: string; starts_at: Date; timezone: string; location: string; tickets: number }[]>`
    select b.user_id, b.reference, b.email, b.full_name, b.total_cents, b.currency, e.title, e.starts_at, e.timezone,
           coalesce(e.location_name, e.city, 'Online') as location,
           (select count(*)::int from tickets t where t.booking_id = b.id) as tickets
    from bookings b join events e on e.id = b.event_id where b.id = ${bookingId}`;
  if (!b) return;
  const link = b.user_id ? `${env.appUrl}/my-tickets` : `${env.appUrl}/booking/confirmation?ref=${b.reference}&sig=${guestLinkSig(b.reference)}`;
  const when = formatEventDate(b.starts_at, b.timezone);
  const html = layout(`You're going to ${b.title}`, `
    <p style="color:#C9C9CC;line-height:1.6;margin:0 0 20px">Hi ${esc(b.full_name)}, your booking is confirmed.</p>
    <table role="presentation" style="width:100%;color:#F4F4F2;font-size:14px;line-height:1.8;margin-bottom:24px">
      <tr><td style="color:#8A8A8F">Booking</td><td align="right">${b.reference}</td></tr>
      <tr><td style="color:#8A8A8F">When</td><td align="right">${esc(when)}</td></tr>
      <tr><td style="color:#8A8A8F">Where</td><td align="right">${esc(b.location)}</td></tr>
      <tr><td style="color:#8A8A8F">Tickets</td><td align="right">${b.tickets}</td></tr>
      <tr><td style="color:#8A8A8F">Paid</td><td align="right">${b.total_cents === 0 ? "Free" : formatMoney(b.total_cents, b.currency)}</td></tr>
    </table>
    ${button(link, "View your tickets")}
    <p style="color:#8A8A8F;font-size:13px;margin-top:20px">Show the QR code on your phone at the door. Each code can be scanned once.</p>`);
  const text = `You're going to ${b.title}\nBooking ${b.reference}\n${when}\n${b.location}\nTickets: ${link}`;
  await sendEmail({ to: b.email, subject: `Your tickets: ${b.title}`, html, text, template: "booking_confirmation", bookingId });
}

export async function sendRefundUpdate(bookingId: string, amountCents: number) {
  const [b] = await sql<{ reference: string; email: string; currency: string; title: string }[]>`
    select b.reference, b.email, b.currency, e.title from bookings b join events e on e.id = b.event_id where b.id = ${bookingId}`;
  if (!b) return;
  const amount = amountCents > 0 ? formatMoney(amountCents, b.currency) : null;
  const html = layout("Your refund is on its way", `<p style="color:#C9C9CC;line-height:1.6">${amount ? `We've refunded ${amount} for booking ${b.reference} (${esc(b.title)}). Banks usually take 5–10 working days to show it.` : `Your free registration ${b.reference} for ${esc(b.title)} has been cancelled.`}</p>`);
  await sendEmail({ to: b.email, subject: `Refund for ${b.title}`, html, text: `Refund ${amount ?? ""} for ${b.reference}`, template: "refund_update", bookingId });
}

export async function sendSimple(to: string, subject: string, title: string, paragraphs: string[], cta?: { href: string; label: string }, template = "notice", bookingId?: string) {
  const html = layout(title, paragraphs.map((p) => `<p style="color:#C9C9CC;line-height:1.6">${esc(p)}</p>`).join("") + (cta ? button(cta.href, cta.label) : ""));
  await sendEmail({ to, subject, html, text: [title, ...paragraphs, cta?.href ?? ""].join("\n\n"), template, bookingId });
}
