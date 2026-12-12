import type { Metadata } from "next";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { getEventBySlug, getSeatsByIds } from "@/lib/queries/events";
import { quoteBooking } from "@/lib/booking/quote";
import { UserError } from "@/lib/errors";
import { formatEventDate } from "@/lib/format";
import { CheckoutClient } from "@/components/checkout/checkout-client";
import { BackButton } from "@/components/events/back-button";
import { ErrorState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default async function CheckoutPage({ searchParams }: PageProps<"/checkout">) {
  const sp = await searchParams;
  const slug = typeof sp.e === "string" ? sp.e : "";
  const rawItems = typeof sp.items === "string" ? sp.items : "";
  const promo = typeof sp.promo === "string" ? sp.promo : null;
  const code = typeof sp.code === "string" ? sp.code : null;
  const event = slug ? await getEventBySlug(slug) : null;
  if (!event) notFound();
  let items: { ticketTypeId: string; quantity: number; seatIds?: string[] }[] = rawItems.split(",").map((p) => p.split(":")).filter(([id, q]) => /^[0-9a-f-]{36}$/.test(id) && Number(q) > 0).map(([id, q]) => ({ ticketTypeId: id, quantity: Math.min(100, Number(q)) }));
  // Reserved seating: the seats picked decide the tickets (one per seat, priced by the seat's tier).
  let seatLabels: { section: string; row: string; number: number }[] = [];
  if (event.seating_mode === "reserved") {
    const ids = [...new Set((typeof sp.seats === "string" ? sp.seats : "").split(",").filter((id) => /^[0-9a-f-]{36}$/.test(id)))].slice(0, 20);
    const seats = await getSeatsByIds(event.id, ids);
    const byTier = new Map<string, string[]>();
    for (const s of seats) if (s.tier) byTier.set(s.tier, [...(byTier.get(s.tier) ?? []), s.id]);
    items = [...byTier].map(([ticketTypeId, seatIds]) => ({ ticketTypeId, quantity: seatIds.length, seatIds }));
    seatLabels = seats;
  }
  if (items.length === 0) redirect(`/event/${event.slug}/tickets`);

  const viewer = await getViewer();
  let quote;
  try {
    quote = await quoteBooking({ eventId: event.id, items: items.map(({ ticketTypeId, quantity }) => ({ ticketTypeId, quantity })), promoCode: promo });
  } catch (e) {
    return (
      <div className="mx-auto max-w-xl px-5 py-16">
        <ErrorState title="These tickets aren't available" body={e instanceof UserError ? e.message : "Please choose your tickets again."} action={<LinkButton href={`/event/${event.slug}/tickets`}>Choose tickets</LinkButton>} />
      </div>
    );
  }
  const f = quote.fees;

  return (
    <div className="mx-auto max-w-5xl px-5 pt-[calc(var(--safe-top)+12px)] pb-16 md:pt-10">
      <header className="mb-6 flex items-center gap-3">
        <BackButton fallback={`/event/${event.slug}/tickets`} className="bg-raised" />
        <h1 className="text-xl font-semibold tracking-tight">Checkout</h1>
      </header>
      <div className="flex flex-col gap-6 md:grid md:grid-cols-[1fr_380px] md:items-start md:gap-10">
        <CheckoutClient
          eventId={event.id}
          eventSlug={event.slug}
          items={items}
          promoCode={quote.promoError ? null : promo}
          accessCode={code}
          totalCents={f.totalCents}
          currency={f.currency}
          viewer={viewer ? { email: viewer.email, fullName: viewer.fullName ?? "" } : null}
          stripeKey={env.stripe.publishableKey || null}
        />
        <aside className="order-first flex flex-col gap-4 rounded-card bg-surface p-5 md:sticky md:top-24 md:order-last">
          <div className="flex gap-4">
            <div className="relative size-20 shrink-0 overflow-hidden rounded-2xl bg-raised">
              {event.cover_image_url ? <Image src={event.cover_image_url} alt="" fill sizes="80px" className="object-cover" unoptimized={event.cover_image_url.endsWith(".svg")} /> : null}
            </div>
            <div className="min-w-0">
              <p className="font-semibold leading-snug">{event.title}</p>
              <p className="text-sm text-muted">{formatEventDate(event.starts_at, event.timezone)}</p>
              <p className="truncate text-sm text-faint">{event.location_type === "online" ? "Online" : event.location_name ?? event.city}</p>
            </div>
          </div>
          <dl className="flex flex-col gap-2 border-t border-white/5 pt-4 text-[15px]">
            {f.lines.map((l) => (
              <div key={l.ticketTypeId} className="flex justify-between gap-3"><dt className="text-muted">{l.quantity} × {l.name}</dt><dd className="tabular-nums">{fmt(l.lineSubtotalCents, f.currency)}</dd></div>
            ))}
            {seatLabels.length ? (
              <div className="flex flex-col gap-1 rounded-2xl bg-raised p-3 text-sm">
                <dt className="font-medium">Your seats</dt>
                <dd className="text-muted">{seatLabels.map((s) => `${s.section} · Row ${s.row}, Seat ${s.number}`).join("; ")}</dd>
              </div>
            ) : null}
            {f.discountCents > 0 ? <div className="flex justify-between text-accent"><dt>Promo {promo?.toUpperCase()}</dt><dd className="tabular-nums">−{fmt(f.discountCents, f.currency)}</dd></div> : null}
            {f.customerFeeCents > 0 ? (
              <div className="flex justify-between gap-3"><dt className="text-muted">Booking fee{f.commissionTaxCents ? ` (incl. ${fmt(f.commissionTaxCents, f.currency)} VAT)` : ""}</dt><dd className="tabular-nums">{fmt(f.customerFeeCents, f.currency)}</dd></div>
            ) : null}
            <div className="mt-2 flex justify-between border-t border-white/5 pt-3 text-lg font-semibold"><dt>Total</dt><dd className="tabular-nums">{f.totalCents === 0 ? "Free" : fmt(f.totalCents, f.currency)}</dd></div>
          </dl>
          {quote.promoError ? <p className="text-sm text-danger">{quote.promoError}</p> : null}
          <p className="text-xs leading-relaxed text-faint">
            {f.rule.bearer === "customer" && f.customerFeeCents > 0 ? "The booking fee covers secure payments, ticketing and support. " : "No booking fee on this order. "}
            Prices include any VAT payable on tickets. Tickets are held for you for 15 minutes once you continue.
          </p>
        </aside>
      </div>
    </div>
  );
}

function fmt(cents: number, currency: string) {
  return new Intl.NumberFormat("en-IE", { style: "currency", currency }).format(cents / 100);
}
