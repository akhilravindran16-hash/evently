import "server-only";
import { sql } from "@/lib/db";

export interface EventCardData {
  id: string;
  slug: string;
  title: string;
  cover_image_url: string | null;
  starts_at: Date;
  ends_at: Date;
  timezone: string;
  location_type: string;
  location_name: string | null;
  city: string | null;
  category_name: string | null;
  category_slug: string | null;
  currency: string;
  min_price: number | null;
  remaining: number;
  total: number;
  lat: number | null;
  lng: number | null;
}

export interface EventFilters {
  q?: string;
  category?: string;
  city?: string;
  from?: Date;
  to?: Date;
  minPrice?: number;
  maxPrice?: number;
  free?: boolean;
  near?: { lat: number; lng: number; km: number };
  featured?: boolean;
  organiserId?: string;
  excludeId?: string;
  excludeIds?: string[];
  available?: boolean;
  ids?: string[];
  sort?: "soonest" | "popular" | "trending" | "newest" | "relevance" | "distance" | "featured";
  limit?: number;
  offset?: number;
}

const cardColumns = sql`
  e.id, e.slug, e.title, e.cover_image_url, e.starts_at, e.ends_at, e.timezone, e.location_type, e.location_name, e.city,
  c.name as category_name, c.slug as category_slug, e.currency, e.lat, e.lng,
  inv.min_price, coalesce(inv.remaining, 0)::int as remaining, coalesce(inv.total, 0)::int as total`;

const inventoryJoin = sql`
  left join event_categories c on c.id = e.category_id
  left join lateral (
    select min(t.price_cents) filter (where t.visibility = 'public' and t.active)::int as min_price,
           sum(i.total - i.sold - i.held) filter (where t.active) as remaining,
           sum(i.total) filter (where t.active) as total
    from ticket_types t join ticket_inventory i on i.ticket_type_id = t.id where t.event_id = e.id
  ) inv on true`;

export async function listEvents(f: EventFilters = {}): Promise<EventCardData[]> {
  return queryEvents(f, "list") as Promise<EventCardData[]>;
}

/** Number of events matching the filters, for pagination. */
export async function countEvents(f: EventFilters = {}): Promise<number> {
  const [r] = (await queryEvents(f, "count")) as unknown as { n: number }[];
  return r?.n ?? 0;
}

