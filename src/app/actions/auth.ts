"use server";
import { googleSignInEnabled } from "@/lib/auth/providers";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import { DEV_COOKIE, signDevSession } from "@/lib/auth/dev-session";
import { rateLimit } from "@/lib/security/rate-limit";
import { hashIp } from "@/lib/security/crypto";

const safeNext = (n: unknown) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") ? n : "/profile");

export type AuthState = { error?: string; sent?: string } | null;

/** Turns a Supabase Auth email error into a message people can act on, and logs the real cause. */
function emailError(error: { message: string; code?: string; status?: number }, what: string): string {
  console.error(`[auth] ${what} failed`, { code: error.code, status: error.status, message: error.message });
  if (error.code === "over_email_send_rate_limit" || error.status === 429)
    return "We've hit our limit for sign-in emails for the moment. Please try again in a little while.";
  if (error.code === "email_address_not_authorized" || /not authorized/i.test(error.message))
    return "Sign-in emails can't be delivered to this address yet. Please try again later.";
  if (error.code === "user_already_exists") return "An account with this email already exists. Sign in instead.";
  return error.message || "We couldn't send the email. Please try again.";
}

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const email = z.string().trim().toLowerCase().email().safeParse(form.get("email"));
  if (!email.success) return { error: "Enter a valid email address." };
  const next = safeNext(form.get("next"));
  const password = String(form.get("password") ?? "");
  const fullName = String(form.get("fullName") ?? "").trim().slice(0, 120);
  const mode = form.get("mode") === "signup" ? "signup" : "signin";
  const ip = hashIp((await headers()).get("x-forwarded-for")?.split(",")[0]);
  if (!(await rateLimit(`auth:${ip}`, 10, 600)) || !(await rateLimit(`auth:${email.data}`, 6, 600))) return { error: "Too many attempts. Please wait a few minutes." };

  if (env.supabase.configured) {
    const supabase = await supabaseServer();
    if (password) {
      if (password.length < 10) return { error: "Use at least 10 characters for your password." };
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email: email.data, password, options: { data: { full_name: fullName || null }, emailRedirectTo: `${env.appUrl}/auth/callback?next=${encodeURIComponent(next)}` } });
        if (error) return { error: emailError(error, "sign-up") };
        // When email confirmation is off in Supabase, sign-up returns a session straight away.
        if (data.session) redirect(next);
        return { sent: `We've sent a confirmation link to ${email.data}.` };
      }
      const { error } = await supabase.auth.signInWithPassword({ email: email.data, password });
      if (error) return { error: "Email or password is incorrect." };
      redirect(next);
    }
    const { error } = await supabase.auth.signInWithOtp({ email: email.data, options: { emailRedirectTo: `${env.appUrl}/auth/callback?next=${encodeURIComponent(next)}`, data: { full_name: fullName || null } } });
    if (error) return { error: emailError(error, "magic link") };
    return { sent: `Check ${email.data} for a sign-in link.` };
  }

  if (env.devAuthEnabled) {
    // Local development only: sign in by email without verification.
    let [u] = await sql<{ id: string }[]>`select id from auth.users where email = ${email.data}`;
    if (!u) [u] = await sql<{ id: string }[]>`insert into auth.users (email, raw_user_meta_data) values (${email.data}, ${sql.json({ full_name: fullName || null })}) returning id`;
    const token = await signDevSession(u.id, email.data);
    (await cookies()).set(DEV_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
    redirect(next);
  }
  return { error: "Sign-in isn't configured. Set the Supabase environment variables." };
}

export async function signInWithGoogle(form: FormData) {
  const next = safeNext(form.get("next"));
  if (!env.supabase.configured || !(await googleSignInEnabled())) redirect(`/login?error=google_unavailable`);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${env.appUrl}/auth/callback?next=${encodeURIComponent(next)}` } });
  if (error || !data.url) redirect(`/login?error=google_unavailable`);
  redirect(data.url);
}

export async function signOut() {
  if (env.supabase.configured) await (await supabaseServer()).auth.signOut();
  (await cookies()).delete(DEV_COOKIE);
  redirect("/");
}
