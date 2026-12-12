import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { Bell, ChevronRight, Search } from "lucide-react";
import { getViewer } from "@/lib/auth/session";
import { dateWindow, getCategories, getCities, listEvents, recommendedFor, savedEventIds, type EventCardData } from "@/lib/queries/events";
import { Carousel, EventCard } from "@/components/events/event-card";
import { CategoryIcon } from "@/components/events/category-icon";
import { CityPicker } from "@/components/site/city-picker";
import { Logo } from "@/components/site/logo";
import { SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

/** Brand photo behind "What's on in …" (Unsplash License). */
const HERO_PHOTO = "https://images.unsplash.com/photo-1553880607-dbed5f97aba4?auto=format&fit=crop&w=1400&q=75";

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
    { title: `Trending in ${city}`, href: `/search?city=${encodeURIComponent(city)}&sort=trending`, events: near },
    { title: "Happening today", href: "/search?when=today", events: todayList },
    { title: "This weekend", href: "/search?when=weekend", events: weekendList },
    { title: "Popular", href: "/search?sort=popular", events: popular },
    { title: "Trending everywhere", href: "/search?sort=trending", events: trending },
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
    <div className="flex flex-col gap-8 md:gap-12">
      {/* Mobile header + hero (collage: wordmark, bell, city pill, photo with "What's on in Dublin") */}
      <section className="md:hidden">
        <div className="flex items-center justify-between px-5 pt-[calc(var(--safe-top)+16px)]">
          <Logo tagline />
          <Link href={viewer ? "/notifications" : "/login"} aria-label="Notifications" className="flex size-10 items-center justify-center rounded-full"><Bell className="size-6" /></Link>
        </div>
        <div className="relative mt-3 h-[300px]">
          <Image src={HERO_PHOTO} alt="" fill priority sizes="100vw" className="object-cover object-[70%_30%]" />
          <div className="absolute inset-0 bg-gradient-to-r from-ink/85 via-ink/30 to-transparent" />
          <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-ink to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-ink to-transparent" />
          <div className="absolute top-0 left-5"><CityPicker city={city} cities={cityNames} /></div>
          <Link href={hero ? `/event/${hero.slug}` : "/search"} className="absolute bottom-14 left-5">
            <h1 className="text-[2.6rem] leading-[1.02] font-bold tracking-[-0.04em]">What&apos;s on<br />in {city}</h1>
          </Link>
        </div>
      </section>

      {/* Desktop hero: full-bleed photo under the header */}
      <section className="relative -mt-16 hidden md:block">
        <div className="relative h-[620px]">
          <Image src="https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=2000&q=75" alt="" fill priority sizes="100vw" className="object-cover object-center" />
          <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/60 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-ink to-transparent" />
          <div className="relative mx-auto flex h-full max-w-7xl flex-col justify-center gap-6 px-6 pt-16 lg:px-10">
            <h1 className="max-w-xl text-[4.5rem] leading-[0.95] font-bold tracking-[-0.045em]">Discover unforgettable events</h1>
            <p className="max-w-md text-xl leading-snug text-fg/90">Music, nightlife, food, culture, workshops and more across Ireland &amp; the UK.</p>
            <form action="/search" className="flex max-w-2xl items-center gap-3">
              <label className="flex h-14 flex-1 items-center gap-3 rounded-full bg-fg px-5 text-ink">
                <Search className="size-5 text-[#444]" />
                <input name="q" placeholder="Search events, artists, venues…" className="h-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#666]" />
              </label>
              <CityPicker city={city} cities={cityNames} className="h-14 px-5" />
            </form>
          </div>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-5 md:gap-14 md:px-10">
        {/* Categories */}
        <nav aria-label="Categories" className="snap-row -mx-5 md:mx-0 md:justify-between md:px-0 md:[&>*:nth-child(n+8)]:hidden">
          {categories.map((c) => (
            <Link key={c.slug} href={`/search?category=${c.slug}`} className="flex w-[68px] flex-col items-center gap-2 text-center md:w-28">
              <span className="flex size-14 items-center justify-center rounded-full border border-white/10 bg-raised transition hover:bg-accent hover:text-accent-ink md:size-16"><CategoryIcon icon={c.icon} className="size-6" /></span>
              <span className="text-xs font-medium text-fg/90 md:text-sm">{c.name}</span>
            </Link>
          ))}
        </nav>

        {featured.length > 0 ? (
          <section className="flex flex-col gap-4">
            <SectionHeader title="Featured" action={<Link href="/search?sort=featured" className="flex items-center gap-1 text-sm text-fg hover:text-accent">See all <ChevronRight className="size-4" /></Link>} />
            <Carousel>
              {featured.map((e, i) => (
                <EventCard key={e.id} event={e} saved={saved.has(e.id)} priority={i < 2} className="w-[64vw] max-w-72 md:w-[calc((100%-2.625rem)/3.2)] md:max-w-none" />
              ))}
            </Carousel>
          </section>
        ) : null}

        {sections.filter((s) => s.events.length > 0).map((s) => (
          <section key={s.title} className="flex flex-col gap-4">
            <SectionHeader title={s.title} action={<Link href={s.href} className="flex items-center gap-1 text-sm text-fg hover:text-accent">See all <ChevronRight className="size-4" /></Link>} />
            <Carousel>
              {s.events.map((e) => (
                <EventCard key={e.id} event={e} saved={saved.has(e.id)} className="w-[64vw] max-w-72 md:w-[calc((100%-2.625rem)/3.2)] md:max-w-none" />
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
