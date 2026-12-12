"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { storeImage } from "@/lib/storage";
import {
  basicsSchema, createDraft, dateSchema, locationSchema, ownedEvent, parseLineup, parseTags, publishEvent, saveTickets, settingsSchema, ticketSchema, zonedToUtc,
} from "@/lib/organiser/events";
import { refundWholeBooking } from "@/lib/payments/refunds";
import { sendSimple } from "@/lib/email/templates";
import { env } from "@/lib/env";

export type StepResult = { ok: boolean; message: string; fieldErrors?: Record<string, string> } | null;

const editors = ["owner", "admin", "staff"] as const;
const fields = (form: FormData) => Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
const invalid = (e: z.ZodError): StepResult => ({ ok: false, message: "Check the highlighted fields.", fieldErrors: Object.fromEntries(e.issues.map((i) => [String(i.path[0]), i.message])) });
function fail(e: unknown): StepResult {
  if (e instanceof UserError) return { ok: false, message: e.message };
  const pg = e as { code?: string; message?: string };
  if (pg.code === "23514") return { ok: false, message: "Some details aren't valid. Check dates, prices and links." };
  console.error(e);
  return { ok: false, message: "Something went wrong saving. Please try again." };
}
const next = (id: string, step: number) => redirect(`/organiser/events/${id}/edit?step=${step}`);

export async function saveBasics(_: StepResult, form: FormData): Promise<StepResult> {
  const { organiserId, viewer } = await requireOrganiser([...editors]);
  const p = basicsSchema.safeParse(fields(form));
  if (!p.success) return invalid(p.error);
  const id = String(form.get("eventId") ?? "");
  let eventId = id;
  try {
    // TIVIO.ie lists live entertainment only. An existing event may keep a retired category it already has.
    const [cat] = await sql<{ ok: boolean }[]>`
      select (c.active or exists (select 1 from events e where e.id::text = ${id} and e.category_id = c.id)) as ok
      from event_categories c where c.id = ${p.data.categoryId}`;
    if (!cat?.ok) return { ok: false, message: "Pick one of the live entertainment categories." } as StepResult;
    if (!id) eventId = await createDraft(organiserId, viewer.userId, p.data);
    else {
      await ownedEvent(sql, id, organiserId);
      await sql`update events set title = ${p.data.title}, category_id = ${p.data.categoryId}, summary = ${p.data.summary}, description = ${p.data.description},
        tags = ${parseTags(p.data.tags)}, lineup = ${sql.json(parseLineup(p.data.lineup) as never)} where id = ${id}`;
    }
  } catch (e) { return fail(e); }
  next(eventId, 2);
  return null;
}

export async function saveDate(_: StepResult, form: FormData): Promise<StepResult> {
  const { organiserId } = await requireOrganiser([...editors]);
  const id = String(form.get("eventId"));
  const p = dateSchema.safeParse(fields(form));
  if (!p.success) return invalid(p.error);
  try {
    const e = await ownedEvent(sql, id, organiserId);
    const start = zonedToUtc(p.data.startDate, p.data.startTime, p.data.timezone);
    const end = zonedToUtc(p.data.endDate, p.data.endTime, p.data.timezone);
    if (end <= start) return { ok: false, message: "The event must end after it starts.", fieldErrors: { endTime: "Ends before it starts." } };
    if (start.getTime() < Date.now() && e.status === "draft") return { ok: false, message: "Pick a start time in the future.", fieldErrors: { startDate: "This is in the past." } };
    if (end.getTime() - start.getTime() > 30 * 86_400_000) return { ok: false, message: "Events can last up to 30 days. For longer runs, create separate dates." };
    const moved = e.status === "published" && e.starts_at.getTime() !== start.getTime();
    await sql`update events set starts_at = ${start}, ends_at = ${end}, timezone = ${p.data.timezone} where id = ${id}`;
    if (moved) await notifyHolders(id, "Event time changed", `${e.title} has a new date or time. Check your ticket for the details.`);
  } catch (e) { return fail(e); }
  next(id, 3);
  return null;
}

