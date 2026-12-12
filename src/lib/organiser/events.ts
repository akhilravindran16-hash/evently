import "server-only";
import { z } from "zod";
import { sql, type Db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { slugify } from "@/lib/format";
import { audit } from "@/lib/audit";

export const STEPS = ["Basics", "Date & time", "Location", "Media", "Tickets", "Settings", "Review"] as const;

/** Load an event only if it belongs to the organiser the viewer is acting for. */
export async function ownedEvent(db: Db, eventId: string, organiserId: string, lock = false) {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) throw new UserError("Event not found.", "not_found", 404);
  const [e] = lock
    ? await db<EventRow[]>`select * from events where id = ${eventId} and organiser_id = ${organiserId} for update`
    : await db<EventRow[]>`select * from events where id = ${eventId} and organiser_id = ${organiserId}`;
  if (!e) throw new UserError("Event not found.", "not_found", 404);
  return e;
}

export interface EventRow {
  id: string; organiser_id: string; slug: string; title: string; summary: string; description: string; category_id: number | null; tags: string[];
  lineup: { name: string; role?: string }[]; cover_image_url: string | null; status: string; publish_at: Date | null; published_at: Date | null;
  starts_at: Date; ends_at: Date; timezone: string; location_type: string; location_name: string | null; address_line: string | null; city: string | null;
  postcode: string | null; country: string; lat: number | null; lng: number | null; online_url: string | null; private_location_note: string | null;
  meeting_point_note: string | null; age_restriction: number | null; accessibility_info: string | null; policies: string | null; refund_policy: string;
  capacity: number | null; currency: string; waitlist_enabled: boolean; transfers_enabled: boolean;
  seating_mode: "general_admission" | "reserved" | "tables" | "mixed"; seating_layout: import("@/lib/seating/layout").LayoutSpec | null;
}

/** Wall-clock date + time in a timezone to an absolute instant. */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new UserError("Enter a valid date and time.", "invalid_date", 400);
  const asUtc = new Date(`${date}T${time}:00Z`);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(asUtc);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const shown = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
  return new Date(asUtc.getTime() - (shown - asUtc.getTime()));
}
export function utcToZoned(d: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour")}:${g("minute")}` };
}

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));

export const basicsSchema = z.object({
  title: z.string().trim().min(3, "Title needs at least 3 characters.").max(140),
  categoryId: z.coerce.number().int().positive("Pick a category."),
  summary: z.string().trim().max(280).default(""),
  description: z.string().trim().max(20000).default(""),
  tags: z.string().trim().max(300).default(""),
  lineup: z.string().trim().max(4000).default(""),
});
export const dateSchema = z.object({
  startDate: z.string(), startTime: z.string(), endDate: z.string(), endTime: z.string(),
  timezone: z.enum(["Europe/Dublin", "Europe/London"]),
});
export const locationSchema = z.object({
  locationType: z.enum(["venue", "address", "online", "private", "meeting_point"]),
  locationName: opt(160), addressLine: opt(200), city: opt(80), postcode: opt(20), country: z.string().length(2),
  lat: z.union([z.literal(""), z.coerce.number().min(-90).max(90)]).optional(),
  lng: z.union([z.literal(""), z.coerce.number().min(-180).max(180)]).optional(),
  onlineUrl: z.union([z.literal(""), z.string().trim().url("Enter a full link starting with https://").max(500)]).optional(),
  privateNote: opt(500), meetingPoint: opt(500),
});
export const settingsSchema = z.object({
  capacity: z.union([z.literal(""), z.coerce.number().int().positive().max(1_000_000)]).optional(),
  ageRestriction: z.union([z.literal(""), z.coerce.number().int().min(0).max(25)]).optional(),
  refundPolicy: z.enum(["no_refunds", "until_7_days", "until_24_hours", "any_time"]),
  transfers: z.boolean(), waitlist: z.boolean(),
  accessibility: opt(1000), policies: opt(2000),
});
export const ticketSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Name each ticket.").max(80),
  description: z.string().trim().max(300).default(""),
  kind: z.enum(["general_admission", "early_bird", "standard", "vip", "group", "free"]),
  priceCents: z.number().int().min(0).max(10_000_00),
  quantity: z.number().int().min(1, "Quantity must be at least 1.").max(100_000),
  admits: z.number().int().min(1).max(50).default(1),
  maxPerOrder: z.number().int().min(1).max(50).default(10),
  salesStart: z.string().optional().nullable(), salesEnd: z.string().optional().nullable(),
  visibility: z.enum(["public", "hidden", "code_only"]),
  accessCode: z.string().trim().max(40).optional().nullable(),
});
export type TicketInput = z.infer<typeof ticketSchema>;

