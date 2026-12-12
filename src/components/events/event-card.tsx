import Image from "next/image";
import Link from "next/link";
import type { EventCardData } from "@/lib/queries/events";
import { clock, formatEventDate, money, shortDay } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Badge } from "@/components/ui/card";
import { SaveButton } from "./save-button";

export function priceLabel(e: Pick<EventCardData, "min_price" | "currency">) {
  if (e.min_price == null) return null;
  return e.min_price === 0 ? "Free" : `From ${money(e.min_price, e.currency)}`;
}

export function availability(e: Pick<EventCardData, "remaining" | "total">) {
  if (e.total === 0) return null;
  if (e.remaining <= 0) return { label: "Sold out", tone: "danger" as const };
  if (e.remaining <= Math.max(10, e.total * 0.1)) return { label: `${e.remaining} left`, tone: "warning" as const };
  return null;
}

export function placeLabel(e: Pick<EventCardData, "location_type" | "location_name" | "city">) {
  if (e.location_type === "online") return "Online";
  if (e.location_type === "private") return e.city ? `Private location · ${e.city}` : "Private location";
  return [e.location_name, e.city].filter(Boolean).join(", ");
}

function venueLine(e: Pick<EventCardData, "location_type" | "location_name" | "city">) {
  if (e.location_type === "online") return "Online";
  if (e.location_type === "private") return e.city ?? "Private location";
  return [e.location_name, e.city].filter(Boolean).join(" · ");
}

/**
 * The one event card used across TIVIO.ie: 4:3 photo with the save heart, date in lime,
 * a two-line title, venue and city, and the starting price. Fixed text heights keep grids aligned.
 */
export function EventCard({ event: e, saved, className, priority, sizes, compact }: { event: EventCardData; saved?: boolean; className?: string; priority?: boolean; sizes?: string; compact?: boolean }) {
  const avail = availability(e);
  return (
    <article className={cn("group relative flex flex-col transition active:scale-[0.98] active:opacity-80", className)}>
      <div className={cn("relative overflow-hidden bg-raised ring-1 ring-edge transition duration-300 group-hover:ring-white/15", compact ? "aspect-square rounded-xl md:aspect-[4/3] md:rounded-media" : "aspect-[4/3] rounded-media")}>
        {e.cover_image_url ? (
          <Image src={e.cover_image_url} alt="" fill sizes={sizes ?? "(max-width: 768px) 72vw, (max-width: 1280px) 33vw, 300px"} priority={priority}
            className="object-cover transition duration-500 ease-out group-hover:scale-[1.04]" unoptimized={e.cover_image_url.endsWith(".svg")} />
        ) : null}
        <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/45 to-transparent" />
        {avail ? <Badge tone={avail.tone} className={cn("absolute bg-ink/70 backdrop-blur-md", compact ? "top-2 left-2 text-[11px]" : "top-3 left-3")}>{avail.label}</Badge> : null}
        <SaveButton eventId={e.id} saved={saved ?? false} size="sm" className={cn("absolute z-10", compact ? "top-1.5 right-1.5 size-8" : "top-2.5 right-2.5 size-9")} />
      </div>
      <div className={cn("flex flex-col", compact ? "gap-0.5 pt-2 md:gap-1 md:pt-3" : "gap-1 pt-3")}>
        <p className={cn("font-semibold text-accent", compact ? "text-[12px] md:text-[13px]" : "text-[13px]")}>{compact ? `${shortDay(e.starts_at, e.timezone)} · ${clock(e.starts_at, e.timezone)}` : formatEventDate(e.starts_at, e.timezone)}</p>
        <h3 className={cn("line-clamp-2 min-h-[2.5em] leading-tight font-semibold tracking-[-0.015em]", compact ? "text-[14px] md:text-[17px]" : "text-[17px]")}>
          <Link href={`/event/${e.slug}`} className="outline-none after:absolute after:inset-0 after:rounded-media focus-visible:underline">{e.title}</Link>
        </h3>
        <p className={cn("truncate text-muted", compact ? "text-[12px] md:text-sm" : "text-sm")}>{venueLine(e)}</p>
        <p className={cn("font-semibold", compact ? "text-[13px] md:text-[15px]" : "text-[15px]")}>{priceLabel(e) ?? "\u00a0"}</p>
      </div>
    </article>
  );
}

