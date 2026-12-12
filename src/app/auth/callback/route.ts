import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { env } from "@/lib/env";

/** Supabase Auth redirect target (magic links, email confirmation, OAuth). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const nextRaw = url.searchParams.get("next") ?? "/profile";
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/profile";
  if (code && env.supabase.configured) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, env.appUrl));
  }
  return NextResponse.redirect(new URL("/login?error=link_expired", env.appUrl));
}
