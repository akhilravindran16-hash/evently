import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";
import { getViewer } from "@/lib/auth/session";
import { checkInTicket } from "@/lib/tickets/checkin";
import { rateLimit } from "@/lib/security/rate-limit";

const body = z.object({ eventId: z.string().uuid(), input: z.string().min(4).max(300), device: z.string().max(80).optional() });

/** Door check-in. Any member of the event's organiser (including scanner-only staff) may scan. */
export async function POST(req: Request) {
  const v = await getViewer();
  if (!v) return NextResponse.json({ error: "Please log in again." }, { status: 401 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const [e] = await sql<{ organiser_id: string }[]>`select organiser_id from events where id = ${p.data.eventId}`;
  if (!e || !v.memberships.some((m) => m.organiserId === e.organiser_id)) return NextResponse.json({ error: "You can't scan for this event." }, { status: 403 });
  if (!(await rateLimit(`scan:${v.userId}`, 120, 60))) return NextResponse.json({ error: "Slow down: too many scans." }, { status: 429 });
  const r = await checkInTicket({ eventId: p.data.eventId, scannedBy: v.userId, input: p.data.input, device: p.data.device });
  const [c] = await sql<{ inside: number; total: number }[]>`
    select count(*) filter (where status = 'checked_in')::int as inside, count(*) filter (where status in ('valid','checked_in'))::int as total from tickets where event_id = ${p.data.eventId}`;
  return NextResponse.json({ ...r, counts: c }, { headers: { "cache-control": "no-store" } });
}
