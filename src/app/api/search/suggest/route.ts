import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { rateLimit } from "@/lib/security/rate-limit";
import { hashIp } from "@/lib/security/crypto";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim().slice(0, 60) ?? "";
  if (q.length < 2) return NextResponse.json({ results: [] });
  if (!(await rateLimit(`suggest:${hashIp(req.headers.get("x-forwarded-for")?.split(",")[0])}`, 120, 60))) return NextResponse.json({ results: [] }, { status: 429 });
  const results = await sql<{ title: string; slug: string }[]>`
    select e.title, e.slug from events e join organisers o on o.id = e.organiser_id
    where e.status = 'published' and e.ends_at > now() and o.status = 'approved'
      and (e.title ilike ${"%" + q + "%"} or e.location_name ilike ${"%" + q + "%"} or similarity(e.title, ${q}) > 0.2)
    order by similarity(e.title, ${q}) desc, e.starts_at limit 6`;
  return NextResponse.json({ results });
}
