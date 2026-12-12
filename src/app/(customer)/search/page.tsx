import type { Metadata } from "next";
import { Suspense } from "react";
import { sql } from "@/lib/db";
import { getViewer } from "@/lib/auth/session";
import { dateWindow, getCategories, listEvents, savedEventIds, type EventFilters } from "@/lib/queries/events";
import { EventRow, EventCard } from "@/components/events/event-card";
import { SearchControls } from "@/components/search/search-controls";
import { LazyMap } from "@/components/events/lazy-map";
import { EmptyState, RowSkeleton } from "@/components/ui/states";
import Link from "next/link";
import { List, Map as MapIcon, SearchX } from "lucide-react";

export const metadata: Metadata = { title: "Search events" };

type SP = Record<string, string | string[] | undefined>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

function filtersFrom(sp: SP): EventFilters {
  const f: EventFilters = { limit: 60 };
  f.q = str(sp.q)?.slice(0, 100);
  f.category = str(sp.category);
  f.city = str(sp.city);
  const when = str(sp.when);
  if (when === "today" || when === "tomorrow" || when === "weekend" || when === "week" || when === "month") Object.assign(f, dateWindow(when));
  const from = str(sp.from), to = str(sp.to);
  if (from && !Number.isNaN(Date.parse(from))) f.from = new Date(from);
  if (to && !Number.isNaN(Date.parse(to))) f.to = new Date(new Date(to).getTime() + 86400000);
  if (sp.free === "1") f.free = true;
  const max = Number(str(sp.max));
  if (max > 0) f.maxPrice = Math.round(max * 100);
  const near = str(sp.near)?.split(",").map(Number);
  if (near?.length === 2 && near.every(Number.isFinite)) f.near = { lat: near[0], lng: near[1], km: Number(str(sp.km)) || 25 };
  const sort = str(sp.sort);
  f.sort = (["popular", "trending", "newest", "featured", "soonest"].includes(sort ?? "") ? sort : f.q ? "relevance" : f.near ? "distance" : "soonest") as EventFilters["sort"];
  return f;
}

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const sp = await searchParams;
  const [categories, trending] = await Promise.all([
    getCategories(),
    sql<{ query: string }[]>`select query from search_queries where day > current_date - 7 group by query order by sum(count) desc limit 8`,
  ]);
  const q = str(sp.q);
  if (q && q.length >= 2) {
    await sql`insert into search_queries (query) values (${q.toLowerCase().slice(0, 60)}) on conflict (query, day) do update set count = search_queries.count + 1`;
  }
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-5 pt-[calc(var(--safe-top)+20px)] md:px-10 md:pt-10">
      <h1 className="text-[2rem] leading-tight font-bold tracking-[-0.03em]">Search events</h1>
      <SearchControls categories={categories.map((c) => ({ slug: c.slug, name: c.name }))} trending={trending.map((t) => t.query)} />
      <Suspense key={JSON.stringify(sp)} fallback={<RowSkeleton count={5} />}>
        <Results sp={sp} />
      </Suspense>
    </div>
  );
}

async function Results({ sp }: { sp: SP }) {
  const viewer = await getViewer();
  const f = filtersFrom(sp);
  const [events, saved] = await Promise.all([listEvents(f), savedEventIds(viewer?.userId)]);
  const view = sp.view === "map" ? "map" : "list";
  const points = events.filter((e) => e.lat != null && e.lng != null && e.location_type !== "private").map((e) => ({ id: e.id, lat: e.lat!, lng: e.lng!, title: e.title, href: `/event/${e.slug}`, label: e.min_price === 0 ? "Free" : e.min_price != null ? `€${Math.round(e.min_price / 100)}` : undefined }));
  if (events.length === 0) {
    return <EmptyState icon={<SearchX className="size-6" />} title="No events found" body="Try a different date, widen the price range or search another city." />;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between py-1">
        <p className="text-[15px] text-fg/90" aria-live="polite">{events.length === 60 ? "60+" : events.length} events</p>
        <Link href={`/search?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => typeof v === "string")) as Record<string, string>, view: view === "map" ? "list" : "map" })}`} className="flex h-9 items-center gap-2 rounded-full border border-white/10 bg-raised px-4 text-sm font-medium">
          {view === "map" ? <List className="size-4" /> : <MapIcon className="size-4" />}{view === "map" ? "List" : "Map"}
        </Link>
      </div>
      {view === "map" ? (
        <div className="flex flex-col gap-4">
          <div className="h-[55dvh] overflow-hidden rounded-card"><LazyMap points={points} className="h-full w-full" /></div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{events.map((e) => <EventCard key={e.id} event={e} saved={saved.has(e.id)} />)}</div>
        </div>
      ) : (
        <div className="flex flex-col md:grid md:grid-cols-2 md:gap-x-10">{events.map((e) => <EventRow key={e.id} event={e} saved={saved.has(e.id)} />)}</div>
      )}
    </div>
  );
}
