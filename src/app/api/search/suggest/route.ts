import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { rateLimit } from "@/lib/security/rate-limit";
import { hashIp } from "@/lib/security/crypto";

type Suggestion = { kind: "event" | "artist" | "venue"; title: string; href: string; sub?: string };

/** Search-as-you-type: events, artists (from lineups) and venues, live entertainment only. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim().slice(0, 60) ?? "";
  if (q.length < 2) return NextResponse.json({ results: [] });
  if (!(await rateLimit(`suggest:${hashIp(req.headers.get("x-forwarded-for")?.split(",")[0])}`, 120, 60))) return NextResponse.json({ results: [] }, { status: 429 });
  const like = `%${q}%`;
  const live = sql`e.status = 'published' and e.ends_at > now() and o.status = 'approved' and coalesce(c.active, true)`;
  const from = sql`events e join organisers o on o.id = e.organiser_id left join event_categories c on c.id = e.category_id`;
  const [events, artists, venues] = await Promise.all([
    sql<{ title: string; slug: string; city: string | null }[]>`
      select e.title, e.slug, e.city from ${from} where ${live} and (e.title ilike ${like} or similarity(e.title, ${q}) > 0.2)
      order by similarity(e.title, ${q}) desc, e.starts_at limit 5`,
    sql<{ name: string; n: number }[]>`
      select a->>'name' as name, count(*)::int as n from ${from} cross join lateral jsonb_array_elements(e.lineup) a
      where ${live} and a->>'name' ilike ${like} group by 1 order by 2 desc limit 3`,
    sql<{ name: string; city: string | null }[]>`
      select distinct e.location_name as name, e.city from ${from} where ${live} and e.location_type = 'venue' and e.location_name ilike ${like} limit 3`,
  ]);
  const results: Suggestion[] = [
    ...artists.map((a) => ({ kind: "artist" as const, title: a.name, href: `/search?q=${encodeURIComponent(a.name)}`, sub: `${a.n} upcoming ${a.n === 1 ? "show" : "shows"}` })),
    ...events.map((e) => ({ kind: "event" as const, title: e.title, href: `/event/${e.slug}`, sub: e.city ?? undefined })),
    ...venues.map((v) => ({ kind: "venue" as const, title: v.name, href: `/search?q=${encodeURIComponent(v.name)}`, sub: v.city ?? undefined })),
  ];
  return NextResponse.json({ results });
}
