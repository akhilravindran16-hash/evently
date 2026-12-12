import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, Bell, Search } from "lucide-react";
import { getViewer } from "@/lib/auth/session";
import { dateWindow, getCategories, getCities, listEvents, recommendedFor, savedEventIds, type EventCardData } from "@/lib/queries/events";
import { Carousel, EventCard, priceLabel } from "@/components/events/event-card";
import { CategoryIcon } from "@/components/events/category-icon";
import { CityPicker } from "@/components/site/city-picker";
import { Logo } from "@/components/site/logo";
import { SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";
import { formatEventDate } from "@/lib/format";

export default async function DiscoverPage() {
  const viewer = await getViewer();
  const city = decodeURIComponent((await cookies()).get("ev_city")?.value ?? "Dublin");
  const weekend = dateWindow("weekend");
  const today = dateWindow("today");
  const [featured, near, todayList, weekendList, popular, trending, fresh, recommended, music, food, arts, workshops, networking, social, community, categories, cities, saved] = await Promise.all([
    listEvents({ featured: true, sort: "featured", limit: 8 }),
    listEvents({ city, limit: 12 }),
    listEvents({ ...today, limit: 12 }),
    listEvents({ ...weekend, limit: 12 }),
    listEvents({ sort: "popular", limit: 12 }),
    listEvents({ sort: "trending", limit: 12 }),
    listEvents({ sort: "newest", limit: 12 }),
    recommendedFor(viewer?.userId, 12),
    listEvents({ category: "music", limit: 12 }).then(async (m) => [...m, ...(await listEvents({ category: "nightlife", limit: 6 }))]),
    listEvents({ category: "food-drink", limit: 12 }),
    listEvents({ category: "arts-culture", limit: 12 }),
    listEvents({ category: "workshops", limit: 12 }),
    listEvents({ category: "networking", limit: 12 }),
    listEvents({ category: "social", limit: 12 }),
    listEvents({ category: "community", limit: 12 }),
    getCategories(),
    getCities(),
    savedEventIds(viewer?.userId),
  ]);
  const hero = featured[0] ?? popular[0];
  const cityNames = [...new Set([city, ...cities.map((c) => c.city).filter((c) => c !== "Online")])];

  const sections: { title: string; href: string; events: EventCardData[] }[] = [
    { title: `Events near you in ${city}`, href: `/search?city=${encodeURIComponent(city)}`, events: near },
    { title: "Happening today", href: "/search?when=today", events: todayList },
    { title: "This weekend", href: "/search?when=weekend", events: weekendList },
    { title: "Popular", href: "/search?sort=popular", events: popular },
    { title: "Trending", href: "/search?sort=trending", events: trending },
    { title: "Just announced", href: "/search?sort=newest", events: fresh },
    { title: viewer ? "Recommended for you" : "You might like", href: "/search", events: recommended },
    { title: "Music & nightlife", href: "/search?category=music", events: music },
    { title: "Food & drink", href: "/search?category=food-drink", events: food },
    { title: "Arts & culture", href: "/search?category=arts-culture", events: arts },
    { title: "Workshops", href: "/search?category=workshops", events: workshops },
    { title: "Networking", href: "/search?category=networking", events: networking },
    { title: "Social experiences", href: "/search?category=social", events: social },
    { title: "Community", href: "/search?category=community", events: community },
  ];

  return (
    <div className="flex flex-col gap-10 md:gap-14">
      {/* Mobile hero */}
      <section className="relative md:hidden">
        <div className="relative h-[62svh] min-h-[440px] overflow-hidden">
          {hero?.cover_image_url ? <Image src={hero.cover_image_url} alt="" fill priority sizes="100vw" className="object-cover" unoptimized /> : null}
          <div className="absolute inset-0 bg-gradient-to-b from-ink/70 via-transparent to-ink" />
          <div className="absolute inset-x-0 top-0 flex items-center justify-between px-5 pt-[calc(var(--safe-top)+14px)]">
            <Logo />
            <Link href={viewer ? "/profile?tab=notifications" : "/login"} aria-label="Notifications" className="flex size-10 items-center justify-center rounded-full bg-ink/50 backdrop-blur-md"><Bell className="size-5" /></Link>
          </div>
          <div className="absolute inset-x-0 top-[calc(var(--safe-top)+64px)] px-5"><CityPicker city={city} cities={cityNames} /></div>
          <div className="absolute inset-x-0 bottom-6 flex flex-col gap-4 px-5">
            <h1 className="text-[2.75rem] leading-[0.98] font-bold tracking-[-0.04em]">What&apos;s on<br />in {city}</h1>
            {hero ? (
              <Link href={`/event/${hero.slug}`} className="flex items-center justify-between gap-3 rounded-2xl bg-ink/60 p-3 pl-4 backdrop-blur-md">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{hero.title}</span>
                  <span className="block truncate text-sm text-muted">{formatEventDate(hero.starts_at, hero.timezone)} · {priceLabel(hero)}</span>
                </span>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink"><ArrowRight className="size-5" /></span>
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      {/* Desktop hero */}
      <section className="relative hidden md:block">
        <div className="mx-auto max-w-7xl px-6 pt-8 lg:px-10">
          <div className="relative overflow-hidden rounded-[2rem]">
            <div className="relative h-[520px]">
              {hero?.cover_image_url ? <Image src={hero.cover_image_url} alt="" fill priority sizes="1280px" className="object-cover" unoptimized /> : null}
              <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/70 to-transparent" />
              <div className="absolute inset-y-0 left-0 flex max-w-xl flex-col justify-center gap-6 px-14">
                <h1 className="text-[4.25rem] leading-[0.95] font-bold tracking-[-0.045em]">Discover unforgettable events</h1>
                <p className="text-lg text-muted">Music, nightlife, food, culture, workshops and more across Ireland &amp; the UK.</p>
                <form action="/search" className="flex items-center gap-3">
                  <label className="flex h-14 flex-1 items-center gap-3 rounded-full bg-fg px-5 text-ink">
                    <Search className="size-5 text-[#555]" />
                    <input name="q" placeholder="Search events, artists, venues…" className="h-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#777]" />
                  </label>
                  <CityPicker city={city} cities={cityNames} className="h-14 px-5" />
                </form>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-5 md:gap-14 md:px-10">
        {/* Categories */}
        <nav aria-label="Categories" className="snap-row -mx-5 md:-mx-10 md:px-10">
          {categories.map((c) => (
            <Link key={c.slug} href={`/search?category=${c.slug}`} className="flex w-[72px] flex-col items-center gap-2 text-center md:w-24">
              <span className="flex size-14 items-center justify-center rounded-full bg-raised transition hover:bg-accent hover:text-accent-ink md:size-16"><CategoryIcon icon={c.icon} className="size-6" /></span>
              <span className="text-xs font-medium text-muted">{c.name}</span>
            </Link>
          ))}
        </nav>

        {featured.length > 0 ? (
          <section className="flex flex-col gap-4">
            <SectionHeader title="Featured" action={<Link href="/search?sort=featured" className="flex items-center gap-1 text-sm text-muted hover:text-fg">See all <ArrowRight className="size-4" /></Link>} />
            <Carousel>
              {featured.map((e, i) => (
                <EventCard key={e.id} event={e} saved={saved.has(e.id)} priority={i < 2} className="w-[72vw] max-w-80 md:w-80" />
              ))}
            </Carousel>
          </section>
        ) : null}

        {sections.filter((s) => s.events.length > 0).map((s) => (
          <section key={s.title} className="flex flex-col gap-4">
            <SectionHeader title={s.title} action={<Link href={s.href} className="flex items-center gap-1 text-sm text-muted hover:text-fg">See all <ArrowRight className="size-4" /></Link>} />
            <Carousel>
              {s.events.map((e) => (
                <EventCard key={e.id} event={e} saved={saved.has(e.id)} className="w-[58vw] max-w-64 md:w-64" />
              ))}
            </Carousel>
          </section>
        ))}

        {featured.length + near.length + popular.length === 0 ? (
          <EmptyState title="No events yet" body="Be the first to list an event. It takes two minutes and it's free for free events." action={<LinkButton href="/organiser/events/create">Create an event</LinkButton>} />
        ) : null}

        <section className="overflow-hidden rounded-card bg-accent p-8 text-accent-ink md:flex md:items-center md:justify-between md:p-12">
          <div className="flex max-w-lg flex-col gap-3">
            <h2 className="text-headline font-bold">Hosting something?</h2>
            <p className="text-[15px] opacity-80">From a 10-person supper club to a 10,000-person festival. No venue or seat map needed. Free events are free to list.</p>
          </div>
          <LinkButton href="/organiser/register" variant="secondary" className="mt-6 bg-ink text-fg hover:bg-ink/90 md:mt-0" size="lg">Start selling tickets</LinkButton>
        </section>
      </div>
    </div>
  );
}
