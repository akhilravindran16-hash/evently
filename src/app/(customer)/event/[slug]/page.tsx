import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Accessibility, Armchair, CalendarDays, ChevronDown, ChevronRight, Globe, Lock, MapPin, ShieldCheck, Users } from "lucide-react";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { getViewer } from "@/lib/auth/session";
import { getEventBySlug, getEventImages, getTicketTypes, listEvents, savedEventIds } from "@/lib/queries/events";
import { clock, formatEventRange, formatLongDate, money, refundCopy, shortDay } from "@/lib/format";
import { Badge, Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Carousel, EventCard, availability } from "@/components/events/event-card";
import { BackButton } from "@/components/events/back-button";
import { SaveButton } from "@/components/events/save-button";
import { ShareButton } from "@/components/events/share-button";
import { LazyMap } from "@/components/events/lazy-map";
import { WaitlistForm } from "@/components/events/waitlist-form";


export async function generateMetadata({ params }: PageProps<"/event/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const e = await getEventBySlug(slug);
  if (!e) return { title: "Event not found" };
  return {
    title: e.title,
    description: e.summary,
    openGraph: { title: e.title, description: e.summary, images: e.cover_image_url ? [{ url: e.cover_image_url }] : [] },
    alternates: { canonical: `/event/${e.slug}` },
  };
}

