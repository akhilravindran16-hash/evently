/**
 * Demo content.
 *   npx tsx scripts/seed-demo.ts                 local dev / staging: users, organisers, events, sample bookings
 *   npx tsx scripts/seed-demo.ts --content-only  showcase events only (no fake sales, payments or customers)
 *
 * In production only --content-only runs, and only when DEMO_CONTENT=true is set.
 * It runs during the Vercel build (see vercel.json), adds missing demo events and never
 * touches anything else, so it is safe to leave on until real organisers go live.
 */
import "dotenv/config";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { calculateFees, perTicketNetPrices, type FeeRule } from "../src/lib/fees/engine";

const contentOnly = process.argv.includes("--content-only");
const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
if (contentOnly && process.env.DEMO_CONTENT !== "true") {
  console.log("[demo] DEMO_CONTENT is not true, skipping demo content");
  process.exit(0);
}
if (contentOnly && process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
  console.log(`[demo] skipped for ${process.env.VERCEL_ENV} build`);
  process.exit(0);
}
if (isProd && !contentOnly) {
  console.error("Refusing to seed sample bookings in production. Use --content-only with DEMO_CONTENT=true.");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.log("[demo] DATABASE_URL not set, skipping");
  process.exit(0);
}
const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: !/:6543\//.test(process.env.DATABASE_URL!), onnotice: () => {} });
const supa = process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null;

