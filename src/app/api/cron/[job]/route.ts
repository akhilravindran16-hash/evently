import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/security/crypto";
import { jobs } from "@/lib/jobs";

export const maxDuration = 60;

/**
 * Scheduled jobs. Vercel Cron calls these with "Authorization: Bearer $CRON_SECRET".
 * Any other scheduler can call them the same way.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/cron/[job]">) {
  const { job } = await ctx.params;
  const auth = req.headers.get("authorization") ?? "";
  if (!env.cronSecret || !safeEqual(auth, `Bearer ${env.cronSecret}`)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const run = jobs[job as keyof typeof jobs];
  if (!run) return NextResponse.json({ error: "Unknown job" }, { status: 404 });
  const started = Date.now();
  try {
    const result = await run();
    return NextResponse.json({ job, ok: true, ms: Date.now() - started, ...result });
  } catch (e) {
    console.error(`cron ${job} failed`, e);
    return NextResponse.json({ job, ok: false }, { status: 500 });
  }
}
