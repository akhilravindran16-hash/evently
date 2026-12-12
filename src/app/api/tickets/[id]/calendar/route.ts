import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { env } from "@/lib/env";

const ics = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/[\;,]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");

/** Calendar file for a ticket the signed-in viewer holds. */
export async function GET(_req: Request, ctx: RouteContext<"/api/tickets/[id]/calendar">) {
  const { id } = await ctx.params;
  const s = await getSession();
  if (!s || !/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const [t] = await sql<{ title: string; slug: string; starts_at: Date; ends_at: Date; location: string | null }[]>`
    select e.title, e.slug, e.starts_at, e.ends_at,
           case when e.location_type = 'online' then 'Online' else concat_ws(', ', e.location_name, e.address_line, e.city) end as location
    from tickets t join events e on e.id = t.event_id
    where t.id = ${id} and (t.owner_user_id = ${s.userId} or t.holder_email = ${s.email})`;
  if (!t) return new Response("Not found", { status: 404 });
  const body = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TIVIO.ie//Tickets//EN", "BEGIN:VEVENT",
    `UID:${id}@tivio.ie`, `DTSTAMP:${ics(new Date())}`, `DTSTART:${ics(t.starts_at)}`, `DTEND:${ics(t.ends_at)}`,
    `SUMMARY:${esc(t.title)}`, t.location ? `LOCATION:${esc(t.location)}` : "", `URL:${env.appUrl}/my-tickets/${id}`,
    "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean).join("\r\n");
  return new Response(body, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="${t.slug}.ics"`, "cache-control": "private, no-store" } });
}
