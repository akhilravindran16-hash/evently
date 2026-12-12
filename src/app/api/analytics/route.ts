import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/security/rate-limit";
import { hashIp } from "@/lib/security/crypto";

const schema = z.object({ kind: z.enum(["share", "checkout_abandon", "search"]), path: z.string().max(500).optional(), q: z.string().max(100).optional() });

/** First-party, cookie-free analytics beacon. Personal data is stored only with analytics consent. */
export async function POST(req: Request) {
  const ip = hashIp(req.headers.get("x-forwarded-for")?.split(",")[0]);
  if (!(await rateLimit(`analytics:${ip}`, 120, 60))) return new NextResponse(null, { status: 429 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new NextResponse(null, { status: 400 });
  const slug = parsed.data.path?.match(/\/event\/([^/?#]+)/)?.[1];
  const [ev] = slug ? await sql<{ id: string }[]>`select id from events where slug = ${slug}` : [];
  const s = await getSession();
  const [consent] = s ? await sql<{ analytics_consent: boolean }[]>`select analytics_consent from profiles where id = ${s.userId}` : [];
  await sql`insert into analytics_events (kind, event_id, user_id, channel) values (${parsed.data.kind}, ${ev?.id ?? null}, ${consent?.analytics_consent ? s!.userId : null}, 'web')`;
  return new NextResponse(null, { status: 204 });
}
