import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, Bell, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { getViewer } from "@/lib/auth/session";
import { countEvents, dateWindow, getCategories, getCities, listEvents, savedEventIds, type EventFilters } from "@/lib/queries/events";
import { EventCard, FeatureCard } from "@/components/events/event-card";
import { CityPicker } from "@/components/site/city-picker";
import { Logo } from "@/components/site/logo";
import { DiscoverFilters } from "@/components/search/discover-filters";
import { SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/** Licensed photography (Unsplash License), see docs/photo-credits.md. */
const ux = (id: string, w: number) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`;
const HERO = "1533174072545-7a4b6ad7a6c3";
const CATEGORY_PHOTOS: Record<string, string> = {
  concerts: "1516450360452-9312f5e86fc7", festivals: "1787169143208-455decfe5da7", theatre: "1576724196706-3f23f51ea351",
  comedy: "1527224857830-43a7acc85260", "live-shows": "1761747471006-6e5e533e5b6b", sports: "1552072092-7f9b8d63efcb",
};
const PAGE_SIZE = 12;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

export default async function DiscoverPage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const viewer = await getViewer();
  const city = decodeURIComponent((await cookies()).get("ev_city")?.value ?? "Dublin");
  const [featured, categories, cities, saved] = await Promise.all([
    listEvents({ featured: true, sort: "featured", limit: 5 }),
    getCategories(),
    getCities(),
    savedEventIds(viewer?.userId),
  ]);
  // "Coming up near you" never repeats the featured events.
  const near = await listEvents({ city, limit: 8, excludeIds: featured.map((e) => e.id) });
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

  const [lead, ...secondary] = featured;

  return (
    <div className="flex flex-col">
      {/* Mobile app header */}
      <div className="page flex items-center justify-between pt-[calc(var(--safe-top)+14px)] pb-3 md:hidden">
        <Logo tagline size="sm" className="[&_img]:!h-[30px]" />
        <Link href={viewer ? "/notifications" : "/login"} aria-label="Notifications" className="flex size-11 items-center justify-center rounded-full bg-white/5"><Bell className="size-5" /></Link>
      </div>

      {/* Cinematic hero */}
      <section className="relative isolate md:-mt-16">
        <div className="relative mx-4 overflow-hidden rounded-card md:mx-0 md:rounded-none">
          <Image src={ux(HERO, 2400)} alt="A crowd under stage lights and confetti at a concert" fill priority sizes="100vw" className="-z-10 object-cover object-[50%_35%]" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/55 to-ink/20 md:bg-gradient-to-r md:from-ink/95 md:via-ink/60 md:to-ink/10" />
          <div className="absolute inset-x-0 bottom-0 -z-10 hidden h-48 bg-gradient-to-t from-ink to-transparent md:block" />
          <div className="page flex min-h-[460px] flex-col justify-end gap-5 py-7 md:min-h-[min(760px,88svh)] md:justify-center md:gap-7 md:pt-28 md:pb-24">
            <span className="eyebrow text-accent">Live in Ireland &amp; the UK</span>
            <h1 className="max-w-[14ch] text-[2.6rem] leading-[0.98] font-bold tracking-[-0.045em] md:text-hero">Your next live moment starts here.</h1>
            <p className="max-w-xl text-[15px] leading-relaxed text-fg/85 md:text-xl">Discover extraordinary concerts, festivals, theatre and live entertainment across Ireland and the UK.</p>
            <form action="/search" role="search" className="flex w-full max-w-2xl flex-col gap-2.5 md:flex-row md:items-center md:gap-3 md:rounded-full md:bg-white/8 md:p-2 md:ring-1 md:ring-white/12 md:backdrop-blur-xl">
              <label className="flex h-13 items-center gap-3 rounded-full bg-fg px-5 text-ink md:h-12 md:flex-1">
                <Search className="size-5 text-[#555]" aria-hidden />
                <input name="q" aria-label="Search events" placeholder="Artists, shows, venues…" className="h-full w-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#666]" />
              </label>
              <div className="flex gap-2.5">
                <CityPicker city={city} cities={cityNames} className="h-13 shrink-0 justify-center bg-white/10 px-5 md:h-12" />
                <button className="inline-flex h-13 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-accent px-6 text-[15px] font-semibold text-accent-ink transition hover:brightness-105 active:scale-[.98] md:h-12 md:flex-none">
                  Explore events <ArrowRight className="size-4" />
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      <div className="page flex flex-col gap-14 pt-10 md:gap-24 md:pt-6">
        {/* Six categories */}
        <nav aria-label="Categories" className="grid grid-cols-3 gap-2.5 md:grid-cols-6 md:gap-4">
          {categories.map((c) => (
            <Link key={c.slug} href={`/search?category=${c.slug}`} className="group relative isolate flex aspect-[5/4] items-end overflow-hidden rounded-control p-3 ring-1 ring-edge transition hover:ring-white/25 md:aspect-[4/3] md:p-4">
              {CATEGORY_PHOTOS[c.slug] ? <Image src={ux(CATEGORY_PHOTOS[c.slug], 600)} alt="" fill sizes="(max-width: 768px) 33vw, 220px" className="-z-10 object-cover transition duration-500 group-hover:scale-105" /> : null}
              <span className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/35 to-black/10" />
              <span className="text-[14px] font-semibold tracking-tight md:text-[17px]">{c.name}</span>
            </Link>
          ))}
        </nav>

        {/* Featured: one lead and up to four secondary, no repeats */}
        {lead ? (
          <section className="flex flex-col gap-5 md:gap-7" aria-labelledby="featured">
            <SectionHeader eyebrow="Featured" title="Don't miss these" action={<Link href="/search?sort=featured" className="flex items-center gap-1 text-sm font-medium text-fg/85 hover:text-accent">View all <ChevronRight className="size-4" /></Link>} />
            <div className="grid gap-4 md:grid-cols-12 md:gap-6">
              <FeatureCard event={lead} saved={saved.has(lead.id)} priority className="md:col-span-7" />
              <div className={cn("grid gap-x-4 gap-y-7 md:col-span-5 md:gap-x-6", secondary.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
                {secondary.slice(0, 4).map((e) => <EventCard key={e.id} event={e} saved={saved.has(e.id)} sizes="(max-width: 768px) 50vw, 20vw" />)}
              </div>
            </div>
          </section>
        ) : null}

        {/* Coming up near you */}
        <section className="flex flex-col gap-5 md:gap-7" aria-label={`Coming up in ${city}`}>
          <SectionHeader eyebrow="Near you" title={`Coming up in ${city}`} action={<Link href={`/search?city=${encodeURIComponent(city)}`} className="flex items-center gap-1 text-sm font-medium text-fg/85 hover:text-accent">See all events <ChevronRight className="size-4" /></Link>} />
          {near.length ? (
            <div className="snap-row -mx-5 md:mx-0 md:grid md:grid-cols-4 md:gap-x-6 md:gap-y-10 md:overflow-visible md:px-0">
              {near.map((e) => <EventCard key={e.id} event={e} saved={saved.has(e.id)} className="w-[72vw] max-w-80 md:w-auto md:max-w-none" />)}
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
            <div className="grid grid-cols-1 gap-x-6 gap-y-9 xs:grid-cols-2 lg:grid-cols-4">
              {all.map((e) => <EventCard key={e.id} event={e} saved={saved.has(e.id)} sizes="(max-width: 640px) 90vw, (max-width: 1024px) 45vw, 300px" />)}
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

        {/* Organiser call to action */}
        <section className="relative isolate overflow-hidden rounded-card p-8 ring-1 ring-edge md:flex md:items-center md:justify-between md:p-14">
          <Image src={ux("1470229722913-7c0e2dbbafd3", 1600)} alt="" fill sizes="100vw" className="-z-10 object-cover opacity-60" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ink via-ink/85 to-ink/40" />
          <div className="flex max-w-lg flex-col gap-3">
            <span className="eyebrow text-accent">For organisers</span>
            <h2 className="text-headline font-bold">Sell out your next show</h2>
            <p className="text-[15px] leading-relaxed text-fg/80">Concerts, theatre, comedy and festivals. General admission or reserved seating, paid straight to your Stripe account.</p>
          </div>
          <LinkButton href="/organiser/register" size="lg" className="mt-6 md:mt-0">Start selling tickets</LinkButton>
        </section>
      </div>
    </div>
  );
}
