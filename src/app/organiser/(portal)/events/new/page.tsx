import type { Metadata } from "next";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { QuickCreate, ThreeSteps } from "@/components/organiser/quick-create";
import { BackButton } from "@/components/events/back-button";

export const metadata: Metadata = { title: "Create event" };

export default async function NewEventPage() {
  const { organiserId } = await requireOrganiser(["owner", "admin", "staff"]);
  const [categories, venues] = await Promise.all([
    sql<{ id: number; name: string }[]>`select id, name from event_categories where active order by sort`,
    // Venues this organiser has used before, most recent first.
    sql<{ name: string; city: string }[]>`
      select location_name as name, city from events
      where organiser_id = ${organiserId} and location_type = 'venue' and location_name is not null and city is not null
      group by location_name, city order by max(created_at) desc limit 20`,
  ]);
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <header className="relative flex h-11 items-center justify-center md:justify-start">
        <BackButton fallback="/organiser/events" className="absolute left-0 bg-transparent backdrop-blur-none md:hidden" />
        <h1 className="text-[22px] font-bold tracking-tight md:text-[28px]">Create Event</h1>
      </header>
      <div className="flex justify-center md:justify-start"><ThreeSteps current={1} /></div>
      <QuickCreate categories={categories} venues={venues} />
    </div>
  );
}