async function queryEvents(f: EventFilters, mode: "list" | "count") {
  // Only live entertainment is listed: events in retired categories stay reachable by link but leave discovery.
  const conds = [sql`e.status = 'published'`, sql`e.ends_at > now()`, sql`o.status = 'approved'`, sql`coalesce(c.active, true)`];
  // Artists and performers are searched through the lineup as well as the title, venue and city.
  if (f.q) conds.push(sql`(e.search @@ websearch_to_tsquery('simple', ${f.q}) or e.title ilike ${"%" + f.q + "%"} or e.city ilike ${f.q + "%"}
    or exists (select 1 from jsonb_array_elements(e.lineup) a where a->>'name' ilike ${"%" + f.q + "%"}))`);
  if (f.category) conds.push(sql`c.slug = ${f.category}`);
  if (f.city) conds.push(sql`lower(e.city) = lower(${f.city})`);
  if (f.from) conds.push(sql`e.ends_at >= ${f.from}`);
  if (f.to) conds.push(sql`e.starts_at < ${f.to}`);
  if (f.free) conds.push(sql`inv.min_price = 0`);
  if (f.minPrice != null) conds.push(sql`inv.min_price >= ${f.minPrice}`);
  if (f.maxPrice != null) conds.push(sql`inv.min_price <= ${f.maxPrice}`);
  if (f.featured) conds.push(sql`e.is_featured`);
  if (f.organiserId) conds.push(sql`e.organiser_id = ${f.organiserId}`);
  if (f.excludeId) conds.push(sql`e.id <> ${f.excludeId}`);
  if (f.excludeIds?.length) conds.push(sql`e.id not in ${sql(f.excludeIds)}`);
  if (f.available) conds.push(sql`coalesce(inv.remaining, 0) > 0`);
  if (f.ids) conds.push(f.ids.length ? sql`e.id in ${sql(f.ids)}` : sql`false`);
  const dist = f.near
    ? sql`(6371 * acos(least(1, cos(radians(${f.near.lat})) * cos(radians(e.lat)) * cos(radians(e.lng) - radians(${f.near.lng})) + sin(radians(${f.near.lat})) * sin(radians(e.lat)))))`
    : null;
  if (f.near && dist) {
    const dLat = f.near.km / 111;
    const dLng = f.near.km / (111 * Math.cos((f.near.lat * Math.PI) / 180));
    conds.push(sql`e.lat between ${f.near.lat - dLat} and ${f.near.lat + dLat} and e.lng between ${f.near.lng - dLng} and ${f.near.lng + dLng}`);
    conds.push(sql`${dist} <= ${f.near.km}`);
  }
  const where = conds.reduce((acc, c, i) => (i === 0 ? sql`where ${c}` : sql`${acc} and ${c}`), sql``);

  const order = (() => {
    switch (f.sort) {
      case "popular":
        return sql`order by (select coalesce(sum(i2.sold), 0) from ticket_types t2 join ticket_inventory i2 on i2.ticket_type_id = t2.id where t2.event_id = e.id) desc, e.starts_at`;
      case "trending":
        return sql`order by (select count(*) from analytics_events a where a.event_id = e.id and a.created_at > now() - interval '7 days') + e.view_count / 50 desc, e.starts_at`;
      case "newest":
        return sql`order by e.published_at desc nulls last`;
      case "featured":
        return sql`order by e.featured_rank nulls last, e.starts_at`;
      case "relevance":
        return f.q ? sql`order by ts_rank(e.search, websearch_to_tsquery('simple', ${f.q})) desc, e.starts_at` : sql`order by e.starts_at`;
      case "distance":
        return dist ? sql`order by ${dist}` : sql`order by e.starts_at`;
      default:
        return sql`order by e.starts_at`;
    }
  })();

  if (mode === "count") {
    return sql`select count(*)::int as n from events e join organisers o on o.id = e.organiser_id ${inventoryJoin} ${where}`;
  }
  return sql<EventCardData[]>`
    select ${cardColumns}
    from events e join organisers o on o.id = e.organiser_id
    ${inventoryJoin}
    ${where}
    ${order}
    limit ${f.limit ?? 24} offset ${f.offset ?? 0}`;
}

export interface EventDetail extends EventCardData {
  organiser_id: string;
  summary: string;
  description: string;
  status: string;
  age_restriction: number | null;
  accessibility_info: string | null;
  policies: string | null;
  refund_policy: string;
  address_line: string | null;
  postcode: string | null;
  country: string;
  meeting_point_note: string | null;
  capacity: number | null;
  seating_mode: string;
  waitlist_enabled: boolean;
  transfers_enabled: boolean;
  tags: string[];
  lineup: { name: string; role?: string; time?: string; image_url?: string }[];
  organiser_name: string;
  organiser_slug: string;
  organiser_logo: string | null;
  organiser_bio: string;
  organiser_status: string;
  publish_at: Date | null;
}

export async function getEventBySlug(slug: string, opts: { includeUnpublished?: boolean } = {}): Promise<EventDetail | null> {
  const [e] = await sql<EventDetail[]>`
    select ${cardColumns}, e.organiser_id, e.summary, e.description, e.status, e.age_restriction, e.accessibility_info, e.policies,
           e.refund_policy, e.address_line, e.postcode, e.country, e.meeting_point_note, e.capacity, e.seating_mode,
           e.waitlist_enabled, e.transfers_enabled, e.tags, e.lineup, e.publish_at,
           o.name as organiser_name, o.slug as organiser_slug, o.logo_url as organiser_logo, o.bio as organiser_bio, o.status as organiser_status
    from events e join organisers o on o.id = e.organiser_id
    ${inventoryJoin}
    where e.slug = ${slug}`;
  if (!e) return null;
  if (!opts.includeUnpublished && (!["published", "completed"].includes(e.status) || e.organiser_status !== "approved")) return null;
  return e;
}

export interface PublicTicketType {
  id: string;
  name: string;
  description: string;
  kind: string;
  price_cents: number;
  currency: string;
  admits: number;
  min_per_order: number;
  max_per_order: number;
  sales_start: Date | null;
  sales_end: Date | null;
  visibility: string;
  remaining: number;
  total: number;
  seat_section_id: string | null;
}

