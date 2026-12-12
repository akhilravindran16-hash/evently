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
import { generate, type LayoutSpec, type SectionSpec } from "../src/lib/seating/layout";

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
  /** A builder layout; each section's tier is the index of its ticket in `tickets`. */
  map?: IndexedSection[];
};
type IndexedSection = SectionSpec extends infer S ? (S extends SectionSpec ? Omit<S, "tier"> & { tier: number } : never) : never;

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
  theatreStage: "1576724196706-3f23f51ea351", stageSet: "1558970439-add78fc68990", silhouettes: "1503095396549-807759245b35", ballet: "1508807526345-15e9b5f4eaff",
  balletSolo: "1619445704651-098bc122b05d", balletBw: "1758670334659-5a58d87fb8d7", acrobats: "1761747471006-6e5e533e5b6b", bigTop: "1678270852355-7f2bbbe8811e",
  dance: "1547153760-18fc86324498", danceSolo: "1579539760267-b2e78d9d735e", boxingWalk: "1552072092-7f9b8d63efcb", boxingArena: "1509563268479-0f004cf3f58b",
  boxingRing: "1762336219284-a0a5488342a0", football: "1782355341395-78f9a62428ef", stadium: "1522778119026-d647f0596c20", confetti: "1533174072545-7a4b6ad7a6c3",
  sunsetFest: "1787169143208-455decfe5da7", crowdSurf: "1761607531543-ddcda5a7d677", singer: "1493225457124-a3eb161ffa5f",
};
const P = PHOTOS;

