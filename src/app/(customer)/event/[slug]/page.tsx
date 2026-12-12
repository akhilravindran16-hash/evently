import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Accessibility, CalendarDays, ChevronDown, Clock, Globe, Lock, MapPin, ShieldCheck, Users } from "lucide-react";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { getViewer } from "@/lib/auth/session";
import { getEventBySlug, getEventImages, getTicketTypes, listEvents, savedEventIds } from "@/lib/queries/events";
import { formatEventRange, formatLongDate, money, refundCopy } from "@/lib/format";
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

  const cta = ended ? (
    <LinkButton href="/" variant="secondary" size="lg" className="w-full">Event has ended</LinkButton>
  ) : soldOut ? null : (
    <LinkButton href={`/event/${e.slug}/tickets`} size="lg" className="w-full">{minPrice === 0 && types.every((t) => t.price_cents === 0) ? "Register for free" : "Book tickets"}</LinkButton>
  );

  return (
    <article className="relative">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="md:mx-auto md:grid md:max-w-7xl md:grid-cols-[1fr_380px] md:gap-12 md:px-10 md:pt-8">
        <div className="flex flex-col">
          {/* Cover */}
          <div className="relative aspect-[4/5] w-full overflow-hidden bg-raised sm:aspect-[16/10] md:rounded-[2rem]">
            {e.cover_image_url ? <Image src={e.cover_image_url} alt="" fill priority sizes="(max-width: 768px) 100vw, 860px" className="object-cover" unoptimized={e.cover_image_url.endsWith(".svg")} /> : null}
            <div className="absolute inset-0 bg-gradient-to-b from-ink/40 via-transparent to-ink md:to-transparent" />
            <div className="absolute inset-x-0 top-0 flex items-center justify-between p-4 pt-[calc(var(--safe-top)+12px)] md:p-5">
              <BackButton />
              <div className="flex gap-2">
                <ShareButton title={e.title} url={url} />
                <SaveButton eventId={e.id} saved={saved.has(e.id)} />
              </div>
            </div>
          </div>

          <div className="-mt-24 relative flex flex-col gap-6 px-5 md:mt-8 md:px-0">
            <div className="flex flex-wrap gap-2">
              {e.category_name ? <span className="inline-flex h-8 items-center rounded-full border border-white/25 bg-raised px-3.5 text-sm font-medium">{e.category_name}</span> : null}
              {e.tags.slice(0, 3).map((t) => <span key={t} className="inline-flex h-8 items-center rounded-full bg-raised px-3.5 text-sm font-medium">{t}</span>)}
              {avail ? <Badge tone={avail.tone}>{avail.label}</Badge> : null}
              {isPreview ? <Badge tone="warning">Preview</Badge> : null}
            </div>
            <h1 className="text-[2.25rem] leading-[1.05] font-bold tracking-[-0.035em] md:text-[3.5rem]">{e.title}</h1>

            <ul className="flex flex-col gap-4 text-[15px]">
              <li className="flex gap-3"><CalendarDays className="mt-0.5 size-5 shrink-0" /><span title={`${formatLongDate(e.starts_at, e.timezone)} (${e.timezone})`}>{formatEventRange(e.starts_at, e.ends_at, e.timezone)}</span></li>
              <li className="flex gap-3">{e.location_type === "online" ? <Globe className="mt-0.5 size-5 shrink-0 " /> : e.location_type === "private" && !exactShown ? <Lock className="mt-0.5 size-5 shrink-0" /> : <MapPin className="mt-0.5 size-5 shrink-0" />}<span><span className="block">{e.location_type === "venue" && e.city && !placeTitle.includes(e.city) ? `${placeTitle}, ${e.city}` : placeTitle}</span>{placeSub && e.location_type !== "venue" ? <span className="text-sm text-muted">{placeSub}</span> : null}</span></li>
              {e.age_restriction ? <li className="flex gap-3"><Users className="mt-0.5 size-5 shrink-0" /><span>{e.age_restriction}+</span></li> : null}
            </ul>

            <section className="flex flex-col gap-3">
              <p className="text-[17px] leading-relaxed text-fg/90">{e.summary}</p>
              {e.description && e.description !== e.summary ? (
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold text-fg marker:hidden [&::-webkit-details-marker]:hidden">
                    <span className="group-open:hidden">Read more</span><span className="hidden group-open:inline">Show less</span><ChevronDown className="size-4 transition group-open:rotate-180" />
                  </summary>
                  <div className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-muted">{e.description}</div>
                </details>
              ) : null}
            </section>

            {e.lineup.length > 0 ? (
              <section className="flex flex-col gap-3">
                <h2 className="text-title font-semibold">Lineup</h2>
                <Carousel>
                  {e.lineup.some((a) => a.image_url) ? e.lineup.map((a, i) => (
                    <div key={`${a.name}-${i}`} className="relative aspect-[4/3] w-36 shrink-0 overflow-hidden rounded-xl bg-raised md:w-44">
                      {a.image_url ? <Image src={a.image_url} alt={a.name} fill sizes="176px" className="object-cover" /> : null}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-2.5 pt-6 pb-2">
                        <span className="block truncate text-sm font-semibold">{a.name}</span>
                        <span className="block truncate text-xs text-fg/70">{[a.role, a.time].filter(Boolean).join(" · ")}</span>
                      </div>
                    </div>
                  )) : e.lineup.map((a, i) => (
                    <div key={`${a.name}-${i}`} className="flex w-56 items-center gap-3 rounded-2xl bg-surface p-3">
                      <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-raised text-lg font-bold text-accent">
                        {a.image_url ? <Image src={a.image_url} alt="" width={48} height={48} className="size-full object-cover" /> : a.name.slice(0, 1)}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{a.name}</span>
                        <span className="block truncate text-sm text-muted">{[a.role, a.time].filter(Boolean).join(" · ")}</span>
                      </span>
                    </div>
                  ))}
                </Carousel>
              </section>
            ) : null}

            {images.length > 1 ? (
              <section className="flex flex-col gap-3">
                <h2 className="text-title font-semibold">Gallery</h2>
                <Carousel>
                  {images.map((img) => (
                    <div key={img.id} className="relative aspect-[4/3] w-64 overflow-hidden rounded-2xl bg-raised md:w-72">
                      <Image src={img.url} alt={img.alt} fill sizes="288px" className="object-cover" unoptimized={img.url.endsWith(".svg")} />
                    </div>
                  ))}
                </Carousel>
              </section>
            ) : null}

            {/* Tickets summary (mobile + desktop body) */}
            <section className="flex flex-col gap-3 md:hidden">
              <h2 className="text-title font-semibold">Tickets</h2>
              <TicketList types={types} />
            </section>

            <Link href={`/o/${e.organiser_slug}`} className="flex items-center gap-4 rounded-card bg-surface p-4 transition hover:bg-raised">
              <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent text-lg font-bold text-accent-ink">
                {e.organiser_logo ? <Image src={e.organiser_logo} alt="" width={48} height={48} className="object-cover" /> : e.organiser_name.slice(0, 1)}
              </span>
              <span className="min-w-0">
                <span className="block text-xs text-muted">Organised by</span>
                <span className="block font-semibold">{e.organiser_name}</span>
                {e.organiser_bio ? <span className="line-clamp-1 text-sm text-muted">{e.organiser_bio}</span> : null}
              </span>
            </Link>

            {hasLocation && exactShown ? (
              <section className="flex flex-col gap-3">
                <h2 className="text-title font-semibold">Location</h2>
                <div className="h-56 overflow-hidden rounded-card">
                  <LazyMap points={[{ id: e.id, lat: e.lat!, lng: e.lng!, title: placeTitle }]} className="h-full w-full" />
                </div>
                <a className="text-sm font-medium text-accent" href={`https://www.openstreetmap.org/?mlat=${e.lat}&mlon=${e.lng}#map=17/${e.lat}/${e.lng}`} target="_blank" rel="noreferrer">Open in maps</a>
              </section>
            ) : null}

            <section className="grid gap-3 md:grid-cols-2">
              <Card className="flex gap-3">
                <Accessibility className="size-5 shrink-0 text-accent" />
                <div><h3 className="font-semibold">Accessibility</h3><p className="mt-1 text-sm text-muted">{e.accessibility_info || "Contact the organiser for accessibility information."}</p></div>
              </Card>
              <Card className="flex gap-3">
                <ShieldCheck className="size-5 shrink-0 text-accent" />
                <div><h3 className="font-semibold">Policies</h3><p className="mt-1 text-sm text-muted">{refundCopy[e.refund_policy]} {e.policies}</p></div>
              </Card>
            </section>

            {soldOut && !ended && e.waitlist_enabled ? <WaitlistForm eventId={e.id} email={viewer?.email} /> : null}
          </div>
        </div>

        {/* Desktop booking panel */}
        <aside className="hidden md:block">
          <div className="sticky top-24 flex flex-col gap-4 rounded-card bg-surface p-6 shadow-card">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted">{minPrice === 0 ? "Price" : "From"}</span>
              <span className="text-2xl font-semibold">{minPrice == null ? "—" : money(minPrice, e.currency)}</span>
            </div>
            <TicketList types={types} compact />
            {cta}
            {soldOut && !ended ? <p className="text-center text-sm text-muted">Sold out. {e.waitlist_enabled ? "Join the waitlist below." : ""}</p> : null}
            <p className="flex items-center justify-center gap-1.5 text-xs text-faint"><Clock className="size-3.5" /> All fees shown before you pay</p>
          </div>
        </aside>
      </div>

      {related.length > 0 ? (
        <section className="mx-auto mt-12 flex max-w-7xl flex-col gap-4 px-5 md:px-10">
          <h2 className="text-title font-semibold">You might also like</h2>
          <Carousel>
            {related.map((r) => <EventCard key={r.id} event={r} saved={saved.has(r.id)} className="w-[58vw] max-w-64 md:w-64" />)}
          </Carousel>
        </section>
      ) : null}

      {/* Mobile sticky booking button */}
      {cta ? (
        <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-ink via-ink/90 to-transparent px-5 pt-6 pb-safe md:hidden">{cta}</div>
      ) : null}
      <div className="h-24 md:hidden" />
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
          <li key={t.id} className={compact ? "flex items-center justify-between gap-3 border-b border-white/5 py-2 last:border-0" : "flex items-center justify-between gap-3 rounded-2xl bg-surface p-4"}>
            <span className="min-w-0">
              <span className="block font-medium">{t.name}</span>
              <span className="block text-sm text-muted">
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