export async function createDraft(organiserId: string, userId: string, basics: z.infer<typeof basicsSchema>) {
  const [org] = await sql<{ country: string; currency: string; tz: string }[]>`select o.country, c.currency, c.default_timezone as tz from organisers o join countries c on c.code = o.country where o.id = ${organiserId}`;
  const start = new Date(Date.now() + 14 * 86_400_000); start.setUTCHours(18, 0, 0, 0);
  const end = new Date(start.getTime() + 4 * 3_600_000);
  const slug = `${slugify(basics.title)}-${Math.random().toString(36).slice(2, 7)}`;
  const [e] = await sql<{ id: string }[]>`
    insert into events (organiser_id, slug, title, summary, description, category_id, tags, lineup, starts_at, ends_at, timezone, country, currency, status)
    values (${organiserId}, ${slug}, ${basics.title}, ${basics.summary}, ${basics.description}, ${basics.categoryId}, ${parseTags(basics.tags)}, ${sql.json(parseLineup(basics.lineup) as never)},
            ${start}, ${end}, ${org.tz}, ${org.country}, ${org.currency}, 'draft') returning id`;
  await audit(sql, { actorId: userId, action: "event.created", entityType: "event", entityId: e.id, after: { title: basics.title } });
  return e.id;
}

export const parseTags = (s: string) => [...new Set(s.split(",").map((t) => t.trim()).filter(Boolean))].slice(0, 8).map((t) => t.slice(0, 30));
export const parseLineup = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 30).map((l) => { const [name, role] = l.split(/\s+[–—-]\s+/); return role ? { name: name.slice(0, 80), role: role.slice(0, 60) } : { name: l.slice(0, 80) }; });

/** Replace the event's ticket types. Sold tiers can't drop below what's sold and are deactivated, never deleted. */
export async function saveTickets(eventId: string, organiserId: string, userId: string, tickets: TicketInput[]) {
  if (tickets.length === 0) throw new UserError("Add at least one ticket type.", "no_tickets", 400);
  if (tickets.length > 20) throw new UserError("Up to 20 ticket types per event.", "too_many", 400);
  await sql.begin(async (tx) => {
    const e = await ownedEvent(tx, eventId, organiserId, true);
    if (["cancelled", "removed", "completed"].includes(e.status)) throw new UserError("This event can no longer be edited.", "locked", 409);
    const existing = await tx<{ id: string; sold: number; held: number; price_cents: number }[]>`
      select t.id, i.sold, i.held, t.price_cents from ticket_types t join ticket_inventory i on i.ticket_type_id = t.id where t.event_id = ${eventId} for update of i`;
    const keep = new Set(tickets.map((t) => t.id).filter(Boolean));
    for (const x of existing) {
      if (keep.has(x.id)) continue;
      if (x.sold + x.held > 0) await tx`update ticket_types set active = false where id = ${x.id}`;
      else await tx`delete from ticket_types where id = ${x.id}`;
    }
    for (const [i, t] of tickets.entries()) {
      const free = t.priceCents === 0;
      if (t.visibility === "code_only" && !t.accessCode) throw new UserError(`"${t.name}" needs an access code.`, "access_code", 400);
      const kind = free ? "free" : t.kind === "free" ? "general_admission" : t.kind;
      const start = t.salesStart ? new Date(t.salesStart) : null, end = t.salesEnd ? new Date(t.salesEnd) : null;
      if (start && end && end <= start) throw new UserError(`"${t.name}": sales must end after they start.`, "sales_window", 400);
      const prior = t.id ? existing.find((x) => x.id === t.id) : undefined;
      if (t.id && !prior) throw new UserError("Ticket type not found.", "not_found", 404);
      if (prior) {
        if (t.quantity < prior.sold + prior.held) throw new UserError(`"${t.name}": quantity can't go below the ${prior.sold + prior.held} already sold or reserved.`, "below_sold", 409);
        await tx`update ticket_types set name = ${t.name}, description = ${t.description}, kind = ${kind}, price_cents = ${t.priceCents}, admits = ${t.admits},
                 max_per_order = ${t.maxPerOrder}, sales_start = ${start}, sales_end = ${end}, visibility = ${t.visibility}, access_code = ${t.accessCode || null}, sort = ${i}, active = true
                 where id = ${prior.id}`;
        await tx`update ticket_inventory set total = ${t.quantity}, updated_at = now() where ticket_type_id = ${prior.id}`;
      } else {
        const [n] = await tx<{ id: string }[]>`insert into ticket_types (event_id, name, description, kind, price_cents, currency, admits, max_per_order, sales_start, sales_end, visibility, access_code, sort)
          values (${eventId}, ${t.name}, ${t.description}, ${kind}, ${t.priceCents}, ${e.currency}, ${t.admits}, ${t.maxPerOrder}, ${start}, ${end}, ${t.visibility}, ${t.accessCode || null}, ${i}) returning id`;
        await tx`insert into ticket_inventory (ticket_type_id, total) values (${n.id}, ${t.quantity})`;
      }
    }
    // Tiers on a seat map sell exactly the seats, tables and standing space drawn for them.
    const { syncMapInventory } = await import("./seating");
    await syncMapInventory(tx, eventId);
    await audit(tx, { actorId: userId, action: "event.tickets_saved", entityType: "event", entityId: eventId, after: tickets.map((t) => ({ name: t.name, price: t.priceCents, qty: t.quantity })) });
  });
}