const events: E[] = [
  { slug: "rooftop-sessions", title: "Rooftop Sessions", summary: "Sunset beats, skyline views and a specially curated lineup of local and international DJs.", cat: "concerts", org: 0, days: 2, hour: 17, hours: 5, featured: 1, age: 18, tags: ["Nightlife"],
    img: P.djPurple, gallery: [P.crowdHands, P.festivalLights, P.heartHands],
    lineup: [{ name: "Róisín Vale", role: "Headliner", time: "21:30", image_url: u(P.festivalLights, 400) }, { name: "Kofi & Mara", role: "B2B set", time: "20:00", image_url: u(P.djClub, 400) }, { name: "Late Tram", role: "Warm-up", time: "18:00", image_url: u(P.crowdRed, 400) }],
    loc: { type: "venue", name: "The Dean Rooftop", address: "33 Harcourt St", city: "Dublin", lat: 53.3348, lng: -6.2635 },
    tickets: [{ name: "Early Bird", price: 1500, qty: 60, kind: "early_bird", desc: "Limited release", sold: 60 }, { name: "General Admission", price: 2000, qty: 180, desc: "Entry to the event", sold: 121 }, { name: "VIP", price: 3500, qty: 40, kind: "vip", desc: "Fast track entry, private bar & rooftop area", sold: 18 }] },
  { slug: "swing-and-strings", title: "Swing & Strings: A Night of Jazz", summary: "A sixteen-piece big band plays Ellington, Basie and new Irish jazz. Reserved seating: pick your seats on the seat map.", cat: "concerts", org: 1, days: 6, hour: 19, hours: 3, featured: 3,
    img: P.sax, gallery: [P.trumpet, P.auditorium, P.curtainGold], seating: { kind: "theatre" },
    lineup: [{ name: "Liffey Big Band", role: "16-piece orchestra", time: "19:30", image_url: u(P.sax, 400) }, { name: "Nadia Brennan", role: "Vocals", time: "20:45", image_url: u(P.trumpet, 400) }],
    loc: { type: "venue", name: "Liffey Playhouse", address: "12 Essex Quay", city: "Dublin", lat: 53.3449, lng: -6.2688 },
    tickets: [{ name: "Premium Stalls", price: 4500, qty: 0, desc: "Rows A–C, centre block", max: 8 }, { name: "Stalls", price: 3200, qty: 0, desc: "Rows A–J", max: 8 }, { name: "Balcony", price: 2200, qty: 0, desc: "Rows K–M, raised view", max: 8 }] },
  { slug: "community-choir-christmas", title: "Community Choir: Christmas Carols", summary: "Sixty voices, mulled apple juice and a sing-along finale. Free, with reserved seats so nobody has to queue in the cold.", cat: "concerts", org: 2, days: 9, hour: 18, hours: 2,
    img: P.curtain, gallery: [P.redSeats], seating: { kind: "hall" },
    loc: { type: "venue", name: "Liffey Playhouse", address: "12 Essex Quay", city: "Dublin", lat: 53.3449, lng: -6.2688 },
    tickets: [{ name: "Free seat", price: 0, qty: 0, kind: "free", desc: "Reserved seat, one per person", max: 6 }] },
  { slug: "velvet-cabaret-club", title: "Velvet Cabaret Club", summary: "Burlesque, swing and sharp-tongued compères in a candlelit ballroom. Book a VIP table, a circle seat or a spot on the dance floor.", cat: "live-shows", org: 1, days: 13, hour: 20, hours: 3, featured: 6, age: 18,
    img: P.curtainGold, gallery: [P.stageGold, P.dance, P.redSeats],
    lineup: [{ name: "Madame Moirin", role: "Compère", time: "20:15", image_url: u(P.neonPortrait, 400) }, { name: "The Velvet Swing Five", role: "House band", time: "20:30", image_url: u(P.trumpet, 400) }],
    loc: { type: "venue", name: "Merchants' Hall Ballroom", address: "Wellington Quay", city: "Dublin", lat: 53.3456, lng: -6.2652 },
    map: [
      { key: "floor", name: "Dance floor", kind: "standing", tier: 2, capacity: 120 },
      { key: "vip", name: "VIP tables", kind: "tables", tier: 0, tables: 8, seatsPerTable: 4 },
      { key: "circle", name: "Dress circle", kind: "seated", tier: 1, rows: 4, seatsPerRow: 14, growth: 1, startRow: "A", aisles: [7], curve: 0.5, accessible: ["A:1", "A:2", "A:14"], blocked: [] },
    ],
    tickets: [{ name: "VIP table seat", price: 6500, qty: 0, kind: "vip", desc: "Tables of 4, booked whole. Includes a bottle of prosecco per table." }, { name: "Dress circle", price: 3800, qty: 0, kind: "standard", desc: "Reserved seats overlooking the stage", max: 8 },
      { name: "Dance floor", price: 2500, qty: 0, desc: "Standing, close to the stage", max: 10 }] },
  { slug: "house-nights", title: "House Nights", summary: "Deep, soulful house in an intimate basement room until late.", cat: "concerts", org: 0, days: 2, hour: 22, hours: 5, featured: 4, age: 18, tags: ["Music"],
    img: P.crowdRed, gallery: [P.techno, P.dancing],
    lineup: [{ name: "Deep Harbour", role: "Resident", time: "22:00" }, { name: "Saoirse K", role: "Guest", time: "00:30" }],
    loc: { type: "venue", name: "Index", address: "Dame Lane", city: "Dublin", lat: 53.3441, lng: -6.2643 }, tickets: [{ name: "General Admission", price: 1800, qty: 250, desc: "Entry before 1am", sold: 140 }] },
  { slug: "comedy-cellar", title: "Comedy Cellar", summary: "Four rising stand-ups and a headliner in a candlelit cellar.", cat: "comedy", org: 0, days: 4, hour: 20, hours: 2, age: 16,
    img: P.laugh, gallery: [P.mic],
    loc: { type: "venue", name: "The Workman's Cellar", address: "10 Wellington Quay", city: "Dublin", lat: 53.3455, lng: -6.2652 }, tickets: [{ name: "Standard", price: 1600, qty: 90, kind: "standard", sold: 44 }] },
  { slug: "jazz-in-the-courtyard", title: "Jazz in the Courtyard", summary: "A trio under festoon lights in a hidden Georgian courtyard.", cat: "concerts", org: 0, days: 7, hour: 19, hours: 3,
    img: P.trumpet, loc: { type: "private", name: "A private courtyard, Dublin 2", city: "Dublin", lat: 53.3382, lng: -6.2591, note: "Exact address is sent with your tickets." }, capacity: 60, tickets: [{ name: "General Admission", price: 2200, qty: 60, sold: 31 }] },
  { slug: "belfast-techno-warehouse", title: "Warehouse Techno", summary: "Twelve hours, two rooms, one warehouse by the docks.", cat: "concerts", org: 3, days: 9, hour: 21, hours: 8, age: 18, tz: "Europe/London", currency: "GBP",
    img: P.techno, gallery: [P.greenLights], loc: { type: "venue", name: "Sarajevo Warehouse", city: "Belfast", country: "GB", lat: 54.6056, lng: -5.9188 }, tickets: [{ name: "Tier 1", price: 2000, qty: 300, kind: "early_bird", sold: 300 }, { name: "Tier 2", price: 2500, qty: 400, sold: 210 }] },
  { slug: "manchester-indie-night", title: "Indie All-Dayer", summary: "Eight bands across two stages in the Northern Quarter.", cat: "concerts", org: 3, days: 18, hour: 15, hours: 9, tz: "Europe/London", currency: "GBP",
    img: P.warmStage, loc: { type: "venue", name: "Band on the Wall", city: "Manchester", country: "GB", lat: 53.4855, lng: -2.2346 }, tickets: [{ name: "Day ticket", price: 2800, qty: 500, sold: 120 }] },
  { slug: "cork-summer-festival", title: "Leeside Lights Festival", summary: "Three stages, food trucks and a light show over the river.", cat: "festivals", org: 3, days: 12, hour: 14, hours: 9,
    img: P.festivalLights, gallery: [P.stageGold, P.blueStage], loc: { type: "address", name: "Marina Park", city: "Cork", lat: 51.8986, lng: -8.4361 }, tickets: [{ name: "Day pass", price: 3900, qty: 2000, sold: 640 }] },
  { slug: "galway-gig-night", title: "Galway Gig Night", summary: "Four local bands, one loud room on Shop Street.", cat: "concerts", org: 2, days: 15, hour: 20, hours: 4,
    img: P.crowdStage, loc: { type: "venue", name: "The Loft", city: "Galway", lat: 53.2729, lng: -9.0532 }, tickets: [{ name: "General Admission", price: 1400, qty: 220, sold: 60 }] },
  { slug: "the-importance-of-being-earnest", title: "The Importance of Being Earnest", summary: "Oscar Wilde's sharpest comedy of manners, in a sparkling new production. Reserved seating: pick your seats on the seat map.", cat: "theatre", org: 1, days: 11, hour: 19, hours: 3, featured: 5,
    img: P.theatreStage, gallery: [P.stageSet, P.silhouettes], seating: { kind: "theatre" },
    lineup: [{ name: "Playhouse Company", role: "Ensemble", time: "19:30", image_url: u(P.silhouettes, 400) }],
    loc: { type: "venue", name: "Liffey Playhouse", address: "12 Essex Quay", city: "Dublin", lat: 53.3449, lng: -6.2688 },
    tickets: [{ name: "Premium Stalls", price: 5200, qty: 0, desc: "Rows A–C, centre block", max: 8 }, { name: "Stalls", price: 3800, qty: 0, desc: "Rows A–J", max: 8 }, { name: "Balcony", price: 2600, qty: 0, desc: "Rows K–M, raised view", max: 8 }] },
  { slug: "swan-lake-ballet", title: "Swan Lake", summary: "Tchaikovsky's classic danced by a company of thirty with a live orchestra.", cat: "theatre", org: 1, days: 16, hour: 19, hours: 3,
    img: P.ballet, gallery: [P.balletSolo, P.balletBw],
    loc: { type: "venue", name: "Liffey Playhouse", address: "12 Essex Quay", city: "Dublin", lat: 53.3449, lng: -6.2688 },
    tickets: [{ name: "Standard", price: 3500, qty: 400, kind: "standard", desc: "Unreserved seating, doors 18:30", sold: 150 }, { name: "Concession", price: 2400, qty: 80, desc: "Students and over-65s, ID at the door", sold: 30 }] },
  { slug: "lumen-circus", title: "Lumen: A Circus of Light", summary: "Acrobats, aerialists and a hundred moving lights under the big top.", cat: "live-shows", org: 2, days: 13, hour: 15, hours: 2, featured: 6,
    img: P.acrobats, gallery: [P.bigTop],
    loc: { type: "address", name: "Big Top, Merrion Square", city: "Dublin", lat: 53.3394, lng: -6.2491 },
    tickets: [{ name: "Adult", price: 2900, qty: 600, sold: 210 }, { name: "Child (under 14)", price: 1500, qty: 300, sold: 80 }, { name: "Family (2 adults, 2 children)", price: 7900, qty: 100, kind: "group", admits: 4, desc: "One ticket admits four", sold: 20 }] },
  { slug: "contemporary-dance-night", title: "Moonlight: Contemporary Dance", summary: "Three new works from Irish choreographers, performed in the round.", cat: "live-shows", org: 1, days: 19, hour: 20, hours: 2,
    img: P.dance, gallery: [P.danceSolo],
    loc: { type: "venue", name: "Project Arts Centre", address: "39 East Essex St", city: "Dublin", lat: 53.3452, lng: -6.2662 },
    tickets: [{ name: "General Admission", price: 2200, qty: 180, sold: 40 }] },
  { slug: "docklands-fight-night", title: "Docklands Fight Night", summary: "Eight bouts of professional boxing, headlined by the Irish middleweight title.", cat: "sports", org: 3, days: 17, hour: 19, hours: 4, age: 16,
    img: P.boxingWalk, gallery: [P.boxingArena, P.boxingRing],
    loc: { type: "venue", name: "Docklands Arena", city: "Dublin", lat: 53.3475, lng: -6.2285 },
    tickets: [{ name: "Upper Tier", price: 3500, qty: 1500, sold: 600 }, { name: "Floor", price: 6500, qty: 400, sold: 220 }, { name: "Ringside VIP", price: 15000, qty: 60, kind: "vip", desc: "Ringside seat, hospitality and a meet & greet", sold: 18 }] },
  { slug: "liffey-derby", title: "The Liffey Derby", summary: "North side against south side under the floodlights. Family stand available.", cat: "sports", org: 2, days: 8, hour: 19, hours: 2,
    img: P.football, gallery: [P.stadium],
    loc: { type: "venue", name: "Riverside Park Stadium", city: "Dublin", lat: 53.3536, lng: -6.2425 },
    tickets: [{ name: "Home Stand", price: 1800, qty: 4000, sold: 2100 }, { name: "Family Stand", price: 1200, qty: 1000, desc: "Alcohol-free, under-16s go half price", sold: 400 }] },
  { slug: "summer-sound-festival", title: "Summer Sound Festival", summary: "Two days, three stages and forty artists by the sea in Bray.", cat: "festivals", org: 0, days: 21, hour: 12, hours: 11, featured: 2,
    img: P.confetti, gallery: [P.sunsetFest, P.crowdSurf],
    lineup: [{ name: "Harbour Lights", role: "Headliner", time: "21:30", image_url: u(P.singer, 400) }, { name: "Róisín Vale", role: "Main stage", time: "19:45", image_url: u(P.festivalLights, 400) }, { name: "Kofi & Mara", role: "Tent stage", time: "18:00", image_url: u(P.djClub, 400) }],
    loc: { type: "address", name: "Bray Seafront", city: "Bray", lat: 53.2028, lng: -6.0983 },
    tickets: [{ name: "Day Ticket", price: 5900, qty: 3000, sold: 1200 }, { name: "Weekend Ticket", price: 9900, qty: 2000, sold: 950 }, { name: "VIP Weekend", price: 18900, qty: 200, kind: "vip", desc: "VIP viewing deck, bars and toilets", sold: 60 }] },
  { slug: "late-laughs-galway", title: "Late Laughs", summary: "Galway's longest-running comedy club: four acts, one MC, no heckling (much).", cat: "comedy", org: 2, days: 6, hour: 21, hours: 2, age: 18,
    img: P.mic, loc: { type: "venue", name: "The Crane Loft", city: "Galway", lat: 53.2714, lng: -9.0566 }, tickets: [{ name: "Standard", price: 1500, qty: 120, kind: "standard", sold: 70 }] },
  { slug: "harbour-lights-live", title: "Harbour Lights: Live in Cork", summary: "The Cork five-piece play their new album in full, plus the hits.", cat: "concerts", org: 3, days: 10, hour: 20, hours: 3,
    img: P.singer, gallery: [P.yellowStage], loc: { type: "venue", name: "Leeside Music Hall", city: "Cork", lat: 51.8979, lng: -8.4706 },
    tickets: [{ name: "Standing", price: 3200, qty: 1200, sold: 700 }, { name: "Seated Balcony", price: 3900, qty: 300, desc: "Unreserved seats on the balcony", sold: 120 }] },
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
    { slug: "maker-collective", name: "Playhouse Productions", kind: "business", owner: maya, country: "IE", bio: "Theatre, dance and concerts at the Liffey Playhouse.", plan: free.id },
    { slug: "cian-hosts", name: "West Coast Live", kind: "business", owner: cian, country: "IE", bio: "Comedy, gigs, sport and big shows from Galway to Dublin.", plan: free.id },
    { slug: "northern-lights-events", name: "Northern Lights Live", kind: "business", owner: priya, country: "GB", bio: "Concerts, club nights and fight nights in Belfast, Manchester, Cork and Dublin.", plan: pro.id },
  ];
  const orgIds: string[] = [];
  for (const o of orgDefs) {
    const [row] = await sql<{ id: string }[]>`
      insert into organisers (slug, name, kind, contact_email, country, status, bio, plan_id, verified_at, created_by)
      values (${o.slug}, ${o.name}, ${o.kind}, ${contentOnly ? `${o.slug}@example.com` : `${o.slug}@tivio.test`}, ${o.country}, 'approved', ${o.bio}, ${o.plan}, now(), ${o.owner})
      on conflict (slug) do update set name = excluded.name, bio = excluded.bio returning id`;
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
  // Keep earlier showcase events in line with the live-entertainment focus: retire the
  // non-entertainment ones (only if nobody booked them) and move the rest to the new categories.
  const retired = ["street-food-festival", "gallery-late", "creative-workshop-ceramics", "pasta-and-wine-supper", "founders-breakfast", "london-design-talks", "sea-swim-social", "supper-club-galway", "birthday-on-the-roof", "synth-workshop", "park-picnic-social", "five-a-side-cup", "the-vinyl-market", "online-mixing-masterclass", "cork-poetry-evening"];
  await sql`update events set status = 'draft' where slug in ${sql(retired)} and organiser_id in ${sql(orgIds)} and status = 'published'
            and not exists (select 1 from bookings b where b.event_id = events.id)`;
  for (const e of events) {
    const cat = cats.get(e.cat);
    if (cat) await sql`update events set category_id = ${cat} where slug = ${e.slug} and organiser_id in ${sql(orgIds)} and category_id is distinct from ${cat}`;
  }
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
    const mapSpec = e.map ? ({ version: 1, sections: e.map.map((m) => ({ ...m, tier: String(m.tier) })) } as LayoutSpec) : null;
    const mapGen = mapSpec ? generate(mapSpec) : null;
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
        ${e.currency ?? "EUR"}, ${e.featured != null}, ${e.featured ?? null}, ${seatPlan ? "reserved" : mapSpec ? (e.map!.some((m) => m.kind === "standing") ? "mixed" : "reserved") : "general_admission"})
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
      const total = seatPlan ? seatPlan.seats.filter((x) => x.tier === i && !x.blocked).length
        : mapGen ? mapGen.areas.filter((a) => a.tier === String(i)).reduce((n, a) => n + a.capacity, 0) : t.qty;
      await sql`insert into ticket_inventory (ticket_type_id, total, sold) values (${tt.id}, ${total}, 0)`;
      // Sample confirmed bookings (2 tickets each) up to the sold count, spread over the past 30 days.
      // Never in content-only mode (no fake sales or payments), and never on seated events.
      let remaining = contentOnly || seatPlan || mapGen ? 0 : t.sold ?? 0;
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
    if (mapSpec && mapGen) {
      // Same generator as the organiser's seat map builder, with tiers swapped for real ids.
      const tier = (x: string | null) => (x == null ? null : tierIds[Number(x)]);
      const secIds = new Map<string, string>();
      for (const [i, s] of mapSpec.sections.entries()) {
        const a = mapGen.areas.find((x) => x.section === s.key)!;
        const [sec] = await sql<{ id: string }[]>`insert into seat_sections (event_id, name, kind, sort, ticket_type_id, capacity, x, y, w, h)
          values (${ev.id}, ${s.name}, ${s.kind}, ${i}, ${tier(s.tier)}, ${a.capacity}, ${Math.round(a.x)}, ${Math.round(a.y)}, ${Math.round(a.w)}, ${Math.round(a.h)}) returning id`;
        secIds.set(s.key, sec.id);
      }
      if (mapGen.seats.length) await sql`insert into seats ${sql(mapGen.seats.map((st) => ({ event_id: ev.id, section_id: secIds.get(st.section)!, ticket_type_id: tier(st.tier), row_label: st.row, seat_number: st.number, x: st.x, y: st.y, status: st.blocked ? "blocked" : "available", accessible: st.accessible })))}`;
      if (mapGen.tables.length) await sql`insert into tables ${sql(mapGen.tables.map((t) => ({ event_id: ev.id, section_id: secIds.get(t.section)!, ticket_type_id: tier(t.tier), label: t.label, seats: t.seats, x: t.x, y: t.y })))}`;
      const real = { version: 1, sections: mapSpec.sections.map((s) => ({ ...s, tier: tier(s.tier) })) };
      await sql`update events set seating_layout = ${sql.json(real as never)}, capacity = ${mapGen.capacity} where id = ${ev.id}`;
      // Table tiers sell whole tables.
      for (const t of mapGen.tables) await sql`update ticket_types set max_per_order = greatest(max_per_order, ${t.seats}) where id = ${tier(t.tier)}`;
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