export async function saveLocation(_: StepResult, form: FormData): Promise<StepResult> {
  const { organiserId } = await requireOrganiser([...editors]);
  const id = String(form.get("eventId"));
  const p = locationSchema.safeParse(fields(form));
  if (!p.success) return invalid(p.error);
  const d = p.data;
  if (d.locationType === "online" && !d.onlineUrl) return { ok: false, message: "Add the link guests use to join.", fieldErrors: { onlineUrl: "Required for online events." } };
  if (d.locationType !== "online" && !d.city) return { ok: false, message: "Add the town or city so people can find your event.", fieldErrors: { city: "Required." } };
  try {
    await ownedEvent(sql, id, organiserId);
    const [c] = await sql`select 1 from countries where code = ${d.country} and enabled`;
    if (!c) return { ok: false, message: "That country isn't supported yet." };
    await sql`update events set location_type = ${d.locationType}, location_name = ${d.locationName}, address_line = ${d.addressLine}, city = ${d.city}, postcode = ${d.postcode},
      country = ${d.country}, lat = ${d.lat === "" || d.lat == null ? null : d.lat}, lng = ${d.lng === "" || d.lng == null ? null : d.lng},
      online_url = ${d.onlineUrl || null}, private_location_note = ${d.privateNote}, meeting_point_note = ${d.meetingPoint} where id = ${id}`;
  } catch (e) { return fail(e); }
  next(id, 4);
  return null;
}

export async function saveMedia(_: StepResult, form: FormData): Promise<StepResult> {
  const { organiserId } = await requireOrganiser([...editors]);
  const id = String(form.get("eventId"));
  try {
    const e = await ownedEvent(sql, id, organiserId);
    const cover = form.get("cover");
    if (cover instanceof File && cover.size > 0) {
      const url = await storeImage(cover, `events/${id}`);
      await sql`update events set cover_image_url = ${url} where id = ${id}`;
    } else if (!e.cover_image_url) return { ok: false, message: "Add a cover image. Events with a photo sell far better.", fieldErrors: { cover: "Required." } };
    const gallery = form.getAll("gallery").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 8);
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from event_images where event_id = ${id}`;
    if (n + gallery.length > 12) return { ok: false, message: "Up to 12 gallery images per event." };
    for (const [i, f] of gallery.entries()) {
      const url = await storeImage(f, `events/${id}`);
      await sql`insert into event_images (event_id, url, alt, sort) values (${id}, ${url}, ${e.title}, ${n + i})`;
    }
    const remove = form.getAll("removeImage").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
    if (remove.length) await sql`delete from event_images where event_id = ${id} and id in ${sql(remove)}`;
  } catch (e) { return fail(e); }
  next(id, 5);
  return null;
}

export async function saveTicketsAction(_: StepResult, form: FormData): Promise<StepResult> {
  const { organiserId, viewer } = await requireOrganiser([...editors]);
  const id = String(form.get("eventId"));
  let parsed: unknown;
  try { parsed = JSON.parse(String(form.get("tickets") ?? "[]")); } catch { return { ok: false, message: "Couldn't read the ticket list." }; }
  const p = z.array(ticketSchema).safeParse(parsed);
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  try { await saveTickets(id, organiserId, viewer.userId, p.data); } catch (e) { return fail(e); }
  next(id, 6);
  return null;
}

export async function saveSettings(_: StepResult, form: FormData): Promise<StepResult> {
  const { organiserId } = await requireOrganiser([...editors]);
  const id = String(form.get("eventId"));
  const p = settingsSchema.safeParse({ ...fields(form), transfers: form.get("transfers") === "on", waitlist: form.get("waitlist") === "on" });
  if (!p.success) return invalid(p.error);
  const d = p.data;
  try {
    await ownedEvent(sql, id, organiserId);
    if (d.capacity) {
      const [{ sold }] = await sql<{ sold: number }[]>`select coalesce(sum((i.sold + i.held) * t.admits), 0)::int as sold from ticket_types t join ticket_inventory i on i.ticket_type_id = t.id where t.event_id = ${id}`;
      if (d.capacity < sold) return { ok: false, message: `Capacity can't be below the ${sold} people already booked.`, fieldErrors: { capacity: "Too low." } };
    }
    await sql`update events set capacity = ${d.capacity || null}, age_restriction = ${d.ageRestriction === "" || d.ageRestriction == null ? null : d.ageRestriction},
      refund_policy = ${d.refundPolicy}, transfers_enabled = ${d.transfers}, waitlist_enabled = ${d.waitlist}, accessibility_info = ${d.accessibility}, policies = ${d.policies} where id = ${id}`;
  } catch (e) { return fail(e); }
  next(id, 7);
  return null;
}

