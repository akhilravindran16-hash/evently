import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, Bell, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { getViewer } from "@/lib/auth/session";
import { countEvents, dateWindow, getCategories, getCities, listEvents, savedEventIds, type EventFilters } from "@/lib/queries/events";
import { EventCard } from "@/components/events/event-card";
import { Logo } from "@/components/site/logo";
import { CityPicker } from "@/components/site/city-picker";
import { Splash } from "@/components/site/splash";
import { shortDay } from "@/lib/format";
import { DiscoverFilters } from "@/components/search/discover-filters";
import { SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

/** Licensed photography (Unsplash License), see docs/photo-credits.md. */
const ux = (id: string, w: number) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`;
const HERO = "1596807323443-a1528e2cd0ec";
const PAGE_SIZE = 12;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

export default async function DiscoverPage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const viewer = await getViewer();
  const city = decodeURIComponent((await cookies()).get("ev_city")?.value ?? "Dublin");
  const [categories, cities, saved] = await Promise.all([
    getCategories(),
    getCities(),
    savedEventIds(viewer?.userId),
  ]);
  const [[lead], near] = await Promise.all([listEvents({ featured: true, sort: "featured", limit: 1 }), listEvents({ city, limit: 8 })]);
  const cityNames = [...new Set([city, ...cities.map((c) => c.city).filter((c) => c !== "Online")])];

  // Discover all events: filters from the URL, paged.
  const page = Math.max(1, Math.min(50, Number(str(sp.page)) || 1));
  const f: EventFilters = { category: str(sp.dcat), city: str(sp.dcity), free: sp.dfree === "1", available: sp.davail === "1", sort: "soonest" };
  const when = str(sp.dwhen);
  if (when === "today" || when === "tomorrow" || when === "weekend" || when === "week" || when === "month") Object.assign(f, dateWindow(when));
  const max = Number(str(sp.dmax));
  if (max > 0) f.maxPrice = Math.round(max * 100);
  const [all, total] = await Promise.all([listEvents({ ...f, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }), countEvents(f)]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageHref = (n: number) => {
    const p = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][]);
    if (n > 1) p.set("page", String(n)); else p.delete("page");
    const qs = p.toString();
    return `/${qs ? `?${qs}` : ""}#discover`;
  };

  return (
    <div className="flex flex-col">
      <Splash />
      {/* Hero: matches the app home. Header, city, headline, search, Explore and the featured event. */}
      <section className="relative isolate overflow-hidden md:-mt-16">
        {/* Phones: the singer sits top-right behind the header, fading into the page; desktop: full bleed. */}
        <div className="absolute top-0 right-0 -z-10 h-[300px] w-[72%] md:inset-0 md:h-auto md:w-auto">
          <Image src={ux(HERO, 2000)} alt="A singer performing under purple stage lights" fill priority sizes="(max-width: 768px) 82vw, 100vw" className="object-cover object-[22%_10%] md:object-[70%_25%]" />
          <div className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-ink to-transparent md:hidden" />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-ink to-transparent md:hidden" />
        </div>
        <div className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-ink/90 via-ink/45 to-transparent md:block" />
        <div className="absolute inset-x-0 bottom-0 -z-10 hidden h-2/3 bg-gradient-to-t from-ink via-ink/85 to-transparent md:block" />
        <div className="page flex items-center justify-between pt-[calc(var(--safe-top)+14px)] md:hidden">
          <Logo size="md" className="[&_img]:!h-[30px]" />
          <Link href={viewer ? "/notifications" : "/login"} aria-label="Notifications" className="flex size-10 items-center justify-center"><Bell className="size-6" /></Link>
        </div>
        <div className="page flex flex-col gap-3 pt-3 pb-5 md:gap-6 md:pt-32 md:pb-16">
          <CityPicker city={city} cities={cityNames} className="h-8 self-start bg-black/45 px-3 text-[13px]" />
          <h1 className="mt-4 max-w-[10ch] text-[1.9rem] leading-[1.02] font-bold tracking-[-0.035em] md:mt-6 md:text-hero">Indian Events in Ireland</h1>
          <p className="max-w-[30ch] text-[14px] leading-snug text-fg/85 md:max-w-md md:text-xl">Concerts, dramas and cultural shows from leading Indian artists.</p>
          <form action="/events" role="search" className="flex w-full max-w-xl flex-col gap-3 md:mt-2">
            <label className="flex h-11 items-center gap-3 rounded-control bg-fg px-4 text-ink">
              <Search className="size-5 text-ink" aria-hidden />
              <input name="q" aria-label="Search artists, shows, events" placeholder="Search artists, shows, events..." className="h-full w-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#555]" />
            </label>
            <button className="inline-flex h-11 items-center justify-center gap-2 rounded-control bg-accent text-[16px] font-semibold text-accent-ink transition hover:brightness-105 active:scale-[.99]">
              Explore events <ArrowRight className="size-5" />
            </button>
          </form>
          {lead ? (
            <Link href={`/event/${lead.slug}`} className="flex max-w-xl items-center gap-3 rounded-control bg-surface/90 p-2 pr-4 ring-1 ring-edge backdrop-blur transition hover:ring-white/25">
              <span className="relative size-[56px] shrink-0 overflow-hidden rounded-[10px] bg-raised md:h-[70px] md:w-[120px]">{lead.cover_image_url ? <Image src={lead.cover_image_url} alt="" fill sizes="120px" className="object-cover" /> : null}</span>
              <span className="min-w-0">
                <span className="block text-[13px] font-medium text-accent">Featured</span>
                <span className="line-clamp-2 block font-semibold leading-tight">{lead.title}</span>
                <span className="block truncate text-[13px] text-muted">{shortDay(lead.starts_at, lead.timezone)} · {lead.city}</span>
              </span>
            </Link>
          ) : null}
        </div>
      </section>

      <div className="page flex flex-col gap-9 pt-6 md:gap-20 md:pt-10">
        {/* Coming up near you */}
        <section className="flex flex-col gap-5 md:gap-7" aria-label={`Coming up in ${city}`}>
          <SectionHeader eyebrow="Near you" title={`Coming up in ${city}`} action={<Link href={`/search?city=${encodeURIComponent(city)}`} className="flex items-center gap-1 text-sm font-medium text-fg/85 hover:text-accent">See all events <ChevronRight className="size-4" /></Link>} />
          {near.length ? (
            <div className="snap-row -mx-5 md:mx-0 md:grid md:grid-cols-4 md:gap-x-6 md:gap-y-10 md:overflow-visible md:px-0">
              {near.map((e) => <EventCard key={e.id} event={e} saved={saved.has(e.id)} className="w-[42vw] max-w-52 md:w-auto md:max-w-none" compact />)}
            </div>
          ) : (
            <EmptyState title={`Nothing listed in ${city} yet`} body="Pick another city or browse everything below." action={<LinkButton href="#discover" variant="secondary">Browse all events</LinkButton>} />
          )}
        </section>

        {/* Discover all events */}
        <section id="discover" className="flex scroll-mt-24 flex-col gap-5 md:gap-7" aria-label="Discover all events">
          <SectionHeader eyebrow="Discover" title="All live events" action={<span className="text-sm text-muted" aria-live="polite">{total} {total === 1 ? "event" : "events"}</span>} />
          <DiscoverFilters categories={categories.map((c) => ({ slug: c.slug, name: c.name }))} cities={cityNames} city={city} />
          {all.length ? (
            <div className="grid grid-cols-2 gap-x-3 gap-y-6 md:gap-x-6 md:gap-y-9 lg:grid-cols-4">
              {all.map((e) => <EventCard key={e.id} event={e} saved={saved.has(e.id)} compact sizes="(max-width: 640px) 45vw, (max-width: 1024px) 45vw, 300px" />)}
            </div>
          ) : (
            <EmptyState title="No events match these filters" body="Try another date or city, or clear the filters." action={<LinkButton href="/#discover" variant="secondary">Clear filters</LinkButton>} />
          )}
          {pages > 1 ? (
            <nav aria-label="Pages" className="flex items-center justify-center gap-2 pt-2">
              {page > 1 ? <Link href={pageHref(page - 1)} scroll={false} className="flex h-11 items-center gap-1 rounded-full border border-edge px-4 text-sm font-medium hover:bg-raised"><ChevronLeft className="size-4" /> Previous</Link> : null}
              <span className="px-3 text-sm text-muted">Page {page} of {pages}</span>
              {page < pages ? <Link href={pageHref(page + 1)} scroll={false} className="flex h-11 items-center gap-1 rounded-full border border-edge px-4 text-sm font-medium hover:bg-raised">Next <ChevronRight className="size-4" /></Link> : null}
            </nav>
          ) : null}
        </section>
      </div>
    </div>
  );
}
