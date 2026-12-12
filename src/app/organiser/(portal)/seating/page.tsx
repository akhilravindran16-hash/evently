import type { Metadata } from "next";
import Link from "next/link";
import { Armchair, ChevronRight, LayoutGrid, Users } from "lucide-react";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { listLayouts } from "@/lib/organiser/seating";
import { shortDay } from "@/lib/format";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Seating" };

const MODE = {
  general_admission: { label: "General admission", icon: Users },
  reserved: { label: "Reserved seating", icon: Armchair },
  tables: { label: "Tables", icon: Armchair },
  mixed: { label: "Mixed", icon: LayoutGrid },
} as const;

export default async function OrganiserSeatingPage() {
  const { organiserId } = await requireOrganiser(["owner", "admin", "staff"]);
  const [events, layouts] = await Promise.all([
    sql<{ id: string; title: string; starts_at: Date; timezone: string; seating_mode: keyof typeof MODE; seats: number; tables: number; standing: number }[]>`
      select e.id, e.title, e.starts_at, e.timezone, e.seating_mode,
        (select count(*) from seats s where s.event_id = e.id and s.status <> 'blocked')::int as seats,
        (select count(*) from tables t where t.event_id = e.id)::int as tables,
        (select coalesce(sum(capacity), 0) from seat_sections x where x.event_id = e.id and x.kind = 'standing')::int as standing
      from events e where e.organiser_id = ${organiserId} and e.ends_at >= now() and e.status not in ('cancelled', 'removed') order by e.starts_at`,
    listLayouts(organiserId),
  ]);
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      <div><h1 className="text-[28px] font-semibold tracking-tight">Seating</h1><p className="mt-1 max-w-2xl text-muted">General admission needs nothing here. Add a seat map for reserved seats, VIP sections, tables or a mix with standing areas.</p></div>
      {events.length === 0 ? <EmptyState title="No upcoming events" action={<LinkButton href="/organiser/events/new">Create event</LinkButton>} /> : (
        <ul className="flex flex-col gap-2">
          {events.map((e) => {
            const m = MODE[e.seating_mode] ?? MODE.general_admission;
            const parts = [e.seats && `${e.seats.toLocaleString("en-IE")} seats`, e.tables && `${e.tables} tables`, e.standing && `${e.standing.toLocaleString("en-IE")} standing`].filter(Boolean);
            return (
              <li key={e.id}>
                <Link href={`/organiser/events/${e.id}/seating`} className="flex items-center gap-4 rounded-card border border-edge bg-surface p-4 transition hover:border-white/25">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-raised"><m.icon className="size-5 text-accent" /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{e.title}</span><span className="block text-sm text-muted">{shortDay(e.starts_at, e.timezone)} · {m.label}{parts.length ? ` · ${parts.join(", ")}` : ""}</span></span>
                  <ChevronRight className="size-5 text-muted" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Saved layouts</h2>
        {layouts.length === 0 ? <p className="text-sm text-muted">Save a seat map as a layout from any event&apos;s seating page to reuse it for the next show at the same venue.</p> : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {layouts.map((l) => <li key={l.id} className="rounded-card border border-edge bg-surface p-4"><p className="font-medium">{l.name}</p><p className="text-sm text-muted">{l.capacity.toLocaleString("en-IE")} places · {l.layout.sections.length} section{l.layout.sections.length === 1 ? "" : "s"}</p></li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