export async function publishAction(_: StepResult, form: FormData): Promise<StepResult> {
  const { organiserId, viewer } = await requireOrganiser(["owner", "admin"]);
  const id = String(form.get("eventId"));
  const when = String(form.get("when") ?? "now");
  let publishAt: Date | null = null;
  try {
    if (when === "schedule") {
      const e = await ownedEvent(sql, id, organiserId);
      publishAt = zonedToUtc(String(form.get("publishDate")), String(form.get("publishTime")), e.timezone);
    }
    await publishEvent(id, organiserId, viewer.userId, publishAt);
  } catch (e) { return fail(e); }
  revalidatePath("/");
  redirect(`/organiser/events/${id}?published=1`);
}

export async function unpublishAction(form: FormData) {
  const { organiserId, viewer } = await requireOrganiser(["owner", "admin"]);
  const id = String(form.get("eventId"));
  const e = await ownedEvent(sql, id, organiserId);
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from bookings where event_id = ${id} and status in ('confirmed', 'partially_refunded', 'awaiting_payment')`;
  if (n > 0 || !["published", "scheduled"].includes(e.status)) redirect(`/organiser/events/${id}?error=unpublish`);
  await sql`update events set status = 'draft', publish_at = null where id = ${id}`;
  await audit(sql, { actorId: viewer.userId, action: "event.unpublished", entityType: "event", entityId: id });
  revalidatePath("/");
  redirect(`/organiser/events/${id}`);
}

/** Cancels an event: stops sales, refunds every paid booking in full (fees included), tells ticket holders. */
export async function cancelEventAction(_: StepResult, form: FormData): Promise<StepResult> {
  const { organiserId, viewer } = await requireOrganiser(["owner", "admin"]);
  const id = String(form.get("eventId"));
  if (String(form.get("confirm") ?? "").trim().toUpperCase() !== "CANCEL") return { ok: false, message: "Type CANCEL to confirm." };
  const reason = String(form.get("reason") ?? "").trim().slice(0, 500);
  try {
    const e = await ownedEvent(sql, id, organiserId);
    if (["cancelled", "removed"].includes(e.status)) return { ok: false, message: "This event is already cancelled." };
    if (e.ends_at.getTime() < Date.now()) return { ok: false, message: "This event has already happened." };
    await sql`update events set status = 'cancelled' where id = ${id}`;
    await audit(sql, { actorId: viewer.userId, action: "event.cancelled", entityType: "event", entityId: id, after: { reason } });
    await notifyHolders(id, `${e.title} is cancelled`, `The organiser cancelled this event${reason ? `: ${reason}` : "."} Paid tickets are refunded in full to your original payment method.`);
    const bookings = await sql<{ id: string; total_cents: number }[]>`select id, total_cents from bookings where event_id = ${id} and status in ('confirmed', 'partially_refunded')`;
    let failed = 0;
    for (const b of bookings) {
      if (b.total_cents === 0) { await sql`update bookings set status = 'cancelled' where id = ${b.id}`; await sql`update tickets set status = 'cancelled' where booking_id = ${b.id} and status = 'valid'`; continue; }
      try { await refundWholeBooking(b.id, { reason: "event_cancelled", actorId: viewer.userId, includeFees: true, statusAfter: "cancelled" }); } catch (err) { failed++; console.error("cancel refund failed", b.id, err); }
    }
    revalidatePath("/");
    return { ok: true, message: failed ? `Event cancelled. ${failed} refund(s) need attention: see Sales.` : `Event cancelled and ${bookings.length} booking(s) refunded or cancelled.` };
  } catch (e) { return fail(e); }
}

async function notifyHolders(eventId: string, subject: string, body: string) {
  const rows = await sql<{ email: string }[]>`select distinct holder_email as email from tickets where event_id = ${eventId} and status = 'valid'`;
  for (const r of rows) await sendSimple(r.email, subject, subject, [body], { href: `${env.appUrl}/my-tickets`, label: "View my tickets" }, "event_update");
}

const quickSchema = z.object({
  title: z.string().trim().min(3, "Title needs at least 3 characters.").max(140),
  categoryId: z.coerce.number().int().positive("Pick a category."),
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a date and time."),
  venue: z.string().trim().max(200).default(""),
  venueName: z.string().trim().max(120).default(""),
  venueCity: z.string().trim().max(80).default(""),
  eventType: z.enum(["general_admission", "reserved"]).default("general_admission"),
});

/**
 * Step 1 of the quick "Create event" flow: title, category, date and time, venue and type.
 * Creates a draft (nothing is public) and continues to Tickets. Reserved events then go on to the seat map.
 */
export async function quickCreateEvent(_: StepResult, form: FormData): Promise<StepResult> {
  const { organiserId, viewer } = await requireOrganiser([...editors]);
  const p = quickSchema.safeParse(fields(form));
  if (!p.success) return invalid(p.error);
  const d = p.data;
  // A known venue comes as "name|city"; a new one from the two text fields.
  const [venueName, venueCity] = d.venue && d.venue !== "new" ? d.venue.split("|").map((s) => s.trim()) : [d.venueName, d.venueCity];
  if (!venueName) return { ok: false, message: "Choose a venue or add a new one.", fieldErrors: { venue: "Required.", venueName: "Required." } };
  if (!venueCity) return { ok: false, message: "Add the venue's town or city.", fieldErrors: { venueCity: "Required." } };
  let eventId: string;
  try {
    const [cat] = await sql<{ ok: boolean }[]>`select active as ok from event_categories where id = ${d.categoryId}`;
    if (!cat?.ok) return { ok: false, message: "Pick one of the live entertainment categories.", fieldErrors: { categoryId: "Pick a category." } };
    const [org] = await sql<{ tz: string }[]>`select c.default_timezone as tz from organisers o join countries c on c.code = o.country where o.id = ${organiserId}`;
    const [date, time] = d.startsAt.split("T");
    const start = zonedToUtc(date, time, org?.tz ?? "Europe/Dublin");
    if (start.getTime() < Date.now()) return { ok: false, message: "Pick a start time in the future.", fieldErrors: { startsAt: "This is in the past." } };
    eventId = await createDraft(organiserId, viewer.userId, { title: d.title, categoryId: d.categoryId, summary: "", description: "", tags: "", lineup: "" });
    // Three hours by default; the organiser can change the end time later.
    await sql`update events set starts_at = ${start}, ends_at = ${new Date(start.getTime() + 3 * 3_600_000)},
      location_type = 'venue', location_name = ${venueName.slice(0, 120)}, city = ${venueCity.slice(0, 80)} where id = ${eventId}`;
  } catch (e) { return fail(e); }
  redirect(`/organiser/events/${eventId}/edit?step=5${d.eventType === "reserved" ? "&reserved=1" : ""}`);
}
