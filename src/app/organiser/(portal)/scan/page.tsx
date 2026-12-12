import type { Metadata } from "next";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { formatEventDate } from "@/lib/format";
import { Scanner } from "@/components/organiser/scanner";
import { EmptyState } from "@/components/ui/states";

export const metadata: Metadata = { title: "Scan tickets" };

export default async function ScanPage({ searchParams }: PageProps<"/organiser/scan">) {
  const { organiserId } = await requireOrganiser(["owner", "admin", "staff", "scanner"]);
  const events = await sql<{ id: string; title: string; starts_at: Date; timezone: string }[]>`
    select id, title, starts_at, timezone from events where organiser_id = ${organiserId} and status = 'published'
      and ends_at > now() - interval '12 hours' and starts_at < now() + interval '7 days' order by starts_at`;
  const wanted = (await searchParams).event;
  const current = events.find((e) => e.id === wanted) ?? events[0];
  if (!current) return <div className="mx-auto max-w-xl"><EmptyState title="Nothing to scan right now" body="Events appear here from a week before they start until 12 hours after they end." /></div>;
  const [counts] = await sql<{ inside: number; total: number }[]>`select count(*) filter (where status = 'checked_in')::int as inside, count(*) filter (where status in ('valid','checked_in'))::int as total from tickets where event_id = ${current.id}`;
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <h1 className="text-[28px] font-semibold tracking-tight">Scan tickets</h1>
      {events.length > 1 ? (
        <form className="flex gap-2">
          <select name="event" defaultValue={current.id} className="h-11 flex-1 rounded-xl border border-white/10 bg-surface px-3 text-sm">{events.map((e) => <option key={e.id} value={e.id}>{e.title} · {formatEventDate(e.starts_at, e.timezone)}</option>)}</select>
          <button className="h-11 rounded-xl bg-raised px-4 text-sm font-medium">Switch</button>
        </form>
      ) : <p className="text-muted">{current.title} · {formatEventDate(current.starts_at, current.timezone)}</p>}
      <Scanner key={current.id} eventId={current.id} initialCounts={counts} />
    </div>
  );
}
