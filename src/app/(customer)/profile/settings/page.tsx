import type { Metadata } from "next";
import { Download } from "lucide-react";
import { sql } from "@/lib/db";
import { requireViewer } from "@/lib/auth/session";
import { BackButton } from "@/components/events/back-button";
import { DeleteAccountForm, ProfileForm } from "@/components/site/profile-forms";
import { PushToggle } from "@/components/site/push-toggle";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Account & privacy" };

export default async function SettingsPage() {
  const v = await requireViewer("/profile/settings");
  const [p] = await sql<{ full_name: string | null; email: string; phone: string | null; city: string | null; marketing_consent: boolean; notify_email: boolean; analytics_consent: boolean }[]>`
    select full_name, email, phone, city, marketing_consent, notify_email, analytics_consent from profiles where id = ${v.userId}`;
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6 px-5 pb-12">
      <header className="relative flex h-14 items-center justify-center md:mt-6">
        <div className="absolute left-0"><BackButton fallback="/profile" /></div>
        <h1 className="text-lg font-semibold">Account & privacy</h1>
      </header>
      <section className="rounded-card bg-surface p-5"><ProfileForm p={p ?? { full_name: v.fullName, email: v.email, phone: null, city: null, marketing_consent: false, notify_email: true, analytics_consent: false }} /></section>
      <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
        <h2 className="font-semibold">Push notifications</h2>
        <p className="text-sm text-muted">Get booking confirmations, transfers and event changes on this device.</p>
        <PushToggle publicKey={env.push.configured ? env.push.publicKey : ""} />
      </section>
      <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
        <h2 className="font-semibold">Your data</h2>
        <p className="text-sm text-muted">Download a copy of everything we hold about you: profile, bookings, tickets, saved events and consent history.</p>
        <a href="/api/me/export" className="flex h-11 items-center justify-center gap-2 rounded-full border border-white/15 text-sm font-medium hover:bg-raised"><Download className="size-4" />Download my data</a>
      </section>
      <section className="flex flex-col gap-3 rounded-card border border-danger/30 bg-surface p-5">
        <h2 className="font-semibold">Delete account</h2>
        <DeleteAccountForm />
      </section>
    </div>
  );
}
