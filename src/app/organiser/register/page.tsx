import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { sql } from "@/lib/db";
import { requireViewer } from "@/lib/auth/session";
import { RegisterOrganiserForm } from "@/components/portal/register-form";

export const metadata: Metadata = { title: "Become an organiser" };

export default async function RegisterOrganiserPage() {
  const v = await requireViewer("/organiser/register");
  const countries = await sql<{ code: string; name: string }[]>`select code, name from countries where enabled order by name`;
  return (
    <div className="mx-auto grid min-h-dvh max-w-6xl gap-10 px-5 py-10 md:grid-cols-[1fr_1.2fr] md:py-16">
      <section className="flex flex-col gap-6">
        <Link href="/" className="text-[26px] font-bold tracking-[-0.04em]">Evently</Link>
        <h1 className="text-[2.4rem] leading-[1.05] font-bold tracking-[-0.04em]">Host events people love.</h1>
        <p className="text-lg text-muted">Sell tickets in minutes, get paid straight to your bank, and check guests in from your phone.</p>
        <ul className="flex flex-col gap-3">
          {["Free to start. We only charge when you sell a ticket.", "Payouts through Stripe, straight to your bank account.", "Scan tickets at the door with any phone.", "Clear fees, shown before your buyers pay."].map((t) => (
            <li key={t} className="flex gap-3"><span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-accent text-ink"><Check className="size-3.5" /></span>{t}</li>
          ))}
        </ul>
        {v.memberships.length ? <Link href="/organiser" className="text-sm text-muted underline">Back to your organiser portal</Link> : null}
      </section>
      <section className="rounded-sheet bg-surface p-5 md:p-8">
        <h2 className="mb-5 text-xl font-semibold">Create your organiser account</h2>
        <RegisterOrganiserForm countries={countries} email={v.email} name={v.fullName ?? ""} />
      </section>
    </div>
  );
}
