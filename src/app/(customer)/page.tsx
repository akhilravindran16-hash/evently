import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { Bell, ChevronLeft, ChevronRight } from "lucide-react";
import { getViewer } from "@/lib/auth/session";
import { countEvents, dateWindow, getCategories, getCities, listEvents, savedEventIds, type EventFilters } from "@/lib/queries/events";
import { EventCard } from "@/components/events/event-card";
import { Logo } from "@/components/site/logo";
import { DiscoverFilters } from "@/components/search/discover-filters";
import { SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

/** Licensed photography (Unsplash License), see docs/photo-credits.md. */
const ux = (id: string, w: number) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`;
const HERO = "1533174072545-7a4b6ad7a6c3";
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
  const near = await listEvents({ city, limit: 8 });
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
          <div className="page flex min-h-[340px] flex-col justify-end gap-5 py-7 md:min-h-[min(560px,70svh)] md:justify-center md:gap-7 md:pt-28 md:pb-24">
            <span className="eyebrow text-accent">Live in Ireland &amp; the UK</span>
            <h1 className="max-w-[14ch] text-[2.6rem] leading-[0.98] font-bold tracking-[-0.045em] md:text-hero">Your next live moment starts here.</h1>
            <p className="max-w-xl text-[15px] leading-relaxed text-fg/85 md:text-xl">Discover extraordinary concerts, festivals, theatre and live entertainment across Ireland and the UK.</p>
          </div>
        </div>
      </section>

      <div className="page flex flex-col gap-14 pt-10 md:gap-20 md:pt-6">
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
      </div>
    </div>
  );
}
