import { NextResponse } from "next/server";
import postgres from "postgres";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

function dbShape() {
  try { const u = new URL(process.env.DATABASE_URL ?? ""); return { dbPort: u.port || "5432", dbPooler: u.hostname.includes("pooler.supabase.com"), dbSsl: u.searchParams.get("sslmode") }; } catch { return { dbPort: null }; }
}

/** Liveness and database reachability. Reports status only, never configuration values. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const n = Math.min(Math.max(Number(params.get("n") ?? 1) || 1, 1), 20);
  const port = params.get("port");
  const started = Date.now();
  let client = sql;
  let temp: postgres.Sql | null = null;
  if (port === "5432" || port === "6543") {
    const u = new URL(process.env.DATABASE_URL ?? "");
    u.port = port;
    temp = postgres(u.toString(), { max: 3, prepare: port === "5432", connect_timeout: 5, idle_timeout: 5 });
    client = temp;
  }
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("database timeout after 12s")), 12000));
  try {
    const results = await Promise.race([Promise.all(Array.from({ length: n }, () => client<{ events: number }[]>`select count(*)::int as events from events`)), timeout]);
    const [r] = results[0];
    return NextResponse.json({ ok: true, db: "ok", n, port: port ?? "default", ms: Date.now() - started, events: r.events, region: process.env.VERCEL_REGION ?? null, ...dbShape(), supabase: env.supabase.configured, stripe: env.stripe.configured }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    console.error("health: database check failed", err.code, err.message);
    return NextResponse.json({ ok: false, db: "error", n, port: port ?? "default", code: err.code ?? null, message: String(err.message ?? e).replace(/postgres(ql)?:\/\/[^\s]+/g, "[url]").slice(0, 200), ms: Date.now() - started, region: process.env.VERCEL_REGION ?? null, ...dbShape() }, { status: 503, headers: { "cache-control": "no-store" } });
  } finally {
    if (temp) await temp.end({ timeout: 1 }).catch(() => {});
  }
}
