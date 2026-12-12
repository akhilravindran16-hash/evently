import Image from "next/image";
import Link from "next/link";
import { MapPin } from "lucide-react";
import type { EventCardData } from "@/lib/queries/events";
import { formatEventDate, money } from "@/lib/format";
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

/** Poster card for carousels and grids. */
export function EventCard({ event: e, saved, className, priority }: { event: EventCardData; saved?: boolean; className?: string; priority?: boolean }) {
  const avail = availability(e);
  return (
    <Link href={`/event/${e.slug}`} className={cn("group flex flex-col gap-3", className)}>
      <div className="relative aspect-[4/5] overflow-hidden rounded-card bg-raised">
        {e.cover_image_url ? (
          <Image src={e.cover_image_url} alt="" fill sizes="(max-width: 768px) 70vw, 300px" priority={priority} className="object-cover transition duration-500 group-hover:scale-[1.03]" unoptimized={e.cover_image_url.endsWith(".svg")} />
        ) : null}
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />
        <div className="absolute top-3 left-3 flex gap-1.5">
          {e.category_name ? <Badge className="bg-ink/60 text-fg backdrop-blur-md">{e.category_name}</Badge> : null}
          {avail ? <Badge tone={avail.tone} className="backdrop-blur-md">{avail.label}</Badge> : null}
        </div>
        {saved !== undefined ? <SaveButton eventId={e.id} saved={saved} size="sm" className="absolute top-3 right-3" /> : null}
        <div className="absolute inset-x-3 bottom-3 text-sm font-semibold text-accent">{priceLabel(e)}</div>
      </div>
      <div className="flex flex-col gap-1 px-0.5">
        <h3 className="line-clamp-2 text-[17px] leading-snug font-semibold tracking-tight">{e.title}</h3>
        <p className="text-sm text-muted">{formatEventDate(e.starts_at, e.timezone)}</p>
        <p className="flex items-center gap-1 truncate text-sm text-faint"><MapPin className="size-3.5 shrink-0" />{placeLabel(e)}</p>
      </div>
    </Link>
  );
}

/** Compact row for search results and lists. */
export function EventRow({ event: e, saved }: { event: EventCardData; saved?: boolean }) {
  const avail = availability(e);
  return (
    <Link href={`/event/${e.slug}`} className="group flex gap-4 rounded-2xl p-2 -mx-2 transition hover:bg-surface">
      <div className="relative size-24 shrink-0 overflow-hidden rounded-2xl bg-raised sm:size-28">
        {e.cover_image_url ? <Image src={e.cover_image_url} alt="" fill sizes="112px" className="object-cover" unoptimized={e.cover_image_url.endsWith(".svg")} /> : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 py-1">
        <h3 className="line-clamp-2 font-semibold leading-snug tracking-tight">{e.title}</h3>
        <p className="text-sm text-muted">{formatEventDate(e.starts_at, e.timezone)}</p>
        <p className="truncate text-sm text-faint">{placeLabel(e)}</p>
        <div className="mt-auto flex items-center gap-2">
          <span className="text-sm font-semibold text-accent">{priceLabel(e)}</span>
          {avail ? <Badge tone={avail.tone}>{avail.label}</Badge> : null}
        </div>
      </div>
      {saved !== undefined ? <SaveButton eventId={e.id} saved={saved} size="sm" className="mt-1 bg-raised" /> : null}
    </Link>
  );
}

export function Carousel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("snap-row -mx-5 md:-mx-10 md:[scroll-padding-inline:2.5rem] md:px-10", className)}>{children}</div>;
}