export interface PublishCheck { key: string; label: string; ok: boolean; fix?: string }

export async function publishChecks(eventId: string, organiserId: string): Promise<PublishCheck[]> {
  const e = await ownedEvent(sql, eventId, organiserId);
  const [o] = await sql<{ status: string }[]>`select status from organisers where id = ${organiserId}`;
  const [t] = await sql<{ n: number; paid: number }[]>`select count(*)::int as n, count(*) filter (where price_cents > 0)::int as paid from ticket_types where event_id = ${eventId} and active`;
  const [acct] = await sql<{ transfers_status: string }[]>`select transfers_status from payment_accounts where organiser_id = ${organiserId} and provider = 'stripe'`;
  const loc = e.location_type === "online" ? !!e.online_url : !!(e.location_name || e.address_line || e.city);
  return [
    { key: "org", label: "Organiser account approved", ok: o.status === "approved", fix: o.status === "pending" ? "We're reviewing your account." : "Contact support." },
    { key: "date", label: "Starts in the future", ok: e.starts_at.getTime() > Date.now(), fix: "?step=2" },
    { key: "location", label: e.location_type === "online" ? "Online link added" : "Location added", ok: loc, fix: "?step=3" },
    { key: "cover", label: "Cover image added", ok: !!e.cover_image_url, fix: "?step=4" },
    { key: "tickets", label: "At least one ticket type", ok: t.n > 0, fix: "?step=5" },
    { key: "payouts", label: t.paid > 0 ? "Payouts set up (needed for paid tickets)" : "Payouts (not needed for free events)", ok: t.paid === 0 || acct?.transfers_status === "active", fix: "/organiser/finance" },
  ];
}

export async function publishEvent(eventId: string, organiserId: string, userId: string, publishAt: Date | null) {
  const checks = await publishChecks(eventId, organiserId);
  const failing = checks.filter((c) => !c.ok);
  if (failing.length) throw new UserError(`Before publishing: ${failing.map((c) => c.label.toLowerCase()).join(", ")}.`, "not_ready", 409);
  if (publishAt && publishAt.getTime() < Date.now()) publishAt = null;
  await sql.begin(async (tx) => {
    const e = await ownedEvent(tx, eventId, organiserId, true);
    if (!["draft", "scheduled"].includes(e.status)) throw new UserError("This event is already live.", "already_published", 409);
    if (publishAt) await tx`update events set status = 'scheduled', publish_at = ${publishAt} where id = ${eventId}`;
    else await tx`update events set status = 'published', published_at = now(), publish_at = null where id = ${eventId}`;
    await audit(tx, { actorId: userId, action: publishAt ? "event.scheduled" : "event.published", entityType: "event", entityId: eventId, after: { publishAt } });
  });
}
