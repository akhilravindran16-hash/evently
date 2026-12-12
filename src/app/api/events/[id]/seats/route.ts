import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { getSeatStates } from "@/lib/queries/events";
import { rateLimit } from "@/lib/security/rate-limit";
import { hashIp } from "@/lib/security/crypto";

/** Live seat and table states for a published event's seat map. States only: no buyer data. */
export async function GET(req: Request, ctx: RouteContext<"/api/events/[id]/seats">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!(await rateLimit(`seats:${hashIp(req.headers.get("x-forwarded-for")?.split(",")[0])}`, 240, 60))) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  const [ev] = await sql`select 1 from events where id = ${id} and status = 'published'`;
  if (!ev) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(await getSeatStates(id), { headers: { "Cache-Control": "no-store" } });
}