export async function getTicketTypes(eventId: string, opts: { includeHidden?: boolean; accessCode?: string | null } = {}) {
  return sql<PublicTicketType[]>`
    select t.id, t.name, t.description, t.kind, t.price_cents, t.currency, t.admits, t.min_per_order, t.max_per_order,
           t.sales_start, t.sales_end, t.visibility, greatest(i.total - i.sold - i.held, 0)::int as remaining, i.total, t.seat_section_id
    from ticket_types t join ticket_inventory i on i.ticket_type_id = t.id
    where t.event_id = ${eventId} and t.active
      and (t.visibility = 'public' or ${opts.includeHidden ?? false}
           or (t.visibility = 'code_only' and ${opts.accessCode ?? ""} <> '' and lower(t.access_code) = lower(${opts.accessCode ?? ""})))
    order by t.sort, t.price_cents`;
}

export async function getEventImages(eventId: string) {
  return sql<{ id: string; url: string; alt: string }[]>`select id, url, alt from event_images where event_id = ${eventId} order by sort`;
}

export async function getCategories() {
  return sql<{ id: number; slug: string; name: string; icon: string }[]>`select id, slug, name, icon from event_categories where active order by sort`;
}

export async function getCities() {
  return sql<{ city: string; n: number }[]>`
    select initcap(e.city) as city, count(*)::int as n from events e join organisers o on o.id = e.organiser_id
    left join event_categories c on c.id = e.category_id
    where e.status = 'published' and e.ends_at > now() and e.city is not null and o.status = 'approved' and coalesce(c.active, true)
    group by initcap(e.city) order by n desc limit 20`;
}

export async function savedEventIds(userId: string | null | undefined) {
  if (!userId) return new Set<string>();
  const rows = await sql<{ event_id: string }[]>`select event_id from saved_events where user_id = ${userId}`;
  return new Set(rows.map((r) => r.event_id));
}

export async function recommendedFor(userId: string | null | undefined, limit = 10) {
  if (!userId) return listEvents({ sort: "popular", limit });
  const cats = await sql<{ category_id: number }[]>`
    select e.category_id from saved_events s join events e on e.id = s.event_id where s.user_id = ${userId} and e.category_id is not null
    union all
    select e.category_id from bookings b join events e on e.id = b.event_id where b.user_id = ${userId} and b.status = 'confirmed' and e.category_id is not null`;
  if (cats.length === 0) return listEvents({ sort: "popular", limit });
  const counts = new Map<number, number>();
  cats.forEach((c) => counts.set(c.category_id, (counts.get(c.category_id) ?? 0) + 1));
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id);
  return sql<EventCardData[]>`
    select ${cardColumns} from events e join organisers o on o.id = e.organiser_id ${inventoryJoin}
    where e.status = 'published' and e.ends_at > now() and o.status = 'approved' and coalesce(c.active, true) and e.category_id in ${sql(top)}
      and not exists (select 1 from bookings b where b.event_id = e.id and b.user_id = ${userId} and b.status = 'confirmed')
    order by e.starts_at limit ${limit}`;
}

/** Date windows in the platform's default time zone. */
export function dateWindow(kind: "today" | "tomorrow" | "weekend" | "week" | "month", tz = "Europe/Dublin") {
  const now = new Date();
  const local = new Date(now.toLocaleString("en-US", { timeZone: tz }));
  const offset = local.getTime() - now.getTime();
  const startOfDay = (d: Date) => new Date(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - offset);
  const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
  const today = startOfDay(local);
  switch (kind) {
    case "today":
      return { from: now, to: addDays(today, 1) };
    case "tomorrow":
      return { from: addDays(today, 1), to: addDays(today, 2) };
    case "weekend": {
      const dow = local.getDay(); // 0 Sun .. 6 Sat
      const toFri = dow === 0 ? -2 : dow === 6 ? -1 : 5 - dow;
      const fri = addDays(today, toFri);
      const from = new Date(Math.max(now.getTime(), fri.getTime() + 17 * 3600000));
      return { from, to: addDays(fri, 3) };
    }
    case "week":
      return { from: now, to: addDays(today, 7) };
    case "month":
      return { from: now, to: addDays(today, 31) };
  }
}

export type SeatState = "available" | "held" | "sold" | "blocked";
export interface SeatMapSeat { id: string; row: string; number: number; x: number; y: number; tier: string | null; section: string; state: SeatState; accessible: boolean }
export interface SeatMapTable { id: string; label: string; seats: number; x: number; y: number; tier: string | null; section: string | null; state: SeatState }
export interface SeatMapSection { id: string; name: string; kind: string; tier: string | null; capacity: number | null; x: number | null; y: number | null; w: number | null; h: number | null }
export interface SeatMap { sections: SeatMapSection[]; seats: SeatMapSeat[]; tables: SeatMapTable[] }

