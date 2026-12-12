import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BadgeEuro, CalendarPlus, ScanLine, Ticket } from "lucide-react";
import { env } from "@/lib/env";
import { getSession } from "@/lib/auth/session";
import { googleSignInEnabled } from "@/lib/auth/providers";
import { LoginForm } from "@/components/site/login-form";
import { BrandMark } from "@/components/site/logo";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/profile";
  if (await getSession()) redirect(next);
  const reason = typeof sp.reason === "string" ? sp.reason : null;
  const error = sp.error === "link_expired" ? "That link has expired. Request a new one." : sp.error === "google_unavailable" ? "Google sign-in isn't available right now. Use your email instead." : null;
  const google = await googleSignInEnabled();
  const forOrganiser = next.startsWith("/organiser");
  return (
    <div className="md:grid md:min-h-[calc(100dvh-64px)] md:grid-cols-[1.05fr_1fr]">
      {/* Desktop: photo panel with the brand and what you get */}
      <aside className="relative isolate hidden flex-col justify-end overflow-hidden p-12 md:flex">
        <Image src="https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=1400&q=75" alt="" fill priority sizes="50vw" className="-z-10 object-cover" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/70 to-ink/20" />
        <BrandMark size="lg" tagline />
        <ul className="mt-8 flex flex-col gap-3 text-[15px] text-fg/90">
          <li className="flex items-center gap-3"><Ticket className="size-5 text-accent" />Tickets on your phone, ready to scan</li>
          <li className="flex items-center gap-3"><CalendarPlus className="size-5 text-accent" />Save events and get reminders</li>
          <li className="flex items-center gap-3"><BadgeEuro className="size-5 text-accent" />Clear prices, fees shown before you pay</li>
        </ul>
      </aside>

      <div className="mx-auto flex w-full max-w-md flex-col justify-center gap-7 px-5 py-12 md:py-16">
        <div className="flex flex-col gap-2">
          <BrandMark size="md" className="mb-3 md:hidden" />
          <h1 className="text-[2rem] leading-tight font-bold tracking-[-0.03em]">{sp.mode === "signup" ? "Create your account" : forOrganiser ? "Organiser sign in" : "Welcome back"}</h1>
          <p className="text-muted">{reason === "save" ? "Log in to save events and get reminders." : forOrganiser ? "Sign in to manage your events, tickets and payouts." : "Log in or sign up to keep your tickets in one place."}</p>
        </div>
        <div className="rounded-card border border-edge bg-surface p-5 md:p-6">
          <LoginForm next={next} defaultEmail={typeof sp.email === "string" ? sp.email : ""} mode={sp.mode === "signup" ? "signup" : "signin"} supabase={env.supabase.configured} devAuth={env.devAuthEnabled} initialError={error} google={google} />
        </div>
        {!forOrganiser ? (
          <Link href="/login?next=%2Forganiser" className="group flex items-center gap-4 rounded-card border border-edge bg-gradient-to-r from-accent/10 to-transparent p-4 transition hover:border-accent/50">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink"><ScanLine className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">For organisers</span>
              <span className="block text-sm text-muted">Sell tickets, run your seat map and scan guests in.</span>
            </span>
            <ArrowRight className="size-5 text-accent transition group-hover:translate-x-0.5" />
          </Link>
        ) : (
          <p className="text-center text-sm text-muted">New organiser? <Link href="/organiser/register" className="font-medium text-accent hover:underline">Create an organiser account</Link></p>
        )}
      </div>
    </div>
  );
}