export default async function EventPage({ params }: PageProps<"/event/[slug]">) {
  const { slug } = await params;
  const viewer = await getViewer();
  const isPreview = false; // organisers preview drafts at /organiser/events/[id]/preview
  const e = await getEventBySlug(slug);
  if (!e) notFound();

  const [types, images, related, saved, held] = await Promise.all([
    getTicketTypes(e.id),
    getEventImages(e.id),
    listEvents({ category: e.category_slug ?? undefined, excludeId: e.id, limit: 8 }).then(async (r) => (r.length >= 3 ? r : listEvents({ excludeId: e.id, sort: "popular", limit: 8 }))),
    savedEventIds(viewer?.userId),
    viewer ? sql`select 1 from tickets where event_id = ${e.id} and owner_user_id = ${viewer.userId} and status in ('valid', 'checked_in') limit 1` : Promise.resolve([]),
  ]);

  // Anonymous view counter (no personal data stored).
  const h = await headers();
  if (!/bot|crawl|spider/i.test(h.get("user-agent") ?? "")) {
    await sql`update events set view_count = view_count + 1 where id = ${e.id}`;
    await sql`insert into analytics_events (kind, event_id, channel) values ('view', ${e.id}, ${h.get("referer")?.includes(env.appUrl) ? "internal" : h.get("referer") ? "referral" : "direct"})`;
  }

  const ended = new Date(e.ends_at) < new Date();
  const soldOut = e.total > 0 && e.remaining <= 0;
  const avail = availability(e);
  const onSale = types.filter((t) => t.remaining > 0);
  const minPrice = types.length ? Math.min(...(onSale.length ? onSale : types).map((t) => t.price_cents)) : null;
  const url = `${env.appUrl}/event/${e.slug}`;
  const hasLocation = e.lat != null && e.lng != null && e.location_type !== "online";
  const exactShown = e.location_type !== "private" || held.length > 0;
  const placeTitle = e.location_type === "online" ? "Online event" : e.location_type === "private" && !exactShown ? `Private location · ${e.city ?? ""}` : e.location_name ?? e.city ?? "Location";
  const placeSub =
    e.location_type === "online" ? (held.length ? "Join link is on your ticket" : "Join link shared with ticket holders")
    : e.location_type === "private" && !exactShown ? "Exact address is shared with ticket holders"
    : e.location_type === "meeting_point" ? e.meeting_point_note ?? [e.address_line, e.city].filter(Boolean).join(", ")
    : [e.address_line, e.city, e.postcode].filter(Boolean).join(", ");

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: e.title,
    startDate: new Date(e.starts_at).toISOString(),
    endDate: new Date(e.ends_at).toISOString(),
    eventAttendanceMode: e.location_type === "online" ? "https://schema.org/OnlineEventAttendanceMode" : "https://schema.org/OfflineEventAttendanceMode",
    eventStatus: "https://schema.org/EventScheduled",
    image: e.cover_image_url ? [new URL(e.cover_image_url, env.appUrl).toString()] : undefined,
    description: e.summary,
    location: e.location_type === "online" ? { "@type": "VirtualLocation", url } : { "@type": "Place", name: placeTitle, address: placeSub },
    organizer: { "@type": "Organization", name: e.organiser_name, url: `${env.appUrl}/o/${e.organiser_slug}` },
    offers: types.map((t) => ({ "@type": "Offer", name: t.name, price: (t.price_cents / 100).toFixed(2), priceCurrency: t.currency, availability: t.remaining > 0 ? "https://schema.org/InStock" : "https://schema.org/SoldOut", url })),
  };

  const priceText = minPrice == null ? null : minPrice === 0 && types.every((t) => t.price_cents === 0) ? "Free" : `From ${money(minPrice, e.currency)}`;
  const cta = ended ? (
    <LinkButton href="/" variant="secondary" size="lg" className="w-full">This event has ended</LinkButton>
  ) : soldOut ? null : types.length === 0 ? null : (
    <LinkButton href={`/event/${e.slug}/tickets`} size="lg" className="w-full">
      {e.seating_mode === "reserved" ? "Select seats" : priceText === "Free" ? "Register for free" : "Select tickets"}
    </LinkButton>
  );
  const gallery = images.filter((img) => img.url !== e.cover_image_url);
  const schedule = e.lineup.filter((a) => a.time).sort((x, y) => (x.time ?? "").localeCompare(y.time ?? ""));
  const facts = [
    { icon: CalendarDays, label: formatEventRange(e.starts_at, e.ends_at, e.timezone), title: `${formatLongDate(e.starts_at, e.timezone)} (${e.timezone})` },
    { icon: e.location_type === "online" ? Globe : e.location_type === "private" && !exactShown ? Lock : MapPin, label: e.location_type === "venue" && e.city && !placeTitle.includes(e.city) ? `${placeTitle}, ${e.city}` : placeTitle },
    ...(e.age_restriction ? [{ icon: Users, label: `${e.age_restriction}+ only` }] : []),
    ...(e.seating_mode === "reserved" ? [{ icon: Armchair, label: "Reserved seating: pick your seats" }] : []),
  ];

  const PlaceIcon = facts[1].icon;
  return (
    <article className="relative">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      {/* Immersive header: full-bleed photo with the essentials over it */}
      <header className="relative isolate md:-mt-16">
        <div className="relative isolate aspect-[4/3] w-full overflow-hidden bg-raised sm:aspect-[16/10] md:aspect-auto md:h-[min(78svh,720px)]">
          {e.cover_image_url ? <Image src={e.cover_image_url} alt="" fill priority sizes="100vw" className="-z-10 object-cover" unoptimized={e.cover_image_url.endsWith(".svg")} /> : null}
          <div className="absolute inset-0 -z-10 bg-gradient-to-b from-ink/50 via-ink/10 to-ink md:bg-gradient-to-t md:from-ink md:via-ink/40 md:to-ink/40" />
          <div className="absolute inset-x-0 top-0 flex items-center justify-between p-4 pt-[calc(var(--safe-top)+12px)] md:hidden">
            <BackButton />
            <div className="flex gap-2"><ShareButton title={e.title} url={url} /><SaveButton eventId={e.id} saved={saved.has(e.id)} /></div>
          </div>
        </div>
        <div className="page relative -mt-16 flex flex-col gap-3 md:absolute md:inset-x-0 md:bottom-0 md:mt-0 md:pb-14">
          <div className="hidden items-center justify-between md:flex">
            <BackButton className="bg-white/10" />
            <div className="flex gap-2"><ShareButton title={e.title} url={url} /><SaveButton eventId={e.id} saved={saved.has(e.id)} /></div>
          </div>
          <div className="flex flex-wrap items-center gap-2 md:mt-6">
            {e.category_name ? <Link href={`/search?category=${e.category_slug}`} className="inline-flex h-7 items-center rounded-full bg-accent px-3 text-[13px] font-semibold text-accent-ink md:h-8 md:px-3.5 md:text-sm">{e.category_name}</Link> : null}
            {e.tags.slice(0, 2).map((t) => <span key={t} className="inline-flex h-8 items-center rounded-full bg-white/10 px-3.5 text-sm font-medium backdrop-blur-md">{t}</span>)}
            {avail ? <Badge tone={avail.tone} className="h-8 px-3.5 text-sm">{avail.label}</Badge> : null}
            {isPreview ? <Badge tone="warning">Preview</Badge> : null}
          </div>
          <h1 className="max-w-4xl text-[1.6rem] leading-[1.08] font-bold tracking-[-0.04em] md:text-[4.25rem]">{e.title}</h1>
          {/* Phones: date, venue and age, as on the app's event screen */}
          <ul className="flex flex-col gap-1.5 text-[14px] md:hidden">
            <li className="flex items-center gap-3 text-fg/90"><CalendarDays className="size-5 shrink-0 text-fg/80" />{shortDay(e.starts_at, e.timezone)}, {clock(e.starts_at, e.timezone)}</li>
            <li className="flex items-center gap-3 text-fg/90"><PlaceIcon className="size-5 shrink-0 text-fg/80" />{facts[1].label}</li>
            <li className="flex items-center gap-3 text-fg/90"><Users className="size-5 shrink-0 text-fg/80" />{e.age_restriction ? `${e.age_restriction}+ only` : "All ages"}</li>
          </ul>
          <div className="hidden flex-wrap items-center gap-x-7 gap-2.5 text-[17px] md:flex">
            {facts.slice(0, 2).map((f, i) => <span key={i} title={f.title} className="flex items-center gap-2.5 text-fg/90"><f.icon className="size-5 shrink-0 text-accent" />{f.label}</span>)}
            {priceText ? <span className="ml-auto text-2xl font-semibold">{priceText}</span> : null}
          </div>
        </div>
      </header>

      <div className="page grid gap-10 pt-4 md:grid-cols-[minmax(0,1fr)_380px] md:gap-16 md:pt-14">
        <div className="flex min-w-0 flex-col gap-8 md:gap-12">
          <section className="flex flex-col gap-3 md:gap-4" aria-labelledby="about">
            <h2 id="about" className="sr-only font-semibold md:not-sr-only md:text-[1.75rem]">About this event</h2>
            <p className="text-[14px] leading-relaxed text-fg/85 md:text-lg">{e.summary}</p>
            {e.description && e.description !== e.summary ? (
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-1 text-[14px] font-semibold md:text-base">
                  <span className="group-open:hidden">Read more</span><span className="hidden group-open:inline">Show less</span><ChevronDown className="size-4 transition group-open:rotate-180" />
                </summary>
                <div className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-muted">{e.description}</div>
              </details>
            ) : null}
            <ul className="mt-2 hidden gap-3 sm:grid-cols-2 md:grid">
              {facts.map((f, i) => <li key={i} className="flex items-center gap-3 rounded-control border border-edge bg-surface px-4 py-3.5 text-[15px]"><f.icon className="size-5 shrink-0 text-accent" />{f.label}</li>)}
            </ul>
          </section>

          {/* Tickets on phones (desktop has the panel) */}
          <section className="flex flex-col gap-3 md:hidden" aria-labelledby="tickets-m">
            <h2 id="tickets-m" className="text-[18px] font-semibold">Tickets</h2>
            <TicketList types={types} />
          </section>

          {e.lineup.length > 0 ? (
            <section className="flex flex-col gap-3 md:gap-4" aria-labelledby="lineup">
              <h2 id="lineup" className="text-[18px] font-semibold md:text-[1.75rem]">Lineup</h2>
              <div className="grid grid-cols-3 gap-2 md:gap-3">
                {e.lineup.map((a, i) => (
                  <div key={`${a.name}-${i}`} className="relative aspect-square overflow-hidden rounded-xl bg-raised ring-1 ring-edge md:aspect-[4/3] md:rounded-media">
                    {a.image_url ? <Image src={a.image_url} alt={a.name} fill sizes="(max-width: 768px) 50vw, 260px" className="object-cover" /> : <span className="absolute inset-0 flex items-center justify-center text-4xl font-bold text-accent">{a.name.slice(0, 1)}</span>}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-2 pt-6 pb-1.5 md:px-3 md:pb-2.5">
                      <span className="block truncate text-[12px] font-semibold md:text-base">{a.name}</span>
                      {a.role ? <span className="block truncate text-[10px] text-fg/70 md:text-xs">{a.role}</span> : null}
                    </div>
                  </div>
                ))}
              </div>
              {schedule.length > 1 ? (
                <ol className="flex flex-col divide-y divide-edge rounded-card border border-edge bg-surface" aria-label="Schedule">
                  {schedule.map((a, i) => <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-[13px] md:gap-4 md:px-5 md:py-3.5 md:text-base"><span className="w-11 font-semibold text-accent tabular-nums md:w-14">{a.time}</span><span className="min-w-0 truncate font-medium">{a.name}</span><span className="ml-auto shrink-0 text-[12px] text-muted md:text-sm">{a.role}</span></li>)}
                </ol>
              ) : null}
            </section>
          ) : null}

          {gallery.length > 0 ? (
            <section className="flex flex-col gap-3 md:gap-4" aria-labelledby="gallery">
              <h2 id="gallery" className="text-[18px] font-semibold md:text-[1.75rem]">Gallery</h2>
              <Carousel>
                {gallery.map((img) => (
                  <div key={img.id} className="relative aspect-[4/3] w-[44vw] max-w-96 overflow-hidden rounded-xl bg-raised md:w-96 md:rounded-media">
                    <Image src={img.url} alt={img.alt} fill sizes="384px" className="object-cover" unoptimized={img.url.endsWith(".svg")} />
                  </div>
                ))}
              </Carousel>
            </section>
          ) : null}

          {e.location_type !== "online" ? (
            <section className="flex flex-col gap-3 md:gap-4" aria-labelledby="venue">
              <h2 id="venue" className="text-[18px] font-semibold md:text-[1.75rem]">Venue</h2>
              <div className="overflow-hidden rounded-card border border-edge bg-surface">
                {hasLocation && exactShown ? <div className="h-36 md:h-72"><LazyMap points={[{ id: e.id, lat: e.lat!, lng: e.lng!, title: placeTitle }]} className="h-full w-full" /></div> : null}
                <div className="flex items-center justify-between gap-4 p-3.5 md:p-5">
                  <div className="min-w-0"><p className="text-[14px] font-semibold md:text-base">{placeTitle}</p>{placeSub ? <p className="text-[12px] text-muted md:text-sm">{placeSub}</p> : null}</div>
                  {hasLocation && exactShown ? <a className="shrink-0 text-sm font-semibold text-accent" href={`https://www.openstreetmap.org/?mlat=${e.lat}&mlon=${e.lng}#map=17/${e.lat}/${e.lng}`} target="_blank" rel="noreferrer">Directions</a> : null}
                </div>
              </div>
            </section>
          ) : null}

          <section className="flex flex-col gap-3 md:gap-4" aria-labelledby="know">
            <h2 id="know" className="text-[18px] font-semibold md:text-[1.75rem]">Good to know</h2>
            <div className="grid gap-2 md:grid-cols-2 md:gap-3">
              <Card className="flex gap-3 p-4 text-[13px] md:p-5 md:text-base"><Accessibility className="size-5 shrink-0 text-accent" /><div><h3 className="font-semibold">Accessibility</h3><p className="mt-0.5 text-[12px] leading-relaxed text-muted md:text-sm">{e.accessibility_info || "Contact the organiser for accessibility information."}</p></div></Card>
              <Card className="flex gap-3 p-4 text-[13px] md:p-5 md:text-base"><ShieldCheck className="size-5 shrink-0 text-accent" /><div><h3 className="font-semibold">Refunds and entry</h3><p className="mt-0.5 text-[12px] leading-relaxed text-muted md:text-sm">{refundCopy[e.refund_policy]} {e.policies}</p></div></Card>
            </div>
          </section>

          <Link href={`/o/${e.organiser_slug}`} className="flex items-center gap-3 rounded-card border border-edge bg-surface p-3.5 md:gap-4 md:p-5 transition hover:border-white/15">
            <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent text-lg md:size-14 md:text-xl font-bold text-accent-ink">
              {e.organiser_logo ? <Image src={e.organiser_logo} alt="" width={56} height={56} className="object-cover" /> : e.organiser_name.slice(0, 1)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="eyebrow block">Organiser</span>
              <span className="mt-0.5 block text-[15px] font-semibold md:text-lg">{e.organiser_name}</span>
              {e.organiser_bio ? <span className="line-clamp-1 text-sm text-muted">{e.organiser_bio}</span> : null}
            </span>
            <ChevronRight className="size-5 text-muted" />
          </Link>

          {soldOut && !ended && e.waitlist_enabled ? <WaitlistForm eventId={e.id} email={viewer?.email} /> : null}
        </div>

        {/* Desktop booking panel */}
        <aside className="hidden md:block" aria-label="Tickets">
          <div className="sticky top-24 flex flex-col gap-5 rounded-card border border-edge bg-surface p-6 shadow-float">
            <div className="flex items-baseline justify-between">
              <span className="eyebrow">Tickets</span>
              <span className="text-2xl font-semibold">{priceText ?? "—"}</span>
            </div>
            <TicketList types={types} compact />
            {cta}
            {soldOut && !ended ? <p className="text-center text-sm text-muted">Sold out. {e.waitlist_enabled ? "Join the waitlist." : ""}</p> : null}
            <p className="flex items-center justify-center gap-1.5 text-xs text-faint"><ShieldCheck className="size-3.5" /> Final price, including fees, shown before you pay</p>
          </div>
        </aside>
      </div>

      {related.length > 0 ? (
        <section className="page mt-20 flex flex-col gap-5">
          <h2 className="text-[18px] font-semibold md:text-[1.75rem]">You might also like</h2>
          <Carousel>
            {related.map((r) => <EventCard key={r.id} event={r} saved={saved.has(r.id)} className="w-[42vw] max-w-52 md:w-72 md:max-w-none" compact />)}
          </Carousel>
        </section>
      ) : null}

      {/* Mobile sticky booking bar */}
      {cta ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-edge bg-ink/90 px-4 pt-2.5 pb-[calc(var(--safe-bottom)+10px)] backdrop-blur-xl md:hidden [&_a]:h-11 [&_a]:text-[15px]">
          {cta}
        </div>
      ) : null}
      <div className="h-20 md:hidden" />
    </article>
  );
}

function TicketList({ types, compact }: { types: Awaited<ReturnType<typeof getTicketTypes>>; compact?: boolean }) {
  if (types.length === 0) return <p className="text-sm text-muted">Tickets aren&apos;t on sale yet.</p>;
  const now = new Date();
  return (
    <ul className="flex flex-col gap-2">
      {types.map((t) => {
        const notYet = t.sales_start && new Date(t.sales_start) > now;
        const over = t.sales_end && new Date(t.sales_end) <= now;
        return (
          <li key={t.id} className={compact ? "flex items-center justify-between gap-3 border-b border-edge py-3 last:border-0" : "flex items-center justify-between gap-3 rounded-control border border-edge bg-surface px-3.5 py-2.5 text-[14px]"}>
            <span className="min-w-0">
              <span className="block text-[14px] font-medium md:text-base">{t.name}</span>
              <span className="block text-[12px] text-muted md:text-sm">
                {t.remaining <= 0 ? "Sold out" : notYet ? `On sale ${new Date(t.sales_start!).toLocaleDateString("en-IE", { day: "numeric", month: "short" })}` : over ? "Sales ended" : t.admits > 1 ? `Admits ${t.admits}` : t.description || (t.remaining <= 10 ? `${t.remaining} left` : "Available")}
              </span>
            </span>
            <span className={t.remaining <= 0 ? "text-muted line-through" : "font-semibold"}>{money(t.price_cents, t.currency)}</span>
          </li>
        );
      })}
    </ul>
  );
}
