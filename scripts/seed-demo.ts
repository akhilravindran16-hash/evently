/**
 * Demo content for local development, previews and staging. Never run in production.
 *   npx tsx scripts/seed-demo.ts
 * Creates demo users (via Supabase Auth admin API when configured, otherwise
 * the local auth shim), organisers, events, ticket types and sample bookings.
 */
import "dotenv/config";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { calculateFees, perTicketNetPrices, type FeeRule } from "../src/lib/fees/engine";

if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") {
  console.error("Refusing to seed demo data in production.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL!, { prepare: !/:6543\//.test(process.env.DATABASE_URL!), onnotice: () => {} });
const supa = process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null;

const code = (n: number) => Array.from(randomBytes(n), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");

async function user(email: string, fullName: string) {
  const [existing] = await sql<{ id: string }[]>`select id from auth.users where email = ${email}`;
  if (existing) return existing.id;
  if (supa) {
    const { data, error } = await supa.auth.admin.createUser({ email, email_confirm: true, password: process.env.DEMO_PASSWORD ?? "evently-demo-2026", user_metadata: { full_name: fullName } });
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

type T = { name: string; price: number; qty: number; kind?: string; desc?: string; admits?: number; sold?: number; visibility?: string; code?: string };
type E = {
  slug: string; title: string; summary: string; cat: string; org: number; days: number; hour: number; hours: number;
  loc: { type: string; name?: string; address?: string; city: string; country?: string; lat?: number; lng?: number; note?: string; online?: string };
  tickets: T[]; featured?: number; tags?: string[]; lineup?: { name: string; role: string; time?: string }[]; age?: number; capacity?: number; tz?: string; currency?: string;
};

const events: E[] = [
  { slug: "rooftop-sessions", title: "Rooftop Sessions", summary: "Sunset beats, skyline views and a specially curated lineup of local and international DJs.", cat: "music", org: 0, days: 2, hour: 18, hours: 5, featured: 1, age: 18, tags: ["Nightlife"],
    lineup: [{ name: "Róisín Vale", role: "Headliner", time: "21:30" }, { name: "Kofi & Mara", role: "B2B set", time: "20:00" }, { name: "Late Tram", role: "Warm-up", time: "18:00" }],
    loc: { type: "venue", name: "The Dean Rooftop", address: "33 Harcourt St", city: "Dublin", lat: 53.3348, lng: -6.2635 },
    tickets: [{ name: "Early Bird", price: 1500, qty: 60, kind: "early_bird", desc: "Limited release", sold: 60 }, { name: "General Admission", price: 2000, qty: 180, desc: "Entry to the event", sold: 121 }, { name: "VIP", price: 3500, qty: 40, kind: "vip", desc: "Fast track entry, private bar and rooftop area", sold: 18 }] },
  { slug: "house-nights", title: "House Nights", summary: "Deep, soulful house in an intimate basement room until late.", cat: "nightlife", org: 0, days: 2, hour: 22, hours: 5, featured: 3, age: 18, tags: ["Music"],
    lineup: [{ name: "Deep Harbour", role: "Resident", time: "22:00" }, { name: "Saoirse K", role: "Guest", time: "00:30" }],
    loc: { type: "venue", name: "Index", address: "Dame Lane", city: "Dublin", lat: 53.3441, lng: -6.2643 }, tickets: [{ name: "General Admission", price: 1800, qty: 250, sold: 140 }] },
  { slug: "the-vinyl-market", title: "The Vinyl Market", summary: "Thirty crate-diggers, rare pressings and coffee from 11am.", cat: "arts-culture", org: 1, days: 2, hour: 10, hours: 6, featured: 2,
    loc: { type: "venue", name: "The Chocolate Factory", address: "26 Kings Inn St", city: "Dublin", lat: 53.3523, lng: -6.2694 }, tickets: [{ name: "Free entry", price: 0, qty: 800, kind: "free", sold: 312 }] },
  { slug: "pasta-and-wine-supper", title: "Pasta & Wine Supper", summary: "Five courses of handmade pasta with natural wine pairings at a long shared table.", cat: "food-drink", org: 2, days: 8, hour: 18, hours: 3,
    loc: { type: "venue", name: "Luca's", address: "Camden St", city: "Dublin", lat: 53.3346, lng: -6.2649 }, capacity: 24, tickets: [{ name: "Seat at the table", price: 4900, qty: 24, sold: 19 }] },
  { slug: "creative-workshop-ceramics", title: "Creative Workshop: Ceramics", summary: "Learn to throw on the wheel. All materials and firing included.", cat: "workshops", org: 1, days: 10, hour: 13, hours: 3,
    loc: { type: "address", name: "Clay Studio", address: "Unit 4, Portobello Yard", city: "Dublin", lat: 53.3315, lng: -6.2691 }, capacity: 10, tickets: [{ name: "Workshop place", price: 6500, qty: 10, sold: 7 }] },
  { slug: "founders-breakfast", title: "Founders' Breakfast", summary: "Coffee, pastries and honest conversation for early-stage founders.", cat: "networking", org: 1, days: 5, hour: 7, hours: 2,
    loc: { type: "meeting_point", name: "Meet at the Grand Canal Square fountain", city: "Dublin", lat: 53.3394, lng: -6.2378, note: "Look for the lime green umbrella." }, tickets: [{ name: "RSVP", price: 0, qty: 40, kind: "free", sold: 22 }] },
  { slug: "sea-swim-social", title: "Sunrise Sea Swim Social", summary: "A friendly dawn dip followed by hot drinks. All levels welcome.", cat: "community", org: 2, days: 3, hour: 6, hours: 2,
    loc: { type: "meeting_point", name: "Forty Foot", city: "Dublin", lat: 53.2887, lng: -6.1135, note: "Meet by the steps." }, tickets: [{ name: "Free place", price: 0, qty: 30, kind: "free", sold: 30 }] },
  { slug: "jazz-in-the-courtyard", title: "Jazz in the Courtyard", summary: "A trio under festoon lights in a hidden Georgian courtyard.", cat: "music", org: 0, days: 6, hour: 19, hours: 3,
    loc: { type: "private", name: "A private courtyard, Dublin 2", city: "Dublin", lat: 53.3382, lng: -6.2591, note: "Exact address is sent with your tickets." }, capacity: 60, tickets: [{ name: "General Admission", price: 2200, qty: 60, sold: 31 }] },
  { slug: "street-food-festival", title: "Street Food Festival", summary: "Forty traders, live music and a craft beer garden over two days.", cat: "festivals", org: 2, days: 3, hour: 11, hours: 9, featured: 4,
    loc: { type: "address", name: "Smithfield Square", city: "Dublin", lat: 53.3487, lng: -6.2779 }, tickets: [{ name: "Free entry", price: 0, qty: 3000, kind: "free", sold: 1240 }, { name: "Tasting pass", price: 2500, qty: 400, desc: "Five tasting tokens and a festival tote", sold: 166 }] },
  { slug: "comedy-cellar", title: "Comedy Cellar", summary: "Four rising stand-ups and a headliner in a candlelit cellar.", cat: "comedy", org: 0, days: 9, hour: 20, hours: 2, age: 16,
    loc: { type: "venue", name: "The Workman's Cellar", address: "10 Wellington Quay", city: "Dublin", lat: 53.3455, lng: -6.2652 }, tickets: [{ name: "Standard", price: 1600, qty: 90, kind: "standard", sold: 44 }] },
  { slug: "gallery-late", title: "Gallery Late", summary: "After-hours exhibition, live drawing and a DJ in the atrium.", cat: "arts-culture", org: 1, days: 12, hour: 18, hours: 4,
    loc: { type: "venue", name: "Temple Bar Gallery", city: "Dublin", lat: 53.3454, lng: -6.2635 }, tickets: [{ name: "Entry", price: 800, qty: 200, sold: 20 }] },
  { slug: "five-a-side-cup", title: "Five-a-Side Charity Cup", summary: "Enter a team or come and cheer. All proceeds to local youth clubs.", cat: "sports", org: 2, days: 14, hour: 10, hours: 7,
    loc: { type: "address", name: "Irishtown Stadium", city: "Dublin", lat: 53.3366, lng: -6.2189 }, tickets: [{ name: "Team of 5", price: 7500, qty: 16, kind: "group", admits: 5, desc: "One ticket admits five players", sold: 9 }, { name: "Spectator", price: 500, qty: 300, sold: 35 }] },
  { slug: "supper-club-galway", title: "Seaside Supper Club", summary: "A seasonal tasting menu cooked in a home kitchen overlooking the bay.", cat: "food-drink", org: 2, days: 11, hour: 19, hours: 3,
    loc: { type: "private", name: "Salthill, Galway", city: "Galway", lat: 53.2589, lng: -9.0864, note: "Address shared 48 hours before." }, capacity: 12, tickets: [{ name: "Dinner", price: 6500, qty: 12, sold: 8 }] },
  { slug: "birthday-on-the-roof", title: "Aoife's 30th on the Roof", summary: "A small birthday gathering. Friends of friends welcome; bring good vibes.", cat: "social", org: 2, days: 16, hour: 19, hours: 5,
    loc: { type: "private", name: "Private rooftop, Cork city", city: "Cork", lat: 51.8985, lng: -8.4756, note: "Address sent with your RSVP." }, capacity: 10, tickets: [{ name: "RSVP", price: 0, qty: 10, kind: "free", sold: 6 }] },
  { slug: "synth-workshop", title: "Build Your Own Synth", summary: "Solder, patch and play: take home a working analogue synth.", cat: "workshops", org: 1, days: 20, hour: 11, hours: 5,
    loc: { type: "address", name: "Tog Hackerspace", city: "Dublin", lat: 53.3402, lng: -6.2774 }, capacity: 14, tickets: [{ name: "Maker kit + place", price: 9500, qty: 14, sold: 3 }] },
  { slug: "belfast-techno-warehouse", title: "Warehouse Techno", summary: "Twelve hours, two rooms, one warehouse by the docks.", cat: "nightlife", org: 3, days: 9, hour: 21, hours: 8, age: 18, tz: "Europe/London", currency: "GBP",
    loc: { type: "venue", name: "Sarajevo Warehouse", city: "Belfast", country: "GB", lat: 54.6056, lng: -5.9188 }, tickets: [{ name: "Tier 1", price: 2000, qty: 300, kind: "early_bird", sold: 300 }, { name: "Tier 2", price: 2500, qty: 400, sold: 210 }] },
  { slug: "london-design-talks", title: "Design Talks: Type & Tone", summary: "Three type designers on building voice through letterforms.", cat: "networking", org: 3, days: 13, hour: 18, hours: 3, tz: "Europe/London", currency: "GBP",
    loc: { type: "venue", name: "Clerkenwell Studio", city: "London", country: "GB", lat: 51.5246, lng: -0.1055 }, tickets: [{ name: "Standard", price: 1200, qty: 120, kind: "standard", sold: 64 }, { name: "Members", price: 0, qty: 30, kind: "free", visibility: "code_only", code: "MEMBERS", sold: 4 }] },
  { slug: "park-picnic-social", title: "Big Park Picnic", summary: "Bring a blanket and something to share. Games, music and sunshine (hopefully).", cat: "community", org: 2, days: 1, hour: 12, hours: 4,
    loc: { type: "meeting_point", name: "St Stephen's Green, by the bandstand", city: "Dublin", lat: 53.3382, lng: -6.2591 }, tickets: [{ name: "Free", price: 0, qty: 150, kind: "free", sold: 48 }] },
  { slug: "manchester-indie-night", title: "Indie All-Dayer", summary: "Eight bands across two stages in the Northern Quarter.", cat: "music", org: 3, days: 18, hour: 15, hours: 9, tz: "Europe/London", currency: "GBP",
    loc: { type: "venue", name: "Band on the Wall", city: "Manchester", country: "GB", lat: 53.4855, lng: -2.2346 }, tickets: [{ name: "Day ticket", price: 2800, qty: 500, sold: 120 }] },
  { slug: "cork-poetry-evening", title: "Poetry by Candlelight", summary: "Open mic and featured readers in a converted chapel.", cat: "arts-culture", org: 1, days: 0, hour: 19, hours: 3,
    loc: { type: "venue", name: "The Chapel", city: "Cork", lat: 51.8969, lng: -8.4863 }, tickets: [{ name: "Entry", price: 500, qty: 80, sold: 51 }] },
  { slug: "online-mixing-masterclass", title: "Online Mixing Masterclass", summary: "A live two-hour session on mixing vocals, with Q&A.", cat: "workshops", org: 0, days: 7, hour: 18, hours: 2,
    loc: { type: "online", name: "Online", city: "Online", online: "https://meet.example.com/evently-masterclass" }, tickets: [{ name: "Live access", price: 1500, qty: 500, sold: 77 }] },
];

const art: Record<string, string> = {
  "the-vinyl-market": "vinyl-market", "pasta-and-wine-supper": "pasta-wine-supper", "creative-workshop-ceramics": "ceramics-workshop",
  "jazz-in-the-courtyard": "jazz-courtyard", "birthday-on-the-roof": "birthday-rooftop", "belfast-techno-warehouse": "belfast-techno",
  "park-picnic-social": "park-run-picnic", "online-mixing-masterclass": "synth-workshop",
};

async function main() {
  const admin = await user("admin@evently.test", "Platform Admin");
  const alex = await user("alex@evently.test", "Alex Byrne");
  const maya = await user("maya@evently.test", "Maya Okafor");
  const cian = await user("cian@evently.test", "Cian Walsh");
  const priya = await user("priya@evently.test", "Priya Shah");
  const customer = await user("sam@evently.test", "Sam Murphy");
  // Sam holds tickets for a handful of events, like a real customer.
  const samBought = new Set<string>();
  const samEvents = new Set(["rooftop-sessions", "comedy-cellar", "jazz-in-the-courtyard", "belfast-techno-warehouse"]);
  for (const [id, name] of [[admin, "Platform Admin"], [alex, "Alex Byrne"], [maya, "Maya Okafor"], [cian, "Cian Walsh"], [priya, "Priya Shah"], [customer, "Sam Murphy"]]) {
    await sql`update profiles set full_name = ${name}, country = 'IE' where id = ${id}`;
  }
  await sql`insert into admin_roles (user_id, role) values (${admin}, 'super_admin') on conflict do nothing`;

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
      values (${o.slug}, ${o.name}, ${o.kind}, ${o.slug + "@evently.test"}, ${o.country}, 'approved', ${o.bio}, ${o.plan}, now(), ${o.owner})
      on conflict (slug) do update set name = excluded.name returning id`;
    orgIds.push(row.id);
    await sql`insert into organiser_members (organiser_id, user_id, role) values (${row.id}, ${o.owner}, 'owner') on conflict do nothing`;
    // Demo connected account placeholder: marked pending, so paid checkout stays disabled until real Stripe onboarding.
  }
  await sql`insert into organisers (slug, name, kind, contact_email, country, status, bio, created_by)
            values ('pending-promoter', 'Pending Promoter', 'individual', 'pending@evently.test', 'IE', 'pending', 'Awaiting review.', ${customer})
            on conflict (slug) do nothing`;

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
    const start = at(e.days, e.hour);
    const end = new Date(start.getTime() + e.hours * 3600000);
    const img = `/demo/${art[e.slug] ?? e.slug}.svg`;
    const [ev] = await sql<{ id: string }[]>`
      insert into events (organiser_id, slug, title, summary, description, category_id, cover_image_url, status, published_at, starts_at, ends_at, timezone,
        location_type, location_name, address_line, city, country, lat, lng, online_url, private_location_note, meeting_point_note, tags, lineup,
        age_restriction, accessibility_info, policies, refund_policy, capacity, currency, is_featured, featured_rank)
      values (${orgIds[e.org]}, ${e.slug}, ${e.title}, ${e.summary},
        ${e.summary + "\n\nExpect a warm welcome, great sound and a crowd that's there for the right reasons. Doors open 30 minutes before start. Tickets are mobile-only: show the QR code on your phone at the door."},
        ${cats.get(e.cat) ?? null}, ${img}, 'published', now() - interval '3 days', ${start}, ${end}, ${e.tz ?? "Europe/Dublin"},
        ${e.loc.type}, ${e.loc.name ?? null}, ${e.loc.address ?? null}, ${e.loc.city}, ${e.loc.country ?? "IE"}, ${e.loc.lat ?? null}, ${e.loc.lng ?? null},
        ${e.loc.online ?? null}, ${e.loc.type === "private" ? e.loc.note ?? null : null}, ${e.loc.type === "meeting_point" ? e.loc.note ?? null : null}, ${e.tags ?? []}, ${sql.json((e.lineup ?? []) as never)},
        ${e.age ?? null}, ${"Step-free access to the main area. Accessible toilet available. Contact the organiser for specific needs."},
        ${"Tickets are non-transferable except through Evently. Re-entry is not permitted."}, 'until_7_days', ${e.capacity ?? null},
        ${e.currency ?? "EUR"}, ${e.featured != null}, ${e.featured ?? null})
      returning id`;
    for (const [i, t] of e.tickets.entries()) {
      const [tt] = await sql<{ id: string }[]>`
        insert into ticket_types (event_id, name, description, kind, price_cents, currency, admits, max_per_order, visibility, access_code, sort)
        values (${ev.id}, ${t.name}, ${t.desc ?? ""}, ${t.kind ?? (t.price === 0 ? "free" : "general_admission")}, ${t.price}, ${e.currency ?? "EUR"},
                ${t.admits ?? 1}, ${t.admits ? 4 : 10}, ${t.visibility ?? "public"}, ${t.code ?? null}, ${i}) returning id`;
      await sql`insert into ticket_inventory (ticket_type_id, total, sold) values (${tt.id}, ${t.qty}, 0)`;
      // Sample confirmed bookings (2 tickets each) up to the sold count, spread over the past 30 days.
      let remaining = t.sold ?? 0;
      let n = 0;
      while (remaining > 0) {
        const q = Math.min(remaining, t.admits ? 1 : 2);
        remaining -= q;
        n++;
        const fees = calculateFees({ currency: e.currency ?? "EUR", lines: [{ ticketTypeId: tt.id, name: t.name, unitPriceCents: t.price, quantity: q }], rule });
        const buyer = n === 3 && !samBought.has(e.slug) && samEvents.has(e.slug) ? (samBought.add(e.slug), customer) : null;
        const email = buyer ? "sam@evently.test" : `guest${n}.${e.slug}@example.com`;
        const created = new Date(Date.now() - Math.pow(Math.random(), 1.5) * 60 * day); // more sales recently, like a growing organiser
        const [b] = await sql<{ id: string }[]>`
          insert into bookings (reference, event_id, organiser_id, user_id, email, full_name, status, currency, subtotal_cents, discount_cents, platform_fee_cents,
            platform_fee_tax_cents, customer_fee_cents, total_cents, organiser_net_cents, platform_net_cents, processing_fee_estimate_cents, processing_fee_actual_cents,
            fee_version_id, fee_snapshot, idempotency_key, confirmed_at, created_at)
          values (${"EVT-" + String(Math.floor(Math.random() * 10000)).padStart(4, "0") + "-" + String(Math.floor(Math.random() * 10000)).padStart(4, "0")}, ${ev.id}, ${orgIds[e.org]}, ${buyer}, ${email}, ${buyer ? "Sam Murphy" : "Guest " + n}, 'pending', ${e.currency ?? "EUR"},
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
    await sql`insert into event_images (event_id, url, alt, sort) values (${ev.id}, ${img}, ${e.title}, 0), (${ev.id}, '/demo/hero.svg', ${e.title + " atmosphere"}, 1)`;
    // Some view analytics for trending.
    await sql`insert into analytics_events (kind, event_id, channel, created_at)
              select 'view', ${ev.id}, (array['direct','instagram','search','referral'])[1 + floor(random()*4)::int], now() - random() * interval '7 days'
              from generate_series(1, ${Math.floor(20 + Math.random() * 300)})`;
  }
  await sql`insert into saved_events (user_id, event_id) select ${customer}, id from events where slug in ('rooftop-sessions', 'pasta-and-wine-supper', 'gallery-late') on conflict do nothing`;
  await sql`insert into notifications (audience, user_id, type, title, body, link, created_at)
    select 'customer', ${customer}, 'booking_confirmed', 'You''re going to ' || e.title, b.reference || ' · tickets are in My tickets', '/my-tickets', b.created_at
    from bookings b join events e on e.id = b.event_id where b.user_id = ${customer}`;
  await sql`insert into notifications (audience, user_id, type, title, body, link, read_at, created_at)
    select 'customer', ${customer}, 'low_stock', 'Selling fast: ' || title, 'Only a few tickets left for an event you saved.', '/event/' || slug, now(), now() - interval '2 days'
    from events where slug = 'pasta-and-wine-supper'`;
  await sql`insert into promo_codes (code, organiser_id, kind, percent_bps, max_redemptions, campaign) values ('ROOFTOP10', ${orgIds[0]}, 'percent', 1000, 100, 'Instagram launch') on conflict do nothing`;
  console.log("Demo data ready. Users: admin@evently.test (super admin), alex@evently.test (organiser), sam@evently.test (customer).");
  await sql.end();
}

main().catch(async (e) => {
  console.error(e);
  await sql.end();
  process.exit(1);
});
