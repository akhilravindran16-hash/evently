import Image from "next/image";
import Link from "next/link";
import type { EventCardData } from "@/lib/queries/events";
import { formatEventDate, money, shortDay } from "@/lib/format";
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

/** Card for carousels and grids: image on top, details below (as in the TIVIO.ie collage). */
export function EventCard({ event: e, saved, className, priority }: { event: EventCardData; saved?: boolean; className?: string; priority?: boolean }) {
  const avail = availability(e);
  return (
    <Link href={`/event/${e.slug}`} className={cn("group flex flex-col overflow-hidden rounded-card bg-surface shadow-card", className)}>
      <div className="relative aspect-[7/5] overflow-hidden bg-raised">
        {e.cover_image_url ? (
          <Image src={e.cover_image_url} alt="" fill sizes="(max-width: 768px) 70vw, 320px" priority={priority} className="object-cover transition duration-500 group-hover:scale-[1.03]" unoptimized={e.cover_image_url.endsWith(".svg")} />
        ) : null}
        {avail ? <Badge tone={avail.tone} className="absolute top-3 left-3 backdrop-blur-md">{avail.label}</Badge> : null}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <h3 className="line-clamp-1 text-[16px] font-semibold tracking-tight">{e.title}</h3>
        <p className="truncate text-sm text-muted">{shortDay(e.starts_at, e.timezone)} · {e.location_type === "online" ? "Online" : e.city}</p>
        <div className="mt-1 flex items-center justify-between">
          <span className="text-[15px] font-semibold">{priceLabel(e)}</span>
          {saved !== undefined ? <SaveButton eventId={e.id} saved={saved} size="sm" className="bg-transparent backdrop-blur-none" /> : null}
        </div>
      </div>
    </Link>
  );
}

/** Row for search results and lists (thumbnail, details, lime price, heart). */
export function EventRow({ event: e, saved }: { event: EventCardData; saved?: boolean }) {
  const avail = availability(e);
  return (
    <Link href={`/event/${e.slug}`} className="group flex gap-4 border-b border-white/5 py-3.5 last:border-0">
      <div className="relative size-[88px] shrink-0 overflow-hidden rounded-2xl bg-raised">
        {e.cover_image_url ? <Image src={e.cover_image_url} alt="" fill sizes="88px" className="object-cover" unoptimized={e.cover_image_url.endsWith(".svg")} /> : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 className="line-clamp-2 font-semibold leading-snug tracking-tight">{e.title}</h3>
        <p className="text-sm text-muted">{formatEventDate(e.starts_at, e.timezone)}</p>
        <p className="truncate text-sm text-muted">{placeLabel(e)}</p>
        <div className="flex items-center gap-2">
          <span className="font-semibold text-accent">{priceLabel(e)}</span>
          {avail ? <Badge tone={avail.tone}>{avail.label}</Badge> : null}
        </div>
      </div>
      {saved !== undefined ? <SaveButton eventId={e.id} saved={saved} size="sm" className="bg-transparent backdrop-blur-none" /> : null}
    </Link>
  );
}

export function Carousel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("snap-row -mx-5 md:-mx-10 md:[scroll-padding-inline:2.5rem] md:px-10", className)}>{children}</div>;
}
