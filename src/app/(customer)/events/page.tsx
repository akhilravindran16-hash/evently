import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getViewer } from "@/lib/auth/session";
import { dateWindow, getCategories, listEvents, savedEventIds, type EventFilters } from "@/lib/queries/events";
import { EventRow } from "@/components/events/event-card";
import { EventsFilters } from "@/components/search/events-filters";
import { BackButton } from "@/components/events/back-button";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Events" };
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** Events in the chosen city as a list: Date, Category and Price filters, newest first. */
export default async function EventsPage({ searchParams }: PageProps<"/events">) {
  const sp = await searchParams;
  const [viewer, jar, categories] = await Promise.all([getViewer(), cookies(), getCategories()]);
  const city = str(sp.city) ?? decodeURIComponent(jar.get("ev_city")?.value ?? "Dublin");
  const q = str(sp.q)?.slice(0, 100);
  // A search covers every city; browsing shows the chosen one.
  const f: EventFilters = { q, city: q ? undefined : city, category: str(sp.category), sort: q ? "relevance" : "soonest", limit: 60 };
  const when = str(sp.when);
  if (when === "today" || when === "tomorrow" || when === "weekend" || when === "week" || when === "month") Object.assign(f, dateWindow(when));
  const max = Number(str(sp.max));
  if (max > 0) f.maxPrice = Math.round(max * 100);
  const [events, saved] = await Promise.all([listEvents(f), savedEventIds(viewer?.userId)]);
  return (
    <div className="page flex flex-col gap-4 pt-[calc(var(--safe-top)+10px)] md:max-w-3xl md:pt-10">
      <header className="relative flex h-11 items-center gap-2">
        <BackButton fallback="/" className="-ml-2 bg-transparent backdrop-blur-none" />
        <h1 className="truncate text-[20px] font-semibold tracking-tight">{q ? <>Results for &ldquo;{q}&rdquo;</> : `Events in ${city}`}</h1>
      </header>
      <EventsFilters categories={categories.map((c) => ({ slug: c.slug, name: c.name }))} />
      {events.length ? (
        <div className="flex flex-col">{events.map((e) => <EventRow key={e.id} event={e} saved={saved.has(e.id)} />)}</div>
      ) : (
        <EmptyState title="No events match" body="Try another date, category or price." action={<LinkButton href="/events" variant="secondary">Clear filters</LinkButton>} />
      )}
    </div>
  );
}