/** Large editorial card for the featured slot: full-bleed photo with the details over a scrim. */
export function FeatureCard({ event: e, saved, className, priority, size = "lg" }: { event: EventCardData; saved?: boolean; className?: string; priority?: boolean; size?: "lg" | "md" }) {
  return (
    <article className={cn("group relative isolate flex overflow-hidden rounded-card bg-raised ring-1 ring-edge", size === "lg" ? "min-h-[420px] md:min-h-[560px]" : "min-h-[260px]", className)}>
      {e.cover_image_url ? (
        <Image src={e.cover_image_url} alt="" fill priority={priority} sizes={size === "lg" ? "(max-width: 768px) 100vw, 60vw" : "(max-width: 768px) 100vw, 30vw"}
          className="-z-10 object-cover transition duration-700 ease-out group-hover:scale-[1.03]" unoptimized={e.cover_image_url.endsWith(".svg")} />
      ) : null}
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
      <SaveButton eventId={e.id} saved={saved ?? false} className="absolute top-4 right-4 z-10" />
      <div className={cn("mt-auto flex w-full flex-col gap-2", size === "lg" ? "p-6 md:p-9" : "p-5")}>
        {e.category_name ? <span className="eyebrow text-fg/80">{e.category_name}</span> : null}
        <h3 className={cn("font-bold tracking-[-0.035em]", size === "lg" ? "text-[2rem] leading-[1.02] md:text-[3.25rem]" : "text-[1.375rem] leading-tight")}>
          <Link href={`/event/${e.slug}`} className="outline-none after:absolute after:inset-0 focus-visible:underline">{e.title}</Link>
        </h3>
        <p className={cn("text-fg/85", size === "lg" ? "text-base md:text-lg" : "text-sm")}>{formatEventDate(e.starts_at, e.timezone)} · {e.location_type === "online" ? "Online" : e.city}</p>
        {priceLabel(e) ? <p className={cn("font-semibold text-accent", size === "lg" ? "text-lg" : "text-[15px]")}>{priceLabel(e)}</p> : null}
      </div>
    </article>
  );
}

/** Row for search results and lists (square thumbnail, details, lime price, heart top-right). */
export function EventRow({ event: e, saved }: { event: EventCardData; saved?: boolean }) {
  const avail = availability(e);
  return (
    <article className="relative flex gap-3.5 border-b border-white/[0.07] py-3 last:border-0">
      <div className="relative size-[80px] shrink-0 overflow-hidden rounded-xl bg-raised">
        {e.cover_image_url ? <Image src={e.cover_image_url} alt="" fill sizes="80px" className="object-cover" unoptimized={e.cover_image_url.endsWith(".svg")} /> : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug tracking-tight">
          <Link href={`/event/${e.slug}`} className="outline-none after:absolute after:inset-0 focus-visible:underline">{e.title}</Link>
        </h3>
        <p className="text-[13px] text-muted">{shortDay(e.starts_at, e.timezone)} · {clock(e.starts_at, e.timezone)}</p>
        <p className="truncate text-[13px] text-muted">{placeLabel(e)}</p>
        <div className="mt-0.5 flex items-center gap-2">
          <span className="text-[15px] font-semibold text-accent">{priceLabel(e)}</span>
          {avail ? <Badge tone={avail.tone}>{avail.label}</Badge> : null}
        </div>
      </div>
      {saved !== undefined ? <SaveButton eventId={e.id} saved={saved} size="sm" className="relative z-10 -mt-1 -mr-2 bg-transparent backdrop-blur-none" /> : null}
    </article>
  );
}

export function Carousel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("snap-row -mx-5 md:-mx-10 md:[scroll-padding-inline:2.5rem] md:px-10", className)}>{children}</div>;
}

/** Desktop "Featured Events" card: photo with category pill and title over a scrim, then date, venue and a lime price. */
export function FeaturedTile({ event: e, saved }: { event: EventCardData; saved?: boolean }) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-card border border-edge bg-surface transition hover:border-white/20 active:scale-[0.99]">
      <div className="relative aspect-[16/10] overflow-hidden bg-raised">
        {e.cover_image_url ? <Image src={e.cover_image_url} alt="" fill sizes="(max-width: 1280px) 25vw, 320px" className="object-cover transition duration-500 group-hover:scale-[1.04]" unoptimized={e.cover_image_url.endsWith(".svg")} /> : null}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-surface via-surface/20 to-transparent" />
        <SaveButton eventId={e.id} saved={saved ?? false} size="sm" className="absolute top-2 right-2 z-10 size-8" />
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-start gap-1.5 px-3.5 pb-2.5">
          {e.category_name ? <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-ink">{e.category_name}</span> : null}
          <h3 className="line-clamp-2 text-[16px] leading-tight font-bold tracking-[-0.02em]">
            <Link href={`/event/${e.slug}`} className="outline-none focus-visible:underline">{e.title}</Link>
          </h3>
        </div>
      </div>
      {/* The whole card opens the event (the heart stays on top). */}
      <Link href={`/event/${e.slug}`} tabIndex={-1} aria-hidden className="absolute inset-0 z-[5]" />
      <div className="flex items-end justify-between gap-3 px-3.5 pt-1 pb-3">
        <div className="min-w-0 text-[12px] text-fg/85">
          <p className="truncate">{shortDay(e.starts_at, e.timezone)} · {clock(e.starts_at, e.timezone)}</p>
          <p className="truncate text-muted">{placeLabel(e)}</p>
        </div>
        {priceLabel(e) ? <span className="shrink-0 rounded-full bg-accent px-2.5 py-0.5 text-[12px] font-semibold text-accent-ink">{priceLabel(e)}</span> : null}
      </div>
    </article>
  );
}
