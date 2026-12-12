import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Armchair, Check, ExternalLink, X } from "lucide-react";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { ownedEvent, publishChecks, STEPS, utcToZoned, type EventRow } from "@/lib/organiser/events";
import { resolveFeeRule } from "@/lib/fees/resolve";
import { calculateFees } from "@/lib/fees/engine";
import { formatEventRange, money, refundCopy } from "@/lib/format";
import { BasicsStep, DateStep, LocationStep, MediaStep, PublishStep, SettingsStep, Stepper, TicketsStep, type TicketDraft } from "@/components/organiser/wizard";

export const metadata: Metadata = { title: "Edit event" };

const toLocalInput = (d: Date | null, tz: string) => (d ? (({ date, time }) => `${date}T${time}`)(utcToZoned(d, tz)) : "");

export default async function EditEventPage({ params, searchParams }: PageProps<"/organiser/events/[id]/edit">) {
  const { organiserId, role } = await requireOrganiser(["owner", "admin", "staff"]);
  const { id } = await params;
  const sp = await searchParams;
  const step = Math.min(7, Math.max(1, Number(sp.step) || 1));
  const wantsSeats = sp.reserved === "1";
  let e: EventRow;
  try { e = await ownedEvent(sql, id, organiserId); } catch (err) { if (err instanceof UserError) notFound(); throw err; }
  const back = `/organiser/events/${id}/edit?step=${step - 1}`;
  const tickets = await sql<{ id: string; name: string; description: string; kind: string; price_cents: number; total: number; sold: number; held: number; admits: number; max_per_order: number; sales_start: Date | null; sales_end: Date | null; visibility: string; access_code: string | null }[]>`
    select t.id, t.name, t.description, t.kind, t.price_cents, i.total, i.sold, i.held, t.admits, t.max_per_order, t.sales_start, t.sales_end, t.visibility, t.access_code
    from ticket_types t join ticket_inventory i on i.ticket_type_id = t.id where t.event_id = ${id} and t.active order by t.sort`;
  const checks = await publishChecks(id, organiserId);
  const done = [true, true, checks.find((c) => c.key === "location")!.ok, !!e.cover_image_url, tickets.length > 0, step > 6 || e.status !== "draft", e.status !== "draft"];

  let body: React.ReactNode;
  if (step === 1) {
    const categories = await sql<{ id: number; name: string }[]>`select id, name from event_categories where active or id = ${e.category_id ?? 0} order by sort, name`;
    body = <BasicsStep e={e} categories={categories} />;
  } else if (step === 2) {
    const s = utcToZoned(e.starts_at, e.timezone), en = utcToZoned(e.ends_at, e.timezone);
    body = <DateStep id={id} back={back} v={{ startDate: s.date, startTime: s.time, endDate: en.date, endTime: en.time, timezone: e.timezone }} />;
  } else if (step === 3) {
    const countries = await sql<{ code: string; name: string }[]>`select code, name from countries where enabled order by name`;
    body = <LocationStep id={id} back={back} e={e} countries={countries} />;
  } else if (step === 4) {
    const images = await sql<{ id: string; url: string }[]>`select id, url from event_images where event_id = ${id} order by sort`;
    body = <MediaStep id={id} back={back} cover={e.cover_image_url} images={images} />;
  } else if (step === 5) {
    const rule = await resolveFeeRule(sql, { eventId: id, organiserId, country: e.country });
    const sample = calculateFees({ currency: e.currency, rule, lines: [{ ticketTypeId: "x", name: "x", unitPriceCents: 2000, quantity: 1 }] });
    const hint = rule.bearer === "customer"
      ? `Free tickets have no fees. On a ${money(2000, e.currency)} ticket the buyer pays ${money(sample.totalCents, e.currency)} (incl. ${money(sample.customerFeeCents, e.currency)} booking fee) and you receive ${money(sample.organiserNetCents, e.currency)}.`
      : rule.bearer === "organiser" ? `Free tickets have no fees. On a ${money(2000, e.currency)} ticket you receive ${money(sample.organiserNetCents, e.currency)} after our ${money(sample.applicationFeeCents, e.currency)} fee.`
      : `No booking fees apply to this event.`;
    const drafts: TicketDraft[] = tickets.map((t) => ({ id: t.id, name: t.name, description: t.description, kind: t.kind === "free" ? "general_admission" : t.kind, price: t.price_cents ? (t.price_cents / 100).toFixed(2) : "0",
      quantity: String(t.total), admits: String(t.admits), maxPerOrder: String(t.max_per_order), salesStart: toLocalInput(t.sales_start, e.timezone), salesEnd: toLocalInput(t.sales_end, e.timezone),
      visibility: t.visibility, accessCode: t.access_code ?? "", sold: t.sold + t.held }));
    body = (
      <>
        {wantsSeats && e.seating_mode === "general_admission" ? <p className="mb-2 text-sm font-medium text-accent">You chose reserved seating: add your ticket prices, then draw the seat map.</p> : null}
        <Link href={`/organiser/events/${id}/seating`} className={`mb-5 flex items-center gap-3 rounded-card border bg-raised/40 p-4 transition hover:border-white/25 ${wantsSeats && e.seating_mode === "general_admission" ? "border-accent/60" : "border-edge"}`}>
          <Armchair className="size-5 text-accent" />
          <span className="flex-1"><span className="block font-medium">Seating: {e.seating_mode === "general_admission" ? "general admission" : e.seating_mode === "mixed" ? "mixed seating and standing" : "reserved seating"}</span>
            <span className="block text-sm text-muted">{e.seating_mode === "general_admission" ? "No seat map needed. Add one for reserved seats, tables or VIP sections." : "Quantities for tiers on the seat map follow the map."}</span></span>
          <span className="text-sm text-accent">{e.seating_mode === "general_admission" ? "Add a seat map" : "Edit seat map"}</span>
        </Link>
        <TicketsStep id={id} back={back} initial={drafts} currency={e.currency} feeHint={hint} />
      </>
    );
  } else if (step === 6) {
    body = <SettingsStep id={id} back={back} e={e} />;
  } else {
    const ready = checks.every((c) => c.ok);
    body = (
      <div className="flex flex-col gap-6">
        <div className="overflow-hidden rounded-card border border-white/10">
          {e.cover_image_url ? <img src={e.cover_image_url} alt="" className="aspect-[2/1] w-full object-cover" /> : <div className="aspect-[2/1] bg-raised" />}
          <div className="flex flex-col gap-1 p-4">
            <p className="text-xl font-semibold">{e.title}</p>
            <p className="text-muted">{formatEventRange(e.starts_at, e.ends_at, e.timezone)}</p>
            <p className="text-muted">{e.location_type === "online" ? "Online" : [e.location_name, e.city].filter(Boolean).join(", ")}</p>
            <p className="mt-2 text-sm">{tickets.map((t) => `${t.name} ${money(t.price_cents, e.currency)}`).join(" · ")}</p>
            <p className="text-sm text-muted">{refundCopy[e.refund_policy]}</p>
          </div>
        </div>
        <ul className="flex flex-col gap-2">
          {checks.map((c) => (
            <li key={c.key} className="flex items-center gap-3">
              <span className={c.ok ? "flex size-6 items-center justify-center rounded-full bg-accent text-ink" : "flex size-6 items-center justify-center rounded-full bg-danger/20 text-danger"}>{c.ok ? <Check className="size-3.5" /> : <X className="size-3.5" />}</span>
              <span className="flex-1">{c.label}</span>
              {!c.ok && c.fix ? (c.fix.startsWith("?") || c.fix.startsWith("/") ? <Link className="text-sm text-accent" href={c.fix.startsWith("?") ? `/organiser/events/${id}/edit${c.fix}` : c.fix}>Fix</Link> : <span className="text-sm text-muted">{c.fix}</span>) : null}
            </li>
          ))}
        </ul>
        <PublishStep id={id} back={back} ready={ready} canPublish={role !== "staff"} status={e.status} />
      </div>
    );
  }
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><Link href={`/organiser/events/${id}`} className="text-sm text-muted hover:text-fg">← {e.title}</Link><h1 className="text-[28px] font-semibold tracking-tight">Edit event</h1></div>
        {e.status !== "draft" ? <Link href={`/event/${e.slug}`} target="_blank" className="flex items-center gap-1.5 text-sm text-muted hover:text-fg">View live page<ExternalLink className="size-4" /></Link> : null}
      </div>
      <Stepper steps={STEPS} current={step} eventId={id} done={done} />
      <section className="rounded-card bg-surface p-5 md:p-7"><h2 className="mb-5 text-xl font-semibold">{STEPS[step - 1]}</h2>{body}</section>
    </div>
  );
}