// A hold whose checkout has lapsed counts as free: expire_reservations() will release it.
const STATE = (alias: string) => sql.unsafe(`
  case when ${alias}.status = 'held' and exists (select 1 from bookings b where b.id = ${alias}.held_by_booking
         and b.status in ('pending', 'awaiting_payment') and b.expires_at < now()) then 'available'
       else ${alias}.status::text end`);

/** The seat map for an event, with each seat's and table's live state. */
export async function getSeatMap(eventId: string): Promise<SeatMap> {
  const [sections, seats, tables] = await Promise.all([
    sql<SeatMapSection[]>`select id, name, kind, ticket_type_id as tier, capacity, x, y, w, h from seat_sections where event_id = ${eventId} order by sort, name`,
    sql<SeatMapSeat[]>`
      select s.id, s.row_label as row, s.seat_number as number, coalesce(s.x, 0) as x, coalesce(s.y, 0) as y, s.ticket_type_id as tier, s.section_id as section,
             ${STATE("s")} as state, s.accessible
      from seats s where s.event_id = ${eventId}
      order by s.y, s.x`,
    sql<SeatMapTable[]>`
      select t.id, t.label, t.seats, coalesce(t.x, 0) as x, coalesce(t.y, 0) as y, t.ticket_type_id as tier, t.section_id as section, ${STATE("t")} as state
      from tables t where t.event_id = ${eventId}
      order by t.y, t.x`,
  ]);
  return { sections, seats, tables };
}

/** Just the states, for live updates while someone is choosing. */
export async function getSeatStates(eventId: string) {
  const [seats, tables] = await Promise.all([
    sql<{ id: string; state: SeatState }[]>`select s.id, ${STATE("s")} as state from seats s where s.event_id = ${eventId}`,
    sql<{ id: string; state: SeatState }[]>`select t.id, ${STATE("t")} as state from tables t where t.event_id = ${eventId}`,
  ]);
  return { seats: Object.fromEntries(seats.map((r) => [r.id, r.state])), tables: Object.fromEntries(tables.map((r) => [r.id, r.state])) };
}

/** Ticket tiers chosen on the seat map (as seats or tables) rather than by quantity. */
export async function getMapTiers(eventId: string) {
  const rows = await sql<{ t: string }[]>`
    select distinct ticket_type_id::text as t from seats where event_id = ${eventId} and ticket_type_id is not null
    union select distinct ticket_type_id::text from tables where event_id = ${eventId} and ticket_type_id is not null`;
  return new Set(rows.map((r) => r.t));
}

export async function getTablesByIds(eventId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return sql<{ id: string; label: string; seats: number; tier: string | null; section: string | null }[]>`
    select t.id, t.label, t.seats, t.ticket_type_id as tier, ss.name as section
    from tables t left join seat_sections ss on ss.id = t.section_id
    where t.event_id = ${eventId} and t.id in ${sql(ids)}`;
}

export async function getSeatsByIds(eventId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return sql<{ id: string; row: string; number: number; tier: string | null; section: string }[]>`
    select s.id, s.row_label as row, s.seat_number as number, s.ticket_type_id as tier, ss.name as section
    from seats s join seat_sections ss on ss.id = s.section_id
    where s.event_id = ${eventId} and s.id in ${sql(ids)}
    order by ss.sort, s.row_label, s.seat_number`;
}

/** Performers on upcoming live events, most-booked first, for "Popular artists". */
export async function popularArtists(limit = 10) {
  return sql<{ name: string; image_url: string | null; events: number }[]>`
    select a->>'name' as name, max(a->>'image_url') as image_url, count(distinct e.id)::int as events
    from events e join organisers o on o.id = e.organiser_id left join event_categories c on c.id = e.category_id
    cross join lateral jsonb_array_elements(e.lineup) a
    where e.status = 'published' and e.ends_at > now() and o.status = 'approved' and coalesce(c.active, true) and coalesce(a->>'name', '') <> ''
    group by a->>'name'
    order by count(distinct e.id) desc, max(e.view_count) desc, a->>'name' limit ${limit}`;
}
