import type { Metadata } from "next";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { getEventBySlug, getMapTiers, getSeatsByIds, getTablesByIds } from "@/lib/queries/events";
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
  let items: { ticketTypeId: string; quantity: number; seatIds?: string[]; tableId?: string }[] = rawItems.split(",").map((p) => p.split(":")).filter(([id, q]) => /^[0-9a-f-]{36}$/.test(id) && Number(q) > 0).map(([id, q]) => ({ ticketTypeId: id, quantity: Math.min(100, Number(q)) }));
  // Seat maps: the seats and tables picked decide those tickets (one per seat, a whole
  // table per table, one table per tier). Tiers that aren't on the map keep their quantities.
  let seatLabels: { section: string; row: string; number: number }[] = [];
  let tableLabels: { section: string | null; label: string; seats: number }[] = [];
  if (event.seating_mode !== "general_admission") {
    const uuids = (v: unknown) => [...new Set((typeof v === "string" ? v : "").split(",").filter((id) => /^[0-9a-f-]{36}$/.test(id)))].slice(0, 20);
    const [seats, tables, mapTiers] = await Promise.all([getSeatsByIds(event.id, uuids(sp.seats)), getTablesByIds(event.id, uuids(sp.tables)), getMapTiers(event.id)]);
    const byTier = new Map<string, string[]>();
    for (const s of seats) if (s.tier) byTier.set(s.tier, [...(byTier.get(s.tier) ?? []), s.id]);
    const tableByTier = new Map<string, (typeof tables)[number]>();
    for (const t of tables) if (t.tier && !tableByTier.has(t.tier) && !byTier.has(t.tier)) tableByTier.set(t.tier, t);
    items = [
      ...items.filter((i) => !mapTiers.has(i.ticketTypeId)),
      ...[...byTier].map(([ticketTypeId, seatIds]) => ({ ticketTypeId, quantity: seatIds.length, seatIds })),
      ...[...tableByTier].map(([ticketTypeId, t]) => ({ ticketTypeId, quantity: t.seats, tableId: t.id })),
    ];
    seatLabels = seats;
    tableLabels = [...tableByTier.values()];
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
      <header className="relative mb-5 flex h-11 items-center justify-center gap-3 md:mb-6 md:justify-start">
        <BackButton fallback={`/event/${event.slug}/tickets`} className="absolute left-0 bg-transparent backdrop-blur-none md:static md:bg-raised" />
        <h1 className="text-[22px] font-bold tracking-tight md:text-2xl">Checkout</h1>
        <ol className="ml-auto hidden items-center gap-2 text-sm md:flex" aria-label="Steps">
          {["Tickets", "Your details", "Payment"].map((step, i) => (
            <li key={step} className="flex items-center gap-2">
              <span className={i === 0 ? "flex size-6 items-center justify-center rounded-full bg-white/10 text-xs text-muted" : i === 1 ? "flex size-6 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-ink" : "flex size-6 items-center justify-center rounded-full border border-edge text-xs text-muted"}>{i + 1}</span>
              <span className={i === 1 ? "font-medium" : "text-muted"}>{step}</span>
              {i < 2 ? <span className="mx-1 h-px w-6 bg-edge" aria-hidden /> : null}
            </li>
          ))}
        </ol>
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
        <aside className="order-first flex flex-col gap-4 md:sticky md:top-24 md:order-last md:rounded-card md:border md:border-edge md:bg-surface md:p-5">
          <div className="flex gap-4 rounded-card border border-edge bg-surface p-3 md:border-0 md:bg-transparent md:p-0">
            <div className="relative size-20 shrink-0 overflow-hidden rounded-2xl bg-raised">
              {event.cover_image_url ? <Image src={event.cover_image_url} alt="" fill sizes="80px" className="object-cover" unoptimized={event.cover_image_url.endsWith(".svg")} /> : null}
            </div>
            <div className="min-w-0">
              <p className="font-semibold leading-snug">{event.title}</p>
              <p className="text-sm text-muted">{formatEventDate(event.starts_at, event.timezone)}</p>
              <p className="truncate text-sm text-faint">{event.location_type === "online" ? "Online" : event.location_name ?? event.city}</p>
            </div>
          </div>
          <dl className="flex flex-col gap-2.5 px-1 pt-1 text-[15px] md:border-t md:border-white/5 md:px-0 md:pt-4">
            {f.lines.map((l) => (
              <div key={l.ticketTypeId} className="flex justify-between gap-3"><dt className="text-fg/85">Tickets ({l.quantity} × {l.name})</dt><dd className="tabular-nums">{fmt(l.lineSubtotalCents, f.currency)}</dd></div>
            ))}
            {seatLabels.length || tableLabels.length ? (
              <div className="flex flex-col gap-1 rounded-2xl bg-raised p-3 text-sm">
                <dt className="font-medium">{seatLabels.length ? "Your seats" : "Your table"}</dt>
                <dd className="text-muted">{[...tableLabels.map((t) => `${t.section ? `${t.section} · ` : ""}Table ${t.label} (${t.seats} seats)`), ...seatLabels.map((s) => `${s.section} · Row ${s.row}, Seat ${s.number}`)].join("; ")}</dd>
              </div>
            ) : null}
            {f.discountCents > 0 ? <div className="flex justify-between text-accent"><dt>Promo {promo?.toUpperCase()}</dt><dd className="tabular-nums">−{fmt(f.discountCents, f.currency)}</dd></div> : null}
            {f.customerFeeCents > 0 ? (
              <div className="flex justify-between gap-3"><dt className="text-fg/85">Booking fee{f.commissionTaxCents ? ` (incl. ${fmt(f.commissionTaxCents, f.currency)} VAT)` : ""}</dt><dd className="tabular-nums">{fmt(f.customerFeeCents, f.currency)}</dd></div>
            ) : null}
            <div className="mt-2 flex justify-between border-t border-white/10 pt-3.5 text-lg font-semibold"><dt>Total</dt><dd className="tabular-nums">{f.totalCents === 0 ? "Free" : fmt(f.totalCents, f.currency)}</dd></div>
          </dl>
          {quote.promoError ? <p className="text-sm text-danger">{quote.promoError}</p> : null}
          <p className="hidden text-xs leading-relaxed text-faint md:block">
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
