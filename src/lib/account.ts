import "server-only";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { UserError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { supabaseAdmin } from "@/lib/supabase/server";

/** GDPR access request: everything we hold about the user, minus secrets (QR secrets, token hashes). */
export async function exportAccount(userId: string) {
  const [profile] = await sql`select id, email, full_name, phone, city, country, marketing_consent, analytics_consent, push_consent, notify_email, created_at from profiles where id = ${userId}`;
  const bookings = await sql`
    select b.reference, b.status, b.email, b.full_name, b.phone, b.currency, b.subtotal_cents, b.discount_cents, b.customer_fee_cents, b.total_cents, b.refunded_cents,
           b.created_at, e.title as event, e.starts_at
    from bookings b join events e on e.id = b.event_id where b.user_id = ${userId} order by b.created_at`;
  const tickets = await sql`
    select t.code, t.status, t.holder_name, t.holder_email, tt.name as ticket_type, e.title as event, t.checked_in_at, t.created_at
    from tickets t join ticket_types tt on tt.id = t.ticket_type_id join events e on e.id = t.event_id where t.owner_user_id = ${userId}`;
  const saved = await sql`select e.title, s.created_at from saved_events s join events e on e.id = s.event_id where s.user_id = ${userId}`;
  const consents = await sql`select kind, granted, created_at from consent_records where user_id = ${userId} order by created_at`;
  const notifications = await sql`select type, title, body, created_at, read_at from notifications where user_id = ${userId} order by created_at`;
  const waitlists = await sql`select e.title, w.status, w.created_at from waitlists w join events e on e.id = w.event_id where w.user_id = ${userId}`;
  return { exportedAt: new Date().toISOString(), profile, bookings, tickets, saved, consents, notifications, waitlists };
}

/**
 * GDPR erasure. Personal data is removed or anonymised. Booking amounts are kept
 * without identity, because tax and accounting law requires financial records.
 */
export async function deleteAccount(userId: string) {
  const [owner] = await sql`select 1 from organiser_members m join organisers o on o.id = m.organiser_id
    where m.user_id = ${userId} and m.role = 'owner' and o.status in ('approved', 'pending')`;
  if (owner) throw new UserError("You own an organiser account. Transfer ownership or close it before deleting your account.", "organiser_owner", 409);
  const [upcoming] = await sql`select 1 from tickets t join events e on e.id = t.event_id where t.owner_user_id = ${userId} and t.status = 'valid' and e.ends_at > now()`;
  if (upcoming) throw new UserError("You have tickets for upcoming events. Transfer them or wait until the events have passed.", "upcoming_tickets", 409);

  const anonEmail = `deleted+${userId.slice(0, 8)}@invalid.evently`;
  await sql.begin(async (tx) => {
    await tx`update bookings set user_id = null, email = ${anonEmail}, full_name = 'Deleted user', phone = null, guest_token_hash = null where user_id = ${userId}`;
    await tx`update tickets set owner_user_id = null, holder_email = ${anonEmail}, holder_name = 'Deleted user' where owner_user_id = ${userId}`;
    await tx`delete from saved_events where user_id = ${userId}`;
    await tx`delete from push_subscriptions where user_id = ${userId}`;
    await tx`delete from notifications where user_id = ${userId}`;
    await tx`delete from waitlists where user_id = ${userId}`;
    await tx`update analytics_events set user_id = null where user_id = ${userId}`;
    await tx`delete from organiser_members where user_id = ${userId}`;
    await tx`update profiles set email = ${anonEmail}, full_name = null, avatar_url = null, phone = null, city = null, marketing_consent = false,
      analytics_consent = false, push_consent = false, deleted_at = now() where id = ${userId}`;
    await audit(tx, { actorId: null, action: "account.deleted", entityType: "user", entityId: userId });
  });
  if (env.supabase.serviceRoleKey) {
    const { error } = await supabaseAdmin().auth.admin.deleteUser(userId);
    if (error) throw new Error(`Supabase deleteUser failed: ${error.message}`);
  } else {
    await sql`delete from auth.users where id = ${userId}`;
  }
}
