import { execFileSync } from "node:child_process";
import path from "node:path";
import { sql } from "@/lib/db";

let ready = false;
/** Fresh local database for the test run (refuses non-local hosts). */
export function resetTestDatabase() {
  if (ready) return;
  execFileSync(path.resolve(__dirname, "../../scripts/db-reset.sh"), ["evently_test"], { stdio: "pipe" });
  ready = true;
}

export async function createUser(email: string) {
  const [u] = await sql<{ id: string }[]>`insert into auth.users (email) values (${email}) returning id`;
  return u.id;
}

export async function createOrganiser(ownerId: string, opts: { status?: string; payments?: boolean; country?: string } = {}) {
  const slug = `org-${Math.random().toString(36).slice(2, 8)}`;
  const [o] = await sql<{ id: string }[]>`
    insert into organisers (slug, name, kind, contact_email, country, status, created_by)
    values (${slug}, ${"Org " + slug}, 'individual', ${slug + "@example.com"}, ${opts.country ?? "IE"}, ${opts.status ?? "approved"}, ${ownerId}) returning id`;
  await sql`insert into organiser_members (organiser_id, user_id, role) values (${o.id}, ${ownerId}, 'owner')`;
  if (opts.payments) {
    await sql`insert into payment_accounts (organiser_id, provider_account_id, transfers_status) values (${o.id}, ${"acct_test_" + slug}, 'active')`;
  }
  return o.id;
}

export async function createEvent(organiserId: string, opts: { capacity?: number | null; tickets?: { name: string; price: number; qty: number; admits?: number; max?: number }[]; startsInDays?: number; locationType?: string } = {}) {
  const slug = `ev-${Math.random().toString(36).slice(2, 10)}`;
  const start = new Date(Date.now() + (opts.startsInDays ?? 14) * 86400000);
  const end = new Date(start.getTime() + 4 * 3600000);
  const [e] = await sql<{ id: string }[]>`
    insert into events (organiser_id, slug, title, starts_at, ends_at, status, capacity, location_type, location_name, city, country, private_location_note)
    values (${organiserId}, ${slug}, ${"Event " + slug}, ${start}, ${end}, 'published', ${opts.capacity ?? null},
            ${opts.locationType ?? "private"}, 'Rooftop at Liam''s place', 'Dublin', 'IE', 'Address shared after booking') returning id`;
  const types: string[] = [];
  for (const [i, t] of (opts.tickets ?? [{ name: "General Admission", price: 2000, qty: 10 }]).entries()) {
    const [tt] = await sql<{ id: string }[]>`
      insert into ticket_types (event_id, name, price_cents, admits, max_per_order, sort, kind)
      values (${e.id}, ${t.name}, ${t.price}, ${t.admits ?? 1}, ${t.max ?? 10}, ${i}, ${t.price === 0 ? "free" : "general_admission"}) returning id`;
    await sql`insert into ticket_inventory (ticket_type_id, total) values (${tt.id}, ${t.qty})`;
    types.push(tt.id);
  }
  return { eventId: e.id, slug, ticketTypeIds: types };
}

export async function inventory(ticketTypeId: string) {
  const [r] = await sql<{ total: number; sold: number; held: number }[]>`select total, sold, held from ticket_inventory where ticket_type_id = ${ticketTypeId}`;
  return r;
}

export const uniq = () => Math.random().toString(36).slice(2);
