import "server-only";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { flushOutbox } from "@/lib/email/send";
import { sendSimple } from "@/lib/email/templates";
import { notifyWaitlist } from "@/lib/waitlist";
import { formatEventDate } from "@/lib/format";
import { stripeProvider } from "@/lib/payments/stripe-provider";
import { flushPush } from "@/lib/push";

/**
 * Release expired reservations. Open PaymentIntents are cancelled first so a
 * buyer can't pay for tickets that went back on sale; if a payment still slips
 * through, confirmBookingTx re-takes inventory or refunds automatically.
 */
export async function expireHolds() {
  const due = await sql<{ booking_id: string; provider_payment_id: string; event_id: string }[]>`
    select p.booking_id, p.provider_payment_id, b.event_id from payments p join bookings b on b.id = p.booking_id
    where b.status in ('pending','awaiting_payment') and b.expires_at < now() and p.status in ('requires_payment','processing') limit 200`;
  let cancelled = 0;
  if (due.length && env.stripe.configured) {
    const provider = stripeProvider;
    for (const d of due) {
      try { await provider.cancelPayment(d.provider_payment_id); await sql`update payments set status = 'cancelled' where provider_payment_id = ${d.provider_payment_id} and status = 'requires_payment'`; cancelled++; }
      catch (e) { console.error("cancel PI failed", d.provider_payment_id, (e as Error).message); }
    }
  }
  const events = await sql<{ event_id: string }[]>`select distinct event_id from bookings where status in ('pending','awaiting_payment') and expires_at < now()`;
  const [{ n }] = await sql<{ n: number }[]>`select expire_reservations() as n`;
  for (const e of events) await notifyWaitlist(e.event_id).catch(() => {});
  return { expired: n, cancelledPayments: cancelled };
}

export async function publishScheduled() {
  const rows = await sql<{ id: string }[]>`update events set status = 'published', published_at = now() where status = 'scheduled' and publish_at <= now() returning id`;
  return { published: rows.length };
}

/** 24-hour reminders, once per booking. */
export async function sendReminders() {
  const rows = await sql<{ booking_id: string; email: string; title: string; starts_at: Date; timezone: string; place: string | null }[]>`
    select b.id as booking_id, b.email, e.title, e.starts_at, e.timezone, case when e.location_type = 'online' then 'Online' else coalesce(e.location_name, e.city) end as place
    from bookings b join events e on e.id = b.event_id
    where b.status in ('confirmed','partially_refunded') and e.status = 'published' and e.starts_at between now() + interval '23 hours' and now() + interval '25 hours'
      and not exists (select 1 from email_outbox o where o.related_booking_id = b.id and o.template = 'reminder')
      and coalesce((select p.notify_email from profiles p where p.id = b.user_id), true)
    limit 500`;
  for (const r of rows) {
    await sendSimple(r.email, `Tomorrow: ${r.title}`, "See you tomorrow", [`${r.title} starts ${formatEventDate(r.starts_at, r.timezone)}${r.place ? ` at ${r.place}` : ""}.`, "Your tickets are in the TIVIO.ie app. Turn your screen brightness up at the door."],
      { href: `${env.appUrl}/my-tickets`, label: "View tickets" }, "reminder", r.booking_id);
  }
  return { reminders: rows.length };
}

export async function maintenance() {
  const completed = await sql`update events set status = 'completed' where status = 'published' and ends_at < now() - interval '1 day' returning id`;
  const transfers = await sql`update ticket_transfers set status = 'expired' where status = 'pending' and expires_at < now() returning id`;
  const limits = await sql`delete from rate_limits where reset_at < now() - interval '1 day' returning bucket`;
  return { completed: completed.length, expiredTransfers: transfers.length, rateLimitRows: limits.length };
}

export const jobs = {
  "expire-holds": expireHolds,
  "publish-scheduled": publishScheduled,
  "email-outbox": async () => ({ sent: await flushOutbox(100), push: await flushPush(200) }),
  reminders: sendReminders,
  maintenance,
} as const;
