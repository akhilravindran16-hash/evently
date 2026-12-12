import "server-only";
import { sql } from "@/lib/db";

export interface AttendeeRow { ticket_id: string; code: string; status: string; holder_name: string; holder_email: string; type_name: string; checked_in_at: Date | null; booking_id: string; reference: string; booking_status: string; buyer_email: string; total_cents: number; currency: string; created_at: Date; event_title: string; event_id: string }

export async function listAttendees(organiserId: string, f: { eventId?: string | null; q?: string | null; limit?: number; offset?: number }) {
  const q = f.q?.trim();
  return sql<AttendeeRow[]>`
    select t.id as ticket_id, t.code, t.status, t.holder_name, t.holder_email, tt.name as type_name, t.checked_in_at, b.id as booking_id, b.reference, b.status as booking_status,
           b.email as buyer_email, b.total_cents, b.currency, b.created_at, e.title as event_title, e.id as event_id
    from tickets t join bookings b on b.id = t.booking_id join ticket_types tt on tt.id = t.ticket_type_id join events e on e.id = t.event_id
    where b.organiser_id = ${organiserId}
      ${f.eventId ? sql`and t.event_id = ${f.eventId}` : sql``}
      ${q ? sql`and (t.holder_name ilike ${"%" + q + "%"} or t.holder_email ilike ${"%" + q + "%"} or b.reference ilike ${"%" + q + "%"} or t.code ilike ${q + "%"})` : sql``}
    order by b.created_at desc, t.created_at
    limit ${f.limit ?? 200} offset ${f.offset ?? 0}`;
}
