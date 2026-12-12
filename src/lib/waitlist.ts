import "server-only";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { sendSimple } from "@/lib/email/templates";

/** When tickets free up, tell the earliest waiting customers (first come, first served). */
export async function notifyWaitlist(eventId: string) {
  const [ev] = await sql<{ title: string; slug: string; available: number }[]>`
    select e.title, e.slug, coalesce(sum(i.total - i.sold - i.held), 0)::int as available
    from events e join ticket_types t on t.event_id = e.id join ticket_inventory i on i.ticket_type_id = t.id
    where e.id = ${eventId} and e.status = 'published' and e.waitlist_enabled and t.active group by e.id`;
  if (!ev || ev.available <= 0) return 0;
  const waiting = await sql<{ id: string; email: string }[]>`
    update waitlists set status = 'notified', notified_at = now()
    where id in (select id from waitlists where event_id = ${eventId} and status = 'waiting' order by created_at limit ${Math.min(ev.available * 2, 50)})
    returning id, email`;
  for (const w of waiting) {
    await sendSimple(w.email, `Tickets available: ${ev.title}`, "Tickets just became available", [`Good news: tickets for ${ev.title} are available again. They're first come, first served.`], { href: `${env.appUrl}/event/${ev.slug}`, label: "Get tickets" }, "waitlist");
  }
  return waiting.length;
}
