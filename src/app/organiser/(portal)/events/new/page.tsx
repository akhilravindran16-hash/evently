import type { Metadata } from "next";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { STEPS } from "@/lib/organiser/events";
import { BasicsStep, Stepper } from "@/components/organiser/wizard";

export const metadata: Metadata = { title: "Create event" };

export default async function NewEventPage() {
  await requireOrganiser(["owner", "admin", "staff"]);
  const categories = await sql<{ id: number; name: string }[]>`select id, name from event_categories where active order by sort`;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-[28px] font-semibold tracking-tight">Create event</h1>
      <Stepper steps={STEPS} current={1} done={STEPS.map(() => false)} />
      <section className="rounded-card bg-surface p-5 md:p-7"><h2 className="mb-5 text-xl font-semibold">Basics</h2><BasicsStep categories={categories} /></section>
    </div>
  );
}