const code = (n: number) => Array.from(randomBytes(n), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");

async function user(email: string, fullName: string) {
  const [existing] = await sql<{ id: string }[]>`select id from auth.users where email = ${email}`;
  if (existing) return existing.id;
  if (supa) {
    // Showcase organiser accounts get no password: nobody can sign in as them.
    const password = contentOnly ? undefined : process.env.DEMO_PASSWORD ?? "tivio-demo-2026";
    const { data, error } = await supa.auth.admin.createUser({ email, email_confirm: true, password, user_metadata: { full_name: fullName } });
    if (error) throw error;
    return data.user.id;
  }
  const [u] = await sql<{ id: string }[]>`insert into auth.users (email, raw_user_meta_data) values (${email}, ${sql.json({ full_name: fullName })}) returning id`;
  return u.id;
}

const day = 86400000;
const at = (days: number, hour: number, minute = 0) => {
  const d = new Date(Date.now() + days * day);
  d.setUTCHours(hour, minute, 0, 0);
  return d;
};

type T = { name: string; price: number; qty: number; kind?: string; desc?: string; admits?: number; sold?: number; visibility?: string; code?: string; max?: number };
type Seating = { kind: "theatre" | "hall" };
type E = {
  slug: string; title: string; summary: string; cat: string; org: number; days: number; hour: number; hours: number;
  loc: { type: string; name?: string; address?: string; city: string; country?: string; lat?: number; lng?: number; note?: string; online?: string };
  tickets: T[]; featured?: number; tags?: string[]; lineup?: { name: string; role: string; time?: string; image_url?: string }[]; age?: number; capacity?: number; tz?: string; currency?: string;
  img: string; gallery?: string[]; seating?: Seating; description?: string;
};

// Free photos from Unsplash (Unsplash License). Credits: docs/photo-credits.md
const u = (id: string, w = 1600) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`;
export const PHOTOS = {
  djPurple: "1470225620780-dba8ba36b745", djClub: "1766650585098-9b1e0f7c6819", crowdRed: "1555086156-e6c7353d283f", heartHands: "1429962714451-bb934ecdc4ec",
  crowdHands: "1516450360452-9312f5e86fc7", festivalLights: "1514525253161-7a46d19cd819", crowdStage: "1540039155733-5bb30b53aa14", stageGold: "1470229722913-7c0e2dbbafd3",
  techno: "1504680177321-2e6a879aac86", greenLights: "1768053921689-1bc09db904c9", yellowStage: "1459749411175-04bf5292ceea", warmStage: "1524368535928-5b5e00ddc76b",
  foodMarket: "1763621470208-efe14b618119", skewers: "1764147385316-a93f2635e7b3", toast: "1541532713592-79a0317b6b77", dancing: "1645730826845-cd2ddec9984f",
  sax: "1415201364774-f6f0bb35f28f", trumpet: "1511192336575-5a79af67a629", curtain: "1514306191717-452ec28c7814", curtainGold: "1565798846807-2af22c843402",
  auditorium: "1573901715464-3abada6ceed0", redSeats: "1759103570737-8485420df3a5", laugh: "1527224857830-43a7acc85260", mic: "1683304554869-8a871c913096",
  gallery: "1569783721854-33a99b4c0bae", pottery: "1595351298020-038700609878", neonPortrait: "1553880607-dbed5f97aba4", blueStage: "1563841930606-67e2bce48b78",
};
const P = PHOTOS;

const events: E[] = [
  { slug: "rooftop-sessions", title: "Rooftop Sessions", summary: "Sunset beats, skyline views and a specially curated lineup of local and international DJs.", cat: "music", org: 0, days: 2, hour: 17, hours: 5, featured: 1, age: 18, tags: ["Nightlife"],
    img: P.djPurple, gallery: [P.crowdHands, P.festivalLights, P.heartHands],
    lineup: [{ name: "Róisín Vale", role: "Headliner", time: "21:30", image_url: u(P.festivalLights, 400) }, { name: "Kofi & Mara", role: "B2B set", time: "20:00", image_url: u(P.djClub, 400) }, { name: "Late Tram", role: "Warm-up", time: "18:00", image_url: u(P.crowdRed, 400) }],
    loc: { type: "venue", name: "The Dean Rooftop", address: "33 Harcourt St", city: "Dublin", lat: 53.3348, lng: -6.2635 },
    tickets: [{ name: "Early Bird", price: 1500, qty: 60, kind: "early_bird", desc: "Limited release", sold: 60 }, { name: "General Admission", price: 2000, qty: 180, desc: "Entry to the event", sold: 121 }, { name: "VIP", price: 3500, qty: 40, kind: "vip", desc: "Fast track entry, private bar & rooftop area", sold: 18 }] },
  { slug: "street-food-festival", title: "Street Food Festival", summary: "Forty traders, live music and a craft beer garden over two days.", cat: "festivals", org: 2, days: 3, hour: 11, hours: 9, featured: 2,
    img: P.foodMarket, gallery: [P.skewers, P.toast],
    loc: { type: "address", name: "Smithfield Square", city: "Dublin", lat: 53.3487, lng: -6.2779 }, tickets: [{ name: "Free entry", price: 0, qty: 3000, kind: "free", desc: "Walk-up entry, register to skip the queue", sold: 1240 }, { name: "Tasting pass", price: 2500, qty: 400, desc: "Five tasting tokens and a festival tote", sold: 166 }] },
  { slug: "swing-and-strings", title: "Swing & Strings: A Night of Jazz", summary: "A sixteen-piece big band plays Ellington, Basie and new Irish jazz. Reserved seating: pick your seats on the seat map.", cat: "music", org: 1, days: 6, hour: 19, hours: 3, featured: 3,
    img: P.sax, gallery: [P.trumpet, P.auditorium, P.curtainGold], seating: { kind: "theatre" },
    lineup: [{ name: "Liffey Big Band", role: "16-piece orchestra", time: "19:30", image_url: u(P.sax, 400) }, { name: "Nadia Brennan", role: "Vocals", time: "20:45", image_url: u(P.trumpet, 400) }],
    loc: { type: "venue", name: "Liffey Playhouse", address: "12 Essex Quay", city: "Dublin", lat: 53.3449, lng: -6.2688 },
    tickets: [{ name: "Premium Stalls", price: 4500, qty: 0, desc: "Rows A–C, centre block", max: 8 }, { name: "Stalls", price: 3200, qty: 0, desc: "Rows A–J", max: 8 }, { name: "Balcony", price: 2200, qty: 0, desc: "Rows K–M, raised view", max: 8 }] },
  { slug: "community-choir-christmas", title: "Community Choir: Christmas Carols", summary: "Sixty voices, mulled apple juice and a sing-along finale. Free, with reserved seats so nobody has to queue in the cold.", cat: "community", org: 2, days: 9, hour: 18, hours: 2,
    img: P.curtain, gallery: [P.redSeats], seating: { kind: "hall" },
    loc: { type: "venue", name: "Liffey Playhouse", address: "12 Essex Quay", city: "Dublin", lat: 53.3449, lng: -6.2688 },
    tickets: [{ name: "Free seat", price: 0, qty: 0, kind: "free", desc: "Reserved seat, one per person", max: 6 }] },
  { slug: "house-nights", title: "House Nights", summary: "Deep, soulful house in an intimate basement room until late.", cat: "nightlife", org: 0, days: 2, hour: 22, hours: 5, featured: 4, age: 18, tags: ["Music"],
    img: P.crowdRed, gallery: [P.techno, P.dancing],
    lineup: [{ name: "Deep Harbour", role: "Resident", time: "22:00" }, { name: "Saoirse K", role: "Guest", time: "00:30" }],
    loc: { type: "venue", name: "Index", address: "Dame Lane", city: "Dublin", lat: 53.3441, lng: -6.2643 }, tickets: [{ name: "General Admission", price: 1800, qty: 250, desc: "Entry before 1am", sold: 140 }] },
  { slug: "comedy-cellar", title: "Comedy Cellar", summary: "Four rising stand-ups and a headliner in a candlelit cellar.", cat: "comedy", org: 0, days: 4, hour: 20, hours: 2, age: 16,
    img: P.laugh, gallery: [P.mic],
    loc: { type: "venue", name: "The Workman's Cellar", address: "10 Wellington Quay", city: "Dublin", lat: 53.3455, lng: -6.2652 }, tickets: [{ name: "Standard", price: 1600, qty: 90, kind: "standard", sold: 44 }] },
  { slug: "gallery-late", title: "Gallery Late", summary: "After-hours exhibition, live drawing and a DJ in the atrium.", cat: "arts-culture", org: 1, days: 5, hour: 18, hours: 4,
    img: P.gallery, loc: { type: "venue", name: "Temple Bar Gallery", city: "Dublin", lat: 53.3454, lng: -6.2635 }, tickets: [{ name: "Entry", price: 800, qty: 200, sold: 20 }] },
  { slug: "creative-workshop-ceramics", title: "Creative Workshop: Ceramics", summary: "Learn to throw on the wheel. All materials and firing included.", cat: "workshops", org: 1, days: 10, hour: 13, hours: 3,
    img: P.pottery, loc: { type: "address", name: "Clay Studio", address: "Unit 4, Portobello Yard", city: "Dublin", lat: 53.3315, lng: -6.2691 }, capacity: 10, tickets: [{ name: "Workshop place", price: 6500, qty: 10, sold: 7 }] },
  { slug: "jazz-in-the-courtyard", title: "Jazz in the Courtyard", summary: "A trio under festoon lights in a hidden Georgian courtyard.", cat: "music", org: 0, days: 7, hour: 19, hours: 3,
    img: P.trumpet, loc: { type: "private", name: "A private courtyard, Dublin 2", city: "Dublin", lat: 53.3382, lng: -6.2591, note: "Exact address is sent with your tickets." }, capacity: 60, tickets: [{ name: "General Admission", price: 2200, qty: 60, sold: 31 }] },
  { slug: "pasta-and-wine-supper", title: "Pasta & Wine Supper", summary: "Five courses of handmade pasta with natural wine pairings at a long shared table.", cat: "food-drink", org: 2, days: 8, hour: 18, hours: 3,
    img: P.toast, loc: { type: "venue", name: "Luca's", address: "Camden St", city: "Dublin", lat: 53.3346, lng: -6.2649 }, capacity: 24, tickets: [{ name: "Seat at the table", price: 4900, qty: 24, sold: 19 }] },
  { slug: "founders-breakfast", title: "Founders' Breakfast", summary: "Coffee, pastries and honest conversation for early-stage founders.", cat: "networking", org: 1, days: 5, hour: 7, hours: 2,
    img: P.toast, loc: { type: "meeting_point", name: "Meet at the Grand Canal Square fountain", city: "Dublin", lat: 53.3394, lng: -6.2378, note: "Look for the lime green umbrella." }, tickets: [{ name: "RSVP", price: 0, qty: 40, kind: "free", sold: 22 }] },
  { slug: "belfast-techno-warehouse", title: "Warehouse Techno", summary: "Twelve hours, two rooms, one warehouse by the docks.", cat: "nightlife", org: 3, days: 9, hour: 21, hours: 8, age: 18, tz: "Europe/London", currency: "GBP",
    img: P.techno, gallery: [P.greenLights], loc: { type: "venue", name: "Sarajevo Warehouse", city: "Belfast", country: "GB", lat: 54.6056, lng: -5.9188 }, tickets: [{ name: "Tier 1", price: 2000, qty: 300, kind: "early_bird", sold: 300 }, { name: "Tier 2", price: 2500, qty: 400, sold: 210 }] },
  { slug: "manchester-indie-night", title: "Indie All-Dayer", summary: "Eight bands across two stages in the Northern Quarter.", cat: "music", org: 3, days: 18, hour: 15, hours: 9, tz: "Europe/London", currency: "GBP",
    img: P.warmStage, loc: { type: "venue", name: "Band on the Wall", city: "Manchester", country: "GB", lat: 53.4855, lng: -2.2346 }, tickets: [{ name: "Day ticket", price: 2800, qty: 500, sold: 120 }] },
  { slug: "cork-summer-festival", title: "Leeside Lights Festival", summary: "Three stages, food trucks and a light show over the river.", cat: "festivals", org: 3, days: 12, hour: 14, hours: 9,
    img: P.festivalLights, gallery: [P.stageGold, P.blueStage], loc: { type: "address", name: "Marina Park", city: "Cork", lat: 51.8986, lng: -8.4361 }, tickets: [{ name: "Day pass", price: 3900, qty: 2000, sold: 640 }] },
  { slug: "galway-gig-night", title: "Galway Gig Night", summary: "Four local bands, one loud room on Shop Street.", cat: "music", org: 2, days: 15, hour: 20, hours: 4,
    img: P.crowdStage, loc: { type: "venue", name: "The Loft", city: "Galway", lat: 53.2729, lng: -9.0532 }, tickets: [{ name: "General Admission", price: 1400, qty: 220, sold: 60 }] },
  { slug: "london-design-talks", title: "Design Talks: Type & Tone", summary: "Three type designers on building voice through letterforms.", cat: "networking", org: 3, days: 13, hour: 18, hours: 3, tz: "Europe/London", currency: "GBP",
    img: P.neonPortrait, loc: { type: "venue", name: "Clerkenwell Studio", city: "London", country: "GB", lat: 51.5246, lng: -0.1055 }, tickets: [{ name: "Standard", price: 1200, qty: 120, kind: "standard", sold: 64 }, { name: "Members", price: 0, qty: 30, kind: "free", visibility: "code_only", code: "MEMBERS", sold: 4 }] },
];

/** Seat layouts. Stalls rows curve gently towards the stage, with two aisles; the balcony sits behind. */
type SeatSpec = { section: number; row: string; number: number; x: number; y: number; tier: number; blocked?: boolean };
function layout(kind: Seating["kind"]): { sections: string[]; seats: SeatSpec[] } {
  const seats: SeatSpec[] = [];
  const pitch = 28, rowGap = 34, aisle = 26;
  const addRow = (section: number, row: string, y: number, blocks: number[], tierOf: (block: number, i: number) => number, blocked?: (n: number) => boolean) => {
    const width = blocks.reduce((a, b) => a + b, 0) * pitch + (blocks.length - 1) * aisle;
    let x = -width / 2 + pitch / 2;
    let n = 1;
    blocks.forEach((count, bi) => {
      for (let i = 0; i < count; i++) {
        seats.push({ section, row, number: n, x: Math.round(x), y: Math.round(y + 0.00032 * x * x), tier: tierOf(bi, i), blocked: blocked?.(n) });
        x += pitch; n++;
      }
      x += aisle;
    });
  };
  if (kind === "theatre") {
    const stalls = "ABCDEFGHJ".split(""); // no row I, as in most Irish and UK theatres
    stalls.forEach((row, r) => {
      const side = 4 + Math.floor(r / 3), centre = 9 + (r % 2);
      addRow(0, row, 120 + r * rowGap, [side, centre, side], (b) => (r < 3 && b === 1 ? 0 : 1),
        row === "J" ? (n) => n >= side + 4 && n <= side + 6 : undefined); // sound desk
    });
    ["K", "L", "M"].forEach((row, r) => addRow(1, row, 120 + stalls.length * rowGap + 80 + r * rowGap, [7, 12, 7], () => 2));
    return { sections: ["Stalls", "Balcony"], seats };
  }
  "ABCDEF".split("").forEach((row, r) => addRow(0, row, 120 + r * rowGap, [5 + (r > 2 ? 1 : 0), 5 + (r > 2 ? 1 : 0)], () => 0));
  return { sections: ["Hall"], seats };
}

async function main() {
  // Showcase organiser owners. In content-only mode they use reserved example.com addresses and have no password.
  const mail = (name: string) => (contentOnly ? `demo-${name}@example.com` : `${name}@tivio.test`);
  const alex = await user(mail("alex"), "Alex Byrne");
  const maya = await user(mail("maya"), "Maya Okafor");
  const cian = await user(mail("cian"), "Cian Walsh");
  const priya = await user(mail("priya"), "Priya Shah");
  const admin = contentOnly ? null : await user("admin@tivio.test", "Platform Admin");
  const customer = contentOnly ? null : await user("sam@tivio.test", "Sam Murphy");
  // Sam holds tickets for a handful of events, like a real customer.
  const samBought = new Set<string>();
  const samEvents = new Set(["rooftop-sessions", "comedy-cellar", "jazz-in-the-courtyard", "belfast-techno-warehouse"]);
  for (const [id, name] of [[admin, "Platform Admin"], [alex, "Alex Byrne"], [maya, "Maya Okafor"], [cian, "Cian Walsh"], [priya, "Priya Shah"], [customer, "Sam Murphy"]] as const) {
    if (id) await sql`update profiles set full_name = ${name}, country = 'IE' where id = ${id}`;
  }
  if (admin) await sql`insert into admin_roles (user_id, role) values (${admin}, 'super_admin') on conflict do nothing`;

  const [free] = await sql<{ id: string }[]>`select id from subscription_plans where code = 'free'`;
  const [pro] = await sql<{ id: string }[]>`select id from subscription_plans where code = 'pro'`;
  const orgDefs = [
    { slug: "skyline-sound", name: "Skyline Sound", kind: "business", owner: alex, country: "IE", bio: "Rooftop parties and late-night sessions across Dublin.", plan: free.id },
    { slug: "maker-collective", name: "Maker Collective", kind: "business", owner: maya, country: "IE", bio: "Workshops, markets and creative evenings.", plan: free.id },
    { slug: "cian-hosts", name: "Cian Hosts", kind: "individual", owner: cian, country: "IE", bio: "Supper clubs, swims and good company.", plan: free.id },
    { slug: "northern-lights-events", name: "Northern Lights Events", kind: "business", owner: priya, country: "GB", bio: "Club nights and talks in Belfast, London and Manchester.", plan: pro.id },
  ];
  const orgIds: string[] = [];
  for (const o of orgDefs) {
    const [row] = await sql<{ id: string }[]>`
      insert into organisers (slug, name, kind, contact_email, country, status, bio, plan_id, verified_at, created_by)
      values (${o.slug}, ${o.name}, ${o.kind}, ${contentOnly ? `${o.slug}@example.com` : `${o.slug}@tivio.test`}, ${o.country}, 'approved', ${o.bio}, ${o.plan}, now(), ${o.owner})
      on conflict (slug) do update set name = excluded.name returning id`;
    orgIds.push(row.id);
    await sql`insert into organiser_members (organiser_id, user_id, role) values (${row.id}, ${o.owner}, 'owner') on conflict do nothing`;
    // Demo connected account placeholder: marked pending, so paid checkout stays disabled until real Stripe onboarding.
  }
  if (customer) {
    await sql`insert into organisers (slug, name, kind, contact_email, country, status, bio, created_by)
              values ('pending-promoter', 'Pending Promoter', 'individual', 'pending@tivio.test', 'IE', 'pending', 'Awaiting review.', ${customer})
              on conflict (slug) do nothing`;
  }

  const cats = new Map((await sql<{ id: number; slug: string }[]>`select id, slug from event_categories`).map((c) => [c.slug, c.id]));
  const [ruleRow] = await sql`select v.* , c.name from fee_configurations c join fee_versions v on v.fee_configuration_id = c.id where c.scope = 'global' and c.active order by v.version desc limit 1`;
  const rule: FeeRule = {
    feeVersionId: ruleRow.id, configurationName: ruleRow.name, scope: "global", percentBps: ruleRow.percent_bps, fixedCents: ruleRow.fixed_cents,
    minCents: ruleRow.min_cents, maxCents: ruleRow.max_cents, bearer: ruleRow.fee_bearer, exempt: ruleRow.exempt, applyToFreeTickets: ruleRow.apply_to_free_tickets,
    taxRateBps: ruleRow.tax_rate_bps, processingPercentBps: ruleRow.processing_percent_bps, processingFixedCents: ruleRow.processing_fixed_cents,
  };

  for (const e of events) {
    const [exists] = await sql`select 1 from events where slug = ${e.slug}`;
    if (exists) continue;
    // One transaction per event, so a failed run never leaves half an event behind.
    await sql.begin(async (sql) => {
    const start = at(e.days, e.hour);
    const end = new Date(start.getTime() + e.hours * 3600000);
    const img = u(e.img);
    const seatPlan = e.seating ? layout(e.seating.kind) : null;
    const [ev] = await sql<{ id: string }[]>`
      insert into events (organiser_id, slug, title, summary, description, category_id, cover_image_url, status, published_at, starts_at, ends_at, timezone,
        location_type, location_name, address_line, city, country, lat, lng, online_url, private_location_note, meeting_point_note, tags, lineup,
        age_restriction, accessibility_info, policies, refund_policy, capacity, currency, is_featured, featured_rank, seating_mode)
      values (${orgIds[e.org]}, ${e.slug}, ${e.title}, ${e.summary},
        ${e.description ?? e.summary + "\n\nExpect a warm welcome, great sound and a crowd that's there for the right reasons. Doors open 30 minutes before start. Tickets are mobile-only: show the QR code on your phone at the door."},
        ${cats.get(e.cat) ?? null}, ${img}, 'published', now() - interval '3 days', ${start}, ${end}, ${e.tz ?? "Europe/Dublin"},
        ${e.loc.type}, ${e.loc.name ?? null}, ${e.loc.address ?? null}, ${e.loc.city}, ${e.loc.country ?? "IE"}, ${e.loc.lat ?? null}, ${e.loc.lng ?? null},
        ${e.loc.online ?? null}, ${e.loc.type === "private" ? e.loc.note ?? null : null}, ${e.loc.type === "meeting_point" ? e.loc.note ?? null : null}, ${e.tags ?? []}, ${sql.json((e.lineup ?? []) as never)},
        ${e.age ?? null}, ${"Step-free access to the main area. Accessible toilet available. Contact the organiser for specific needs."},
        ${"Tickets are non-transferable except through TIVIO.ie. Re-entry is not permitted."}, 'until_7_days', ${e.capacity ?? null},
        ${e.currency ?? "EUR"}, ${e.featured != null}, ${e.featured ?? null}, ${seatPlan ? "reserved" : "general_admission"})
      returning id`;
    const sectionIds: string[] = [];
    for (const [i, name] of (seatPlan?.sections ?? []).entries()) {
      const [sec] = await sql<{ id: string }[]>`insert into seat_sections (event_id, name, kind, sort) values (${ev.id}, ${name}, 'seated', ${i}) returning id`;
      sectionIds.push(sec.id);
    }
    const tierIds: string[] = [];
    for (const [i, t] of e.tickets.entries()) {
      const [tt] = await sql<{ id: string }[]>`
        insert into ticket_types (event_id, name, description, kind, price_cents, currency, admits, max_per_order, visibility, access_code, sort)
        values (${ev.id}, ${t.name}, ${t.desc ?? ""}, ${t.kind ?? (t.price === 0 ? "free" : "general_admission")}, ${t.price}, ${e.currency ?? "EUR"},
                ${t.admits ?? 1}, ${t.max ?? (t.admits ? 4 : 10)}, ${t.visibility ?? "public"}, ${t.code ?? null}, ${i}) returning id`;
      tierIds.push(tt.id);
      // Seated events: one ticket per sellable seat in the tier.
      const total = seatPlan ? seatPlan.seats.filter((x) => x.tier === i && !x.blocked).length : t.qty;
      await sql`insert into ticket_inventory (ticket_type_id, total, sold) values (${tt.id}, ${total}, 0)`;
      // Sample confirmed bookings (2 tickets each) up to the sold count, spread over the past 30 days.
      // Never in content-only mode (no fake sales or payments), and never on seated events.
      let remaining = contentOnly || seatPlan ? 0 : t.sold ?? 0;
      let n = 0;
      while (remaining > 0) {
        const q = Math.min(remaining, t.admits ? 1 : 2);
        remaining -= q;
        n++;
        const fees = calculateFees({ currency: e.currency ?? "EUR", lines: [{ ticketTypeId: tt.id, name: t.name, unitPriceCents: t.price, quantity: q }], rule });
        const buyer = n === 3 && !samBought.has(e.slug) && samEvents.has(e.slug) ? (samBought.add(e.slug), customer) : null;
        const email = buyer ? "sam@tivio.test" : `guest${n}.${e.slug}@example.com`;
        const created = new Date(Date.now() - Math.pow(Math.random(), 1.5) * 60 * day); // more sales recently, like a growing organiser
        const [b] = await sql<{ id: string }[]>`
          insert into bookings (reference, event_id, organiser_id, user_id, email, full_name, status, currency, subtotal_cents, discount_cents, platform_fee_cents,
            platform_fee_tax_cents, customer_fee_cents, total_cents, organiser_net_cents, platform_net_cents, processing_fee_estimate_cents, processing_fee_actual_cents,
            fee_version_id, fee_snapshot, idempotency_key, confirmed_at, created_at)
          values (${"TIV-" + String(Math.floor(Math.random() * 10000)).padStart(4, "0") + "-" + String(Math.floor(Math.random() * 10000)).padStart(4, "0")}, ${ev.id}, ${orgIds[e.org]}, ${buyer}, ${email}, ${buyer ? "Sam Murphy" : "Guest " + n}, 'pending', ${e.currency ?? "EUR"},
            ${fees.subtotalCents}, 0, ${fees.commissionCents}, ${fees.commissionTaxCents}, ${fees.customerFeeCents}, ${fees.totalCents}, ${fees.organiserNetCents},
            ${fees.platformNetCents}, ${fees.processingEstimateCents}, ${fees.processingEstimateCents}, ${rule.feeVersionId}, ${sql.json(fees as never)}, ${"demo-" + code(12)}, ${created}, ${created})
          returning id`;
        const [item] = await sql<{ id: string }[]>`insert into booking_items (booking_id, ticket_type_id, quantity, unit_price_cents, line_subtotal_cents, line_fee_cents)
          values (${b.id}, ${tt.id}, ${q}, ${t.price}, ${fees.ticketNetCents}, ${fees.commissionCents}) returning id`;
        const prices = perTicketNetPrices(fees).get(tt.id)!;
        for (let k = 0; k < q; k++) {
          await sql`insert into tickets (booking_id, booking_item_id, event_id, ticket_type_id, owner_user_id, holder_name, holder_email, net_price_cents, code, qr_secret, created_at)
            values (${b.id}, ${item.id}, ${ev.id}, ${tt.id}, ${buyer}, ${buyer ? "Sam Murphy" : "Guest " + n}, ${email}, ${prices[k]}, ${code(10)}, ${randomBytes(24).toString("base64url")}, ${created})`;
        }
        await sql`update bookings set status = 'confirmed' where id = ${b.id}`;
        await sql`update ticket_inventory set sold = sold + ${q} where ticket_type_id = ${tt.id}`;
        await sql`insert into platform_commissions (booking_id, fee_version_id, organiser_id, event_id, country, currency, commission_cents, tax_cents, processing_cents, bearer, created_at)
          values (${b.id}, ${rule.feeVersionId}, ${orgIds[e.org]}, ${ev.id}, ${e.loc.country ?? "IE"}, ${e.currency ?? "EUR"}, ${fees.commissionCents}, ${fees.commissionTaxCents}, ${fees.processingEstimateCents}, ${rule.bearer}, ${created})`;
        if (fees.totalCents > 0) {
          await sql`insert into payments (booking_id, provider, provider_payment_id, amount_cents, currency, status, application_fee_cents, processing_fee_cents, net_cents, created_at)
            values (${b.id}, 'stripe', ${"pi_demo_" + code(16)}, ${fees.totalCents}, ${e.currency ?? "EUR"}, 'succeeded', ${fees.applicationFeeCents}, ${fees.processingEstimateCents}, ${fees.totalCents - fees.processingEstimateCents}, ${created})`;
        }
      }
    }
    if (seatPlan) {
      const rows = seatPlan.seats.map((st) => ({
        event_id: ev.id, section_id: sectionIds[st.section], ticket_type_id: tierIds[st.tier], row_label: st.row,
        seat_number: st.number, x: st.x, y: st.y, status: st.blocked ? "blocked" : "available",
      }));
      await sql`insert into seats ${sql(rows)}`;
      await sql`update events set capacity = ${seatPlan.seats.filter((x) => !x.blocked).length} where id = ${ev.id}`;
    }
    const pics = [e.img, ...(e.gallery ?? [])];
    for (const [i, id] of pics.entries()) {
      await sql`insert into event_images (event_id, url, alt, sort) values (${ev.id}, ${u(id)}, ${i === 0 ? e.title : `${e.title}, photo ${i + 1}`}, ${i})`;
    }
    // Some view analytics for trending (local demo only).
    if (!contentOnly) {
      await sql`insert into analytics_events (kind, event_id, channel, created_at)
                select 'view', ${ev.id}, (array['direct','instagram','search','referral'])[1 + floor(random()*4)::int], now() - random() * interval '7 days'
                from generate_series(1, ${Math.floor(20 + Math.random() * 300)})`;
    }
    });
    console.log(`[demo] added ${e.slug}`);
  }
  await sql`insert into promo_codes (code, organiser_id, kind, percent_bps, max_redemptions, campaign) values ('ROOFTOP10', ${orgIds[0]}, 'percent', 1000, 100, 'Instagram launch') on conflict do nothing`;
  if (!customer) {
    console.log("[demo] showcase content ready");
    await sql.end();
    return;
  }
  await sql`insert into saved_events (user_id, event_id) select ${customer}, id from events where slug in ('rooftop-sessions', 'pasta-and-wine-supper', 'gallery-late') on conflict do nothing`;
  await sql`insert into notifications (audience, user_id, type, title, body, link, created_at)
    select 'customer', ${customer}, 'booking_confirmed', 'You''re going to ' || e.title, b.reference || ' · tickets are in My tickets', '/my-tickets', b.created_at
    from bookings b join events e on e.id = b.event_id where b.user_id = ${customer}`;
  await sql`insert into notifications (audience, user_id, type, title, body, link, read_at, created_at)
    select 'customer', ${customer}, 'low_stock', 'Selling fast: ' || title, 'Only a few tickets left for an event you saved.', '/event/' || slug, now(), now() - interval '2 days'
    from events where slug = 'pasta-and-wine-supper'`;
  console.log("Demo data ready. Users: admin@tivio.test (super admin), alex@tivio.test (organiser), sam@tivio.test (customer).");
  await sql.end();
}

main().catch(async (e) => {
  console.error(e);
  await sql.end({ timeout: 5 });
  // Showcase content must never block a deploy.
  process.exit(contentOnly ? 0 : 1);
});
