import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, Bell, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Drama, Laugh, MapPin, MicVocal, PartyPopper, Search } from "lucide-react";
import { getViewer } from "@/lib/auth/session";
import { countEvents, dateWindow, getCategories, getCities, listEvents, savedEventIds, type EventFilters } from "@/lib/queries/events";
import { EventCard, FeaturedTile } from "@/components/events/event-card";
import { Logo } from "@/components/site/logo";
import { CityPicker } from "@/components/site/city-picker";
import { shortDay } from "@/lib/format";
import { DiscoverFilters } from "@/components/search/discover-filters";
import { WHEN } from "@/lib/filter-options";
import { SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

/** Licensed photography (Unsplash License), see docs/photo-credits.md. */
const ux = (id: string, w: number) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`;
const HERO = "1596807323443-a1528e2cd0ec";
const PAGE_SIZE = 12;
const TILES = [
  { slug: "concerts", sub: "Live music & performances", icon: MicVocal, img: "1516450360452-9312f5e86fc7" },
  { slug: "theatre", sub: "Plays & stage productions", icon: Drama, img: "1503095396549-807759245b35" },
  { slug: "comedy", sub: "Stand-up & comedy nights", icon: Laugh, img: "1527224857830-43a7acc85260" },
  { slug: "festivals", sub: "Festivals & special events", icon: PartyPopper, img: "1533174072545-7a4b6ad7a6c3" },
];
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
  const [featuredRaw, near, soon] = await Promise.all([listEvents({ featured: true, sort: "featured", limit: 4 }), listEvents({ city, limit: 8 }), listEvents({ sort: "soonest", limit: 8 })]);
  const lead = featuredRaw[0];
  // Four featured cards on desktop, topped up with the soonest events if fewer are featured.
  const featured = [...featuredRaw, ...soon.filter((e) => !featuredRaw.some((f) => f.id === e.id))].slice(0, 4);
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

  const whenOpts = WHEN.filter((o) => o.v);
  return (
    <div className="flex flex-col">
      {/* Phones: compact hero so "Coming up" shows on the first screen. */}
      <section className="relative isolate overflow-hidden md:hidden">
        <div className="absolute top-0 right-0 -z-10 h-[250px] w-[70%]">
          <Image src={ux(HERO, 900)} alt="A singer performing under purple stage lights" fill priority sizes="70vw" className="object-cover object-[22%_10%]" />
          <div className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-ink to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-ink to-transparent" />
        </div>
        <div className="page flex items-center justify-between gap-3 pt-[calc(var(--safe-top)+10px)]">
          <Logo size="md" className="[&_img]:!h-[26px]" />
          <div className="flex items-center gap-1">
            <CityPicker city={city} cities={cityNames} className="h-8 bg-black/45 px-3 text-[13px]" />
            <Link href={viewer ? "/notifications" : "/login"} aria-label="Notifications" className="flex size-9 items-center justify-center"><Bell className="size-5" /></Link>
          </div>
        </div>
        <div className="page flex flex-col gap-2.5 pt-14 pb-3">
          <h1 className="max-w-[9ch] text-[1.85rem] leading-[1.02] font-bold tracking-[-0.035em]">Exciting Events in Ireland</h1>
          <p className="max-w-[28ch] text-[13px] leading-snug text-fg/85">Concerts, comedy, theatre and festivals, all in one place.</p>
          <form action="/events" role="search" className="mt-1 flex gap-2">
            <label className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-control bg-fg px-3.5 text-ink">
              <Search className="size-[18px] shrink-0" aria-hidden />
              <input name="q" aria-label="Search artists, shows, events" placeholder="Search artists, shows, events..." className="h-full w-full min-w-0 bg-transparent text-[14px] outline-none placeholder:text-[#555]" />
            </label>
            <button aria-label="Explore events" className="flex h-11 shrink-0 items-center gap-1.5 rounded-control bg-accent px-4 text-[14px] font-semibold text-accent-ink">Explore <ArrowRight className="size-4" /></button>
          </form>
          {lead ? (
            <Link href={`/event/${lead.slug}`} className="flex items-center gap-3 rounded-control bg-surface/90 p-1.5 pr-3 ring-1 ring-edge">
              <span className="relative size-11 shrink-0 overflow-hidden rounded-[9px] bg-raised">{lead.cover_image_url ? <Image src={lead.cover_image_url} alt="" fill sizes="44px" className="object-cover" /> : null}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold leading-tight"><span className="text-accent">Featured</span> · {lead.title}</span>
                <span className="block truncate text-[12px] text-muted">{shortDay(lead.starts_at, lead.timezone)} · {lead.city}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted" />
            </Link>
          ) : null}
        </div>
      </section>

      {/* Desktop: hero with one search bar (text, city, date), category tiles and featured events. */}
      <section className="relative isolate hidden overflow-hidden md:block">
        <div className="absolute inset-y-0 right-0 -z-10 w-[58%]">
          <Image src={ux(HERO, 1800)} alt="A singer performing under purple stage lights" fill priority sizes="60vw" className="object-cover object-[50%_35%]" />
          <div className="absolute inset-y-0 left-0 w-2/3 bg-gradient-to-r from-ink via-ink/60 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-ink to-transparent" />
        </div>
        <div className="page flex flex-col gap-5 pt-14 pb-12 lg:pt-16">
          <p className="flex items-center gap-3 text-[13px] font-semibold tracking-[0.14em] uppercase"><span className="h-px w-8 bg-accent" />Exciting events in Ireland</p>
          <h1 className="text-[3rem] leading-[1.02] font-bold tracking-[-0.035em] lg:text-[3.5rem]">Discover Exciting<br /><span className="text-accent">Live Events</span> in Ireland</h1>
          <p className="max-w-md text-lg leading-snug text-fg/85">Concerts, comedy, theatre and festivals from the best performers, all in one place.</p>
          <form action="/events" role="search" className="mt-2 flex h-14 max-w-3xl items-center rounded-control bg-fg p-1.5 text-ink shadow-float">
            <label className="flex h-full min-w-0 flex-1 items-center gap-3 px-3">
              <Search className="size-5 shrink-0" aria-hidden />
              <input name="q" aria-label="Search events, artists or venues" placeholder="Search events, artists or venues..." className="h-full w-full min-w-0 bg-transparent text-[15px] outline-none placeholder:text-[#666]" />
            </label>
            <label className="relative flex h-full items-center gap-2 border-l border-black/10 px-4">
              <MapPin className="size-[18px]" aria-hidden />
              <select name="city" aria-label="City" defaultValue={city} className="h-full appearance-none bg-transparent pr-6 text-[15px] outline-none">
                {cityNames.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 size-4" aria-hidden />
            </label>
            <label className="relative flex h-full items-center gap-2 border-l border-black/10 px-4">
              <CalendarDays className="size-[18px]" aria-hidden />
              <select name="when" aria-label="Date" defaultValue="" className="h-full appearance-none bg-transparent pr-6 text-[15px] outline-none">
                <option value="">All Dates</option>
                {whenOpts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 size-4" aria-hidden />
            </label>
            <button className="flex h-full shrink-0 items-center gap-2 rounded-[12px] bg-accent px-5 text-[15px] font-semibold text-accent-ink transition hover:brightness-105">Find Events <ArrowRight className="size-[18px]" /></button>
          </form>
        </div>
      </section>
      <div className="page hidden flex-col gap-12 pb-4 md:flex">
        <nav aria-label="Categories" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {TILES.filter((t) => categories.some((c) => c.slug === t.slug)).map((t) => (
            <Link key={t.slug} href={`/events?category=${t.slug}`} className="group relative isolate flex h-[92px] items-center gap-4 overflow-hidden rounded-card border border-edge bg-surface px-5 transition hover:border-white/25">
              <Image src={ux(t.img, 400)} alt="" fill sizes="200px" className="-z-10 object-cover object-center opacity-70 [mask-image:linear-gradient(to_right,transparent_35%,black_90%)] transition duration-500 group-hover:scale-105" />
              <t.icon className="size-8 shrink-0 text-fg" strokeWidth={1.6} aria-hidden />
              <span><span className="block text-[18px] font-semibold">{categories.find((c) => c.slug === t.slug)?.name}</span><span className="block text-[13px] text-fg/75">{t.sub}</span></span>
            </Link>
          ))}
        </nav>
        {featured.length ? (
          <section className="flex flex-col gap-5" aria-label="Featured events">
            <div className="flex items-end justify-between">
              <h2 className="text-[1.75rem] font-semibold tracking-[-0.03em]">Featured Events</h2>
              <Link href="/events" className="flex items-center gap-1.5 text-[15px] font-medium text-accent hover:underline">View All Events <ArrowRight className="size-4" /></Link>
            </div>
            <div className="grid grid-cols-2 gap-5 lg:grid-cols-4">{featured.map((e) => <FeaturedTile key={e.id} event={e} saved={saved.has(e.id)} />)}</div>
          </section>
        ) : null}
      </div>

      <div className="page flex flex-col gap-7 pt-3 md:gap-16 md:pt-14">
        {/* Coming up near you */}
        <section className="flex flex-col gap-3 md:gap-7" aria-label={`Coming up in ${city}`}>
          <SectionHeader eyebrow="Near you" title={`Coming up in ${city}`} className="[&_h2]:text-[20px] md:[&_h2]:text-[1.75rem]" action={<Link href={`/events?city=${encodeURIComponent(city)}`} className="flex shrink-0 items-center gap-1 text-sm font-medium text-fg/85 hover:text-accent">See all <ChevronRight className="size-4" /></Link>} />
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
