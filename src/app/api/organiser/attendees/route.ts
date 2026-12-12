import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/session";
import { cookies } from "next/headers";
import { ORG_COOKIE } from "@/lib/auth/session";
import { listAttendees } from "@/lib/queries/attendees";
import { audit } from "@/lib/audit";
import { sql } from "@/lib/db";

// Formula injection guard: spreadsheet apps execute cells that start with = + - @.
const cell = (v: unknown) => {
  let s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

/** CSV export of attendees for the organiser the viewer is acting for. */
export async function GET(req: NextRequest) {
  const v = await getViewer();
  if (!v) return new NextResponse("Unauthorised", { status: 401 });
  const wanted = (await cookies()).get(ORG_COOKIE)?.value;
  const m = v.memberships.find((x) => x.organiserId === wanted) ?? v.memberships[0];
  if (!m || !["owner", "admin", "staff"].includes(m.role)) return new NextResponse("Forbidden", { status: 403 });
  const eventId = req.nextUrl.searchParams.get("event");
  const rows = await listAttendees(m.organiserId, { eventId: eventId && /^[0-9a-f-]{36}$/i.test(eventId) ? eventId : null, limit: 50_000 });
  const header = ["Event", "Name", "Email", "Ticket type", "Ticket code", "Status", "Checked in at", "Booking reference", "Booked at"];
  const body = rows.map((r) => [r.event_title, r.holder_name, r.holder_email, r.type_name, r.code, r.status, r.checked_in_at, r.reference, r.created_at].map(cell).join(","));
  await audit(sql, { actorId: v.userId, action: "attendees.exported", entityType: "organiser", entityId: m.organiserId, after: { eventId, rows: rows.length } });
  return new NextResponse([header.map(cell).join(","), ...body].join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="attendees-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "private, no-store" },
  });
}
