import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getEventBySlug, getSeatMap, getTicketTypes } from "@/lib/queries/events";
import { TicketSelector } from "@/components/checkout/ticket-selector";
import { BackButton } from "@/components/events/back-button";
import { formatEventDate } from "@/lib/format";

export const metadata: Metadata = { title: "Select tickets", robots: { index: false } };

export default async function TicketsPage({ params, searchParams }: PageProps<"/event/[slug]/tickets">) {
  const { slug } = await params;
  const sp = await searchParams;
  const code = typeof sp.code === "string" ? sp.code : null;
  const e = await getEventBySlug(slug);
  if (!e) notFound();
  const types = await getTicketTypes(e.id, { accessCode: code });
  const hasCodeOnly = (await getTicketTypes(e.id, { includeHidden: true })).some((t) => t.visibility === "code_only");
  const seatMap = e.seating_mode !== "general_admission" ? await getSeatMap(e.id) : null;

  return (
    <div className={`mx-auto flex min-h-[100dvh] ${seatMap ? "max-w-3xl" : "max-w-xl"} flex-col px-5 pt-[calc(var(--safe-top)+12px)] md:min-h-0 md:pt-10`}>
      <header className="relative mb-5 flex h-11 items-center justify-center">
        <BackButton fallback={`/event/${e.slug}`} className="absolute left-0 bg-transparent backdrop-blur-none" />
        <div className="text-center">
          <h1 className="text-[22px] font-bold tracking-tight">{seatMap?.seats.length ? "Select Seats" : seatMap?.tables.length ? "Select Table" : "Select Tickets"}</h1>
        </div>
      </header>
      <div className="mb-5 hidden items-center gap-4 rounded-card border md:flex border-edge bg-surface p-3">
        <div className="relative size-16 shrink-0 overflow-hidden rounded-control bg-raised">
          {e.cover_image_url ? <Image src={e.cover_image_url} alt="" fill sizes="64px" className="object-cover" unoptimized={e.cover_image_url.endsWith(".svg")} /> : null}
        </div>
        <div className="min-w-0">
          <p className="truncate font-semibold">{e.title}</p>
          <p className="truncate text-sm text-muted">{formatEventDate(e.starts_at, e.timezone)} · {e.location_name ?? e.city}</p>
        </div>
      </div>
      <TicketSelector
        event={{ id: e.id, slug: e.slug, currency: e.currency }}
        types={types.map((t) => ({ ...t, sales_start: t.sales_start?.toISOString() ?? null, sales_end: t.sales_end?.toISOString() ?? null }))}
        accessCode={code}
        canUseCode={hasCodeOnly}
        seatMap={seatMap && (seatMap.seats.length || seatMap.tables.length) ? seatMap : null}
      />
    </div>
  );
}
