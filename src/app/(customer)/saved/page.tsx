import type { Metadata } from "next";
import { Heart } from "lucide-react";
import { sql } from "@/lib/db";
import { requireViewer } from "@/lib/auth/session";
import { listEvents } from "@/lib/queries/events";
import { PageHeader } from "@/components/site/page-header";
import { EventRow } from "@/components/events/event-card";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Saved" };

export default async function SavedPage() {
  const v = await requireViewer("/saved");
  const ids = await sql<{ event_id: string }[]>`select event_id from saved_events where user_id = ${v.userId}`;
  const events = ids.length ? await listEvents({ ids: ids.map((r) => r.event_id), sort: "soonest", limit: 100 }) : [];
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-5 md:px-10">
      <PageHeader title="Saved" subtitle={events.length ? `${events.length} upcoming ${events.length === 1 ? "event" : "events"}` : undefined} />
      {events.length === 0 ? (
        <EmptyState icon={<Heart className="size-6" />} title="Nothing saved yet" body="Tap the heart on any event to keep it here. We'll remind you before tickets run out." action={<LinkButton href="/">Discover events</LinkButton>} />
      ) : (
        <ul className="flex flex-col">
          {events.map((e) => <li key={e.id}><EventRow event={e} saved /></li>)}
        </ul>
      )}
    </div>
  );
}
