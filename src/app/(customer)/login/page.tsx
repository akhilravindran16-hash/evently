import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { getSession } from "@/lib/auth/session";
import { LoginForm } from "@/components/site/login-form";
import { Logo } from "@/components/site/logo";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/profile";
  if (await getSession()) redirect(next);
  const reason = typeof sp.reason === "string" ? sp.reason : null;
  const error = sp.error === "link_expired" ? "That link has expired. Request a new one." : sp.error === "google_unavailable" ? "Google sign-in isn't available right now." : null;
  return (
    <div className="mx-auto flex min-h-[80dvh] max-w-md flex-col justify-center gap-8 px-5 py-12">
      <div className="flex flex-col gap-3">
        <Logo className="md:hidden" />
        <h1 className="text-headline font-bold">{sp.mode === "signup" ? "Create your account" : "Log in or sign up"}</h1>
        <p className="text-muted">{reason === "save" ? "Log in to save events and get reminders." : "Keep your tickets, saved events and bookings in one place."}</p>
      </div>
      <LoginForm next={next} defaultEmail={typeof sp.email === "string" ? sp.email : ""} mode={sp.mode === "signup" ? "signup" : "signin"} supabase={env.supabase.configured} devAuth={env.devAuthEnabled} initialError={error} />
    </div>
  );
}
