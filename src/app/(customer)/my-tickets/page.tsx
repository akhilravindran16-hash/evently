import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Ticket } from "lucide-react";
import { sql } from "@/lib/db";
import { requireViewer } from "@/lib/auth/session";
import { PageHeader } from "@/components/site/page-header";
import { LinkTabs } from "@/components/ui/tabs";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { formatEventDate } from "@/lib/format";
import { ticketViewSelect, type TicketView } from "@/lib/tickets/access";
import { BookingTicketCard } from "@/components/tickets/booking-ticket-card";
import { BackButton } from "@/components/events/back-button";

export const metadata: Metadata = { title: "My tickets" };

interface Row { booking_id: string; reference: string; status: string; title: string; slug: string; cover_image_url: string | null; starts_at: Date; timezone: string; place: string | null; tickets: number; first_ticket: string | null; type_names: string }

export default async function MyTicketsPage({ searchParams }: PageProps<"/my-tickets">) {
  const v = await requireViewer("/my-tickets");
  const tab = (await searchParams).tab === "past" ? "past" : "upcoming";
  const rows = await sql<Row[]>`
    select b.id as booking_id, b.reference, b.status, e.title, e.slug, e.cover_image_url, e.starts_at, e.timezone,
           case when e.location_type = 'online' then 'Online' else coalesce(e.location_name, e.city) end as place,
           count(t.id) filter (where t.status in ('valid', 'checked_in'))::int as tickets,
           (array_agg(t.id order by t.created_at) filter (where t.status in ('valid', 'checked_in', 'refunded', 'cancelled')))[1] as first_ticket,
           string_agg(distinct tt.name, ', ') as type_names
    from bookings b join events e on e.id = b.event_id
    left join tickets t on t.booking_id = b.id and (t.owner_user_id = ${v.userId} or t.holder_email = ${v.email})
    left join ticket_types tt on tt.id = t.ticket_type_id
    where (b.user_id = ${v.userId} or b.email = ${v.email} or exists (select 1 from tickets x where x.booking_id = b.id and x.owner_user_id = ${v.userId}))
      and b.status in ('confirmed', 'partially_refunded', 'refunded', 'cancelled')
      and ${tab === "upcoming" ? sql`e.ends_at >= now()` : sql`e.ends_at < now()`}
    group by b.id, e.id
    order by e.starts_at ${tab === "upcoming" ? sql`asc` : sql`desc`}`;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-5 md:px-10">
      <div className="hidden md:block"><PageHeader title="My tickets" /></div>
      <header className="relative -mb-1 flex h-11 items-center justify-center pt-[var(--safe-top)] mt-3 md:hidden">
        <BackButton className="absolute left-0 bg-transparent backdrop-blur-none" />
        <h1 className="text-[22px] font-bold tracking-tight">My Tickets</h1>
      </header>
      <LinkTabs className="p-1 [&>a]:h-9 [&>a]:text-[14px] [&>a[aria-current=page]]:bg-white md:p-1.5 md:[&>a]:h-11" active={tab} tabs={[{ key: "upcoming", label: "Upcoming", href: "/my-tickets" }, { key: "past", label: "Past", href: "/my-tickets?tab=past" }]} />
      {tab === "upcoming" && rows.length > 0 ? <UpcomingCards bookingIds={rows.map((r) => r.booking_id)} userId={v.userId} email={v.email} /> : null}
      {tab === "upcoming" && rows.length > 0 ? null : rows.length === 0 ? (
        <EmptyState icon={<Ticket className="size-6" />} title={tab === "upcoming" ? "No upcoming tickets" : "No past events yet"} body={tab === "upcoming" ? "When you book, your tickets appear here, ready to scan." : "Events you've been to will show up here."} action={<LinkButton href="/">Discover events</LinkButton>} />
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map((r) => (
            <li key={r.booking_id}>
              <Link href={r.first_ticket ? `/my-tickets/${r.first_ticket}` : `/booking/confirmation?ref=${r.reference}`} className="flex gap-4 rounded-card bg-surface p-3 pr-5 transition hover:bg-raised">
                <div className="relative size-24 shrink-0 overflow-hidden rounded-2xl bg-raised">
                  {r.cover_image_url ? <Image src={r.cover_image_url} alt="" fill sizes="96px" className="object-cover" unoptimized={r.cover_image_url.endsWith(".svg")} /> : null}
                </div>
                <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
                  <p className="truncate font-semibold">{r.title}</p>
                  <p className="text-sm text-muted">{formatEventDate(r.starts_at, r.timezone)}</p>
                  <p className="truncate text-sm text-faint">{r.place}</p>
                  <div className="flex items-center gap-2">
                    <span className="text-sm">{r.tickets} × {r.type_names}</span>
                    {r.status === "refunded" || r.status === "cancelled" ? <Badge tone="danger">{r.status === "refunded" ? "Refunded" : "Cancelled"}</Badge> : r.status === "partially_refunded" ? <Badge tone="warning">Partly refunded</Badge> : null}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

async function UpcomingCards({ bookingIds, userId, email }: { bookingIds: string[]; userId: string; email: string }) {
  const tickets = await sql<TicketView[]>`${ticketViewSelect}
    where t.booking_id in ${sql(bookingIds)} and (t.owner_user_id = ${userId} or t.holder_email = ${email}) and t.status in ('valid', 'checked_in')
    order by e.starts_at, t.created_at`;
  const byBooking = new Map<string, TicketView[]>();
  tickets.forEach((t) => byBooking.set(t.booking_id, [...(byBooking.get(t.booking_id) ?? []), t]));
  return (
    <div className="flex flex-col gap-5">
      {[...byBooking.values()].map((ts) => <BookingTicketCard key={ts[0].booking_id} tickets={ts} />)}
    </div>
  );
}
