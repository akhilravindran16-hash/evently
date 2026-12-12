import type { Metadata } from "next";
import { Download, Search } from "lucide-react";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { listAttendees, type AttendeeRow } from "@/lib/queries/attendees";
import { amount, formatEventDate } from "@/lib/format";
import { LinkTabs } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { RefundBookingButton, RefundRequestActions } from "@/components/organiser/attendee-forms";
import { resendTicketsAction } from "@/app/actions/attendees";

export const metadata: Metadata = { title: "Attendees" };

const tone = (s: string) => (s === "checked_in" ? "accent" : s === "valid" ? "success" : "danger") as "accent" | "success" | "danger";

export default async function AttendeesPage({ searchParams }: PageProps<"/organiser/attendees">) {
  const { organiserId, role } = await requireOrganiser(["owner", "admin", "staff"]);
  const sp = await searchParams;
  const tab = sp.tab === "refunds" ? "refunds" : "attendees";
  const eventId = typeof sp.event === "string" && /^[0-9a-f-]{36}$/i.test(sp.event) ? sp.event : null;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const events = await sql<{ id: string; title: string; starts_at: Date; timezone: string }[]>`select id, title, starts_at, timezone from events where organiser_id = ${organiserId} and status <> 'draft' order by starts_at desc`;
  const [{ pending }] = await sql<{ pending: number }[]>`select count(*)::int as pending from refunds r join bookings b on b.id = r.booking_id where b.organiser_id = ${organiserId} and r.status = 'requested'`;
  const qs = (o: Record<string, string | null>) => { const u = new URLSearchParams(); Object.entries({ event: eventId, q: q || null, ...o }).forEach(([k, v]) => v && u.set(k, v)); const s = u.toString(); return s ? `?${s}` : ""; };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[28px] font-semibold tracking-tight">Attendees</h1>
        <a href={`/api/organiser/attendees${eventId ? `?event=${eventId}` : ""}`} className="flex h-10 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-medium hover:bg-raised"><Download className="size-4" />Export CSV</a>
      </div>
      <LinkTabs className="max-w-md" active={tab} tabs={[{ key: "attendees", label: "Guest list", href: `/organiser/attendees${qs({})}` }, { key: "refunds", label: "Refund requests", href: `/organiser/attendees${qs({ tab: "refunds" })}`, count: pending || undefined }]} />
      {tab === "attendees" ? <GuestList organiserId={organiserId} role={role} events={events} eventId={eventId} q={q} /> : <RefundRequests organiserId={organiserId} canDecide={role !== "staff"} />}
    </div>
  );
}

async function GuestList({ organiserId, role, events, eventId, q }: { organiserId: string; role: string; events: { id: string; title: string; starts_at: Date; timezone: string }[]; eventId: string | null; q: string }) {
  const rows = await listAttendees(organiserId, { eventId, q });
  const byBooking = new Map<string, AttendeeRow[]>();
  rows.forEach((r) => byBooking.set(r.booking_id, [...(byBooking.get(r.booking_id) ?? []), r]));
  const checked = rows.filter((r) => r.status === "checked_in").length, valid = rows.filter((r) => r.status === "valid").length;
  return (
    <>
      <form className="flex flex-wrap gap-3">
        <select name="event" defaultValue={eventId ?? ""} className="h-11 rounded-xl border border-white/10 bg-surface px-3 text-sm">
          <option value="">All events</option>{events.map((e) => <option key={e.id} value={e.id}>{e.title} · {formatEventDate(e.starts_at, e.timezone, { withTime: false })}</option>)}
        </select>
        <label className="relative flex-1"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" /><input name="q" defaultValue={q} placeholder="Name, email, booking ref or ticket code" className="h-11 w-full min-w-56 rounded-xl border border-white/10 bg-surface pr-3 pl-9 text-sm" /></label>
        <button className="h-11 rounded-xl bg-raised px-5 text-sm font-medium">Search</button>
      </form>
      <p className="text-sm text-muted">{rows.length} tickets · {checked} checked in · {valid} still to arrive</p>
      {rows.length === 0 ? <EmptyState title="No attendees yet" body="Bookings show up here as soon as they're confirmed." /> : (
        <div className="overflow-x-auto rounded-card bg-surface">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="text-muted"><tr className="border-b border-white/8"><th className="p-4 font-normal">Guest</th><th className="font-normal">Ticket</th><th className="font-normal">Status</th><th className="font-normal">Booking</th><th className="font-normal">Paid</th><th className="pr-4 text-right font-normal">Actions</th></tr></thead>
            <tbody>
              {[...byBooking.values()].map((ts) => ts.map((r, i) => (
                <tr key={r.ticket_id} className={i === ts.length - 1 ? "border-b border-white/5 last:border-0" : ""}>
                  <td className="p-4"><span className="block font-medium">{r.holder_name}</span><span className="text-muted">{r.holder_email}</span></td>
                  <td><span className="block">{r.type_name}</span><span className="font-mono text-xs text-muted">{r.code}</span></td>
                  <td><Badge tone={tone(r.status)} className="capitalize">{r.status.replace("_", " ")}</Badge></td>
                  <td>{i === 0 ? <><span className="block font-mono text-xs">{r.reference}</span>{!eventId ? <span className="text-xs text-muted">{r.event_title}</span> : null}</> : null}</td>
                  <td className="tabular-nums">{i === 0 ? amount(r.total_cents, r.currency) : null}</td>
                  <td className="pr-4 text-right">{i === 0 ? (
                    <span className="inline-flex gap-4">
                      <form action={resendTicketsAction}><input type="hidden" name="bookingId" value={r.booking_id} /><button className="text-sm text-muted hover:text-fg">Resend</button></form>
                      {role !== "staff" && ts.some((t) => t.status === "valid") ? <RefundBookingButton bookingId={r.booking_id} reference={r.reference} tickets={ts.filter((t) => t.status === "valid").map((t) => ({ id: t.ticket_id, label: `${t.type_name} · ${t.holder_name}` }))} /> : null}
                    </span>) : null}</td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

async function RefundRequests({ organiserId, canDecide }: { organiserId: string; canDecide: boolean }) {
  const rows = await sql<{ id: string; reason: string; created_at: Date; reference: string; full_name: string; email: string; total_cents: number; currency: string; title: string; refund_policy: string; starts_at: Date }[]>`
    select r.id, r.reason, r.created_at, b.reference, b.full_name, b.email, b.total_cents, b.currency, e.title, e.refund_policy, e.starts_at
    from refunds r join bookings b on b.id = r.booking_id join events e on e.id = b.event_id
    where b.organiser_id = ${organiserId} and r.status = 'requested' order by r.created_at`;
  if (!rows.length) return <EmptyState title="No refund requests" body="When buyers ask for a refund, you can approve or decline it here." />;
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-col gap-3 rounded-card bg-surface p-5 md:flex-row md:items-start md:justify-between">
          <div className="flex flex-col gap-1">
            <p className="font-medium">{r.full_name} <span className="text-muted">· {r.email}</span></p>
            <p className="text-sm text-muted">{r.title} · <span className="font-mono">{r.reference}</span> · {amount(r.total_cents, r.currency)}</p>
            <p className="mt-1 text-sm">&ldquo;{r.reason}&rdquo;</p>
          </div>
          {canDecide ? <div className="md:w-80"><RefundRequestActions refundId={r.id} /></div> : <p className="text-sm text-muted">An owner or admin decides.</p>}
        </li>
      ))}
    </ul>
  );
}
