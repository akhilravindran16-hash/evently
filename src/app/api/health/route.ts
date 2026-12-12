import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

function dbShape() {
  try { const u = new URL(process.env.DATABASE_URL ?? ""); return { dbPort: u.port || "5432", dbPooler: u.hostname.includes("pooler.supabase.com"), dbSsl: u.searchParams.get("sslmode") }; } catch { return { dbPort: null }; }
}

/** Liveness and database reachability. Reports status only, never configuration values. */
export async function GET(req: Request) {
  const n = Math.min(Math.max(Number(new URL(req.url).searchParams.get("n") ?? 1) || 1, 1), 10);
  const started = Date.now();
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("database timeout after 12s")), 12000));
  try {
    const results = await Promise.race([Promise.all(Array.from({ length: n }, () => sql<{ events: number }[]>`select count(*)::int as events from events`)), timeout]);
    const [r] = results[0];
    return NextResponse.json({ ok: true, db: "ok", ms: Date.now() - started, events: r.events, region: process.env.VERCEL_REGION ?? null, ...dbShape(), supabase: env.supabase.configured, stripe: env.stripe.configured }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    console.error("health: database check failed", err.code, err.message);
    return NextResponse.json({ ok: false, db: "error", code: err.code ?? null, message: String(err.message ?? e).replace(/postgres(ql)?:\/\/[^\s]+/g, "[url]").slice(0, 200), ms: Date.now() - started, region: process.env.VERCEL_REGION ?? null, ...dbShape() }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
