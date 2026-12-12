import type { Metadata } from "next";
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
  const seatMap = e.seating_mode === "reserved" ? await getSeatMap(e.id) : null;

  return (
    <div className={`mx-auto flex min-h-[100dvh] ${seatMap ? "max-w-3xl" : "max-w-xl"} flex-col px-5 pt-[calc(var(--safe-top)+12px)] md:min-h-0 md:pt-10`}>
      <header className="relative mb-6 flex h-11 items-center justify-center">
        <BackButton fallback={`/event/${e.slug}`} className="absolute left-0 bg-transparent backdrop-blur-none" />
        <div className="text-center">
          <h1 className="text-[22px] font-bold tracking-tight">{seatMap ? "Choose your seats" : "Select tickets"}</h1>
          <p className="sr-only">{e.title} · {formatEventDate(e.starts_at, e.timezone)}</p>
        </div>
      </header>
      <TicketSelector
        event={{ id: e.id, slug: e.slug, currency: e.currency }}
        types={types.map((t) => ({ ...t, sales_start: t.sales_start?.toISOString() ?? null, sales_end: t.sales_end?.toISOString() ?? null }))}
        accessCode={code}
        canUseCode={hasCodeOnly}
        seatMap={seatMap && seatMap.seats.length ? seatMap : null}
      />
    </div>
  );
}
