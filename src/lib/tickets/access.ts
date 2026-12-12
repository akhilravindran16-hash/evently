import "server-only";
import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { guestLinkSig, safeEqual, sha256 } from "@/lib/security/crypto";

export interface BookingAccess {
  id: string;
  reference: string;
  status: string;
  user_id: string | null;
  email: string;
  full_name: string;
  event_id: string;
  total_cents: number;
  currency: string;
  customer_fee_cents: number;
  discount_cents: number;
  subtotal_cents: number;
  refunded_cents: number;
  created_at: Date;
  guest_token_hash: string | null;
}

/**
 * Who may open a booking: its owner, or a guest holding the token from their
 * checkout (cookie or link) or the signed link from their email.
 */
export async function loadBookingForViewer(reference: string, proof: { t?: string | null; sig?: string | null }) {
  const [b] = await sql<BookingAccess[]>`
    select id, reference, status, user_id, email, full_name, event_id, total_cents, currency, customer_fee_cents, discount_cents, subtotal_cents,
           refunded_cents, created_at, guest_token_hash
    from bookings where reference = ${reference.toUpperCase()}`;
  if (!b) return null;
  const s = await getSession();
  if (s && (b.user_id === s.userId || b.email.toLowerCase() === s.email.toLowerCase())) return { booking: b, via: "owner" as const };
  const cookieToken = (await cookies()).get(`ev_g_${b.reference}`)?.value;
  const token = proof.t ?? cookieToken;
  if (token && b.guest_token_hash && safeEqual(sha256(token), b.guest_token_hash)) return { booking: b, via: "guest" as const };
  if (proof.sig && safeEqual(proof.sig, guestLinkSig(b.reference))) return { booking: b, via: "guest" as const };
  return { booking: null, needsAuth: true as const };
}

export interface TicketView {
  id: string;
  code: string;
  qr_secret: string;
  status: string;
  holder_name: string;
  holder_email: string;
  type_name: string;
  admits: number;
  checked_in_at: Date | null;
  seat: string | null;
  booking_reference: string;
  booking_id: string;
  event_id: string;
  title: string;
  slug: string;
  cover_image_url: string | null;
  starts_at: Date;
  ends_at: Date;
  timezone: string;
  location_type: string;
  location_name: string | null;
  address_line: string | null;
  city: string | null;
  online_url: string | null;
  private_location_note: string | null;
  meeting_point_note: string | null;
  transfers_enabled: boolean;
  owner_user_id: string | null;
}

export const ticketViewSelect = sql`
  select t.id, t.code, t.qr_secret, t.status, t.holder_name, t.holder_email, tt.name as type_name, tt.admits, t.checked_in_at,
         case when s.id is not null then 'Row ' || s.row_label || ', Seat ' || s.seat_number when tb.id is not null then 'Table ' || tb.label end as seat,
         b.reference as booking_reference, b.id as booking_id, e.id as event_id, e.title, e.slug, e.cover_image_url, e.starts_at, e.ends_at, e.timezone,
         e.location_type, e.location_name, e.address_line, e.city, e.online_url, e.private_location_note, e.meeting_point_note, e.transfers_enabled, t.owner_user_id
  from tickets t join ticket_types tt on tt.id = t.ticket_type_id join bookings b on b.id = t.booking_id join events e on e.id = t.event_id
  left join seats s on s.id = t.seat_id left join tables tb on tb.id = t.table_id`;
