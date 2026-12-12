import "server-only";
import { sql } from "@/lib/db";
import { parseQrPayload, verifyQrSignature } from "./qr";

export type CheckInResult =
  | { result: "accepted"; ticket: TicketSummary }
  | { result: "duplicate"; ticket: TicketSummary; checkedInAt: Date }
  | { result: "wrong_event"; ticket?: TicketSummary }
  | { result: "not_valid"; ticket: TicketSummary; status: string }
  | { result: "invalid" };

interface TicketSummary {
  id: string;
  code: string;
  holderName: string;
  ticketType: string;
  admits: number;
  seat: string | null;
}

/**
 * Validate and check in a ticket for an event. Accepts a QR payload or the
 * printed ticket code. The update is conditional on status = 'valid', so two
 * scanners racing on the same ticket get exactly one acceptance.
 * Caller must have verified the scanner may check in for this event.
 */
export async function checkInTicket(opts: { eventId: string; scannedBy: string; input: string; device?: string }): Promise<CheckInResult> {
  const raw = opts.input.trim();
  const parsed = parseQrPayload(raw);
  const rows = parsed
    ? await sql<Row[]>`${base()} where t.id = ${parsed.ticketId}`
    : /^[A-Z0-9]{10}$/i.test(raw)
      ? await sql<Row[]>`${base()} where t.code = ${raw.toUpperCase()}`
      : [];
  const t = rows[0];

  if (!t || (parsed && !verifyQrSignature(t.id, t.qr_secret, parsed.signature))) {
    await log(opts, null, "invalid", "unrecognised code");
    return { result: "invalid" };
  }
  const summary: TicketSummary = { id: t.id, code: t.code, holderName: t.holder_name, ticketType: t.type_name, admits: t.admits, seat: t.seat };
  if (t.event_id !== opts.eventId) {
    await log(opts, t.id, "wrong_event", null);
    return { result: "wrong_event", ticket: summary };
  }

  const updated = await sql<{ checked_in_at: Date }[]>`
    update tickets set status = 'checked_in', checked_in_at = now(), checked_in_by = ${opts.scannedBy}
    where id = ${t.id} and status = 'valid' returning checked_in_at`;
  if (updated.length === 1) {
    await log(opts, t.id, "accepted", null);
    return { result: "accepted", ticket: summary };
  }
  const [now] = await sql<{ status: string; checked_in_at: Date | null }[]>`select status, checked_in_at from tickets where id = ${t.id}`;
  if (now.status === "checked_in" && now.checked_in_at) {
    await log(opts, t.id, "duplicate", `first scanned ${now.checked_in_at.toISOString()}`);
    return { result: "duplicate", ticket: summary, checkedInAt: now.checked_in_at };
  }
  await log(opts, t.id, "not_valid", now.status);
  return { result: "not_valid", ticket: summary, status: now.status };
}

interface Row {
  id: string;
  event_id: string;
  code: string;
  qr_secret: string;
  holder_name: string;
  type_name: string;
  admits: number;
  seat: string | null;
}

function base() {
  return sql`
    select t.id, t.event_id, t.code, t.qr_secret, t.holder_name, tt.name as type_name, tt.admits,
           case when s.id is not null then 'Row ' || s.row_label || ', Seat ' || s.seat_number when tb.id is not null then 'Table ' || tb.label end as seat
    from tickets t join ticket_types tt on tt.id = t.ticket_type_id
    left join seats s on s.id = t.seat_id left join tables tb on tb.id = t.table_id`;
}

async function log(opts: { eventId: string; scannedBy: string; device?: string }, ticketId: string | null, result: string, detail: string | null) {
  await sql`insert into check_ins (ticket_id, event_id, scanned_by, result, detail, device)
            values (${ticketId}, ${opts.eventId}, ${opts.scannedBy}, ${result}, ${detail}, ${opts.device ?? null})`;
}
