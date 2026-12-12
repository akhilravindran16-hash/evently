import type { Metadata } from "next";
import { Suspense } from "react";
import { sql } from "@/lib/db";
import { getViewer } from "@/lib/auth/session";
import { dateWindow, getCategories, listEvents, popularArtists, savedEventIds, type EventFilters } from "@/lib/queries/events";
import Image from "next/image";
import { cookies } from "next/headers";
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
  if (sp.avail === "1") f.available = true;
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
  const [categories, trending, artists, jar] = await Promise.all([
    getCategories(),
    sql<{ query: string }[]>`select query from search_queries where day > current_date - 7 group by query order by sum(count) desc limit 8`,
    popularArtists(12),
    cookies(),
  ]);
  const city = decodeURIComponent(jar.get("ev_city")?.value ?? "Dublin");
  const q = str(sp.q);
  if (q && q.length >= 2) {
    await sql`insert into search_queries (query) values (${q.toLowerCase().slice(0, 60)}) on conflict (query, day) do update set count = search_queries.count + 1`;
  }
  const browsing = !Object.entries(sp).some(([k, v]) => k !== "view" && typeof v === "string" && v);
  return (
    <div className="page flex flex-col gap-6 pt-[calc(var(--safe-top)+20px)] md:max-w-6xl md:pt-12">
      <div className="flex flex-col gap-2">
        <span className="eyebrow">Search</span>
        <h1 className="text-[2rem] leading-tight font-bold tracking-[-0.035em] md:text-[2.75rem]">{q ? <>Results for &ldquo;{q}&rdquo;</> : "Find your next show"}</h1>
      </div>
      <SearchControls categories={categories.map((c) => ({ slug: c.slug, name: c.name }))} trending={trending.map((t) => t.query)} />
      {browsing ? (
        <>
          {artists.length ? (
            <section className="flex flex-col gap-3" aria-label="Popular artists">
              <h2 className="text-title font-semibold">Popular artists</h2>
              <div className="snap-row -mx-5 md:mx-0 md:px-0">
                {artists.map((a) => (
                  <Link key={a.name} href={`/search?q=${encodeURIComponent(a.name)}`} className="flex w-24 flex-col items-center gap-2 text-center md:w-28">
                    <span className="relative flex size-20 items-center justify-center overflow-hidden rounded-full bg-raised text-2xl font-bold text-accent ring-1 ring-edge md:size-24">
                      {a.image_url ? <Image src={a.image_url} alt="" fill sizes="96px" className="object-cover" /> : a.name.slice(0, 1)}
                    </span>
                    <span className="line-clamp-2 text-[13px] leading-tight font-medium">{a.name}</span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Link href={`/search?city=${encodeURIComponent(city)}`} className="inline-flex h-10 items-center rounded-full border border-edge bg-raised px-4 text-sm font-medium hover:border-white/20">Near you in {city}</Link>
            <Link href="/search?when=weekend" className="inline-flex h-10 items-center rounded-full border border-edge bg-raised px-4 text-sm font-medium hover:border-white/20">This weekend</Link>
            <Link href="/search?sort=newest" className="inline-flex h-10 items-center rounded-full border border-edge bg-raised px-4 text-sm font-medium hover:border-white/20">Just announced</Link>
          </div>
          <h2 className="text-title font-semibold">Upcoming performances</h2>
        </>
      ) : null}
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
        <Link href={`/search?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => typeof v === "string")) as Record<string, string>, view: view === "map" ? "list" : "map" })}`} className="flex h-10 items-center gap-2 rounded-full border border-edge bg-raised px-4 text-sm font-medium hover:border-white/20">
          {view === "map" ? <List className="size-4" /> : <MapIcon className="size-4" />}{view === "map" ? "List" : "Map"}
        </Link>
      </div>
      {view === "map" ? (
        <div className="flex flex-col gap-4">
          <div className="h-[55dvh] overflow-hidden rounded-card"><LazyMap points={points} className="h-full w-full" /></div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{events.map((e) => <EventCard key={e.id} event={e} saved={saved.has(e.id)} />)}</div>
        </div>
      ) : (
        <>
          <div className="flex flex-col md:hidden">{events.map((e) => <EventRow key={e.id} event={e} saved={saved.has(e.id)} />)}</div>
          <div className="hidden gap-x-6 gap-y-9 md:grid md:grid-cols-3 lg:grid-cols-4">{events.map((e) => <EventCard key={e.id} event={e} saved={saved.has(e.id)} />)}</div>
        </>
      )}
    </div>
  );
}
