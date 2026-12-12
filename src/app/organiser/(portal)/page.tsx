import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import { requireOrganiser } from "@/lib/auth/session";
import { delta, eventStatusLabel, organiserDashboard, organiserEvents } from "@/lib/queries/organiser";
import { amount as money, shortDay } from "@/lib/format";
import { AreaChart } from "@/components/charts/area-chart";
import { RangeSelect } from "@/components/portal/range-select";
import { parseRange, RANGES } from "@/lib/ranges";
import { Badge } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Organiser" };

function cumulative(series: { d: Date; gross: number }[]) {
  let total = 0;
  return series.map((p) => ({ d: p.d, total: (total += p.gross) }));
}

function greeting(tz = "Europe/Dublin") {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: tz }).format(new Date()));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default async function OrganiserHome({ searchParams }: PageProps<"/organiser">) {
  const { viewer, organiserId, role } = await requireOrganiser(["owner", "admin", "staff", "scanner"]);
  if (role === "scanner") redirect("/organiser/scan");
  const range = parseRange((await searchParams).range);
  const days = Number(range);
  const [{ current, previous, series }, events] = await Promise.all([organiserDashboard(organiserId, days), organiserEvents(organiserId, { status: "upcoming", limit: 6 })]);
  const first = (viewer.fullName ?? viewer.email).split(/[\s@]/)[0];
  const stats = [
    { label: "Tickets sold", value: current.tickets.toLocaleString("en-IE"), d: delta(current.tickets, previous.tickets) },
    { label: "Gross sales", value: money(current.gross, "EUR"), d: delta(current.gross, previous.gross) },
    { label: "Your earnings", value: money(current.earnings, "EUR"), d: delta(current.earnings, previous.earnings) },
  ];
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight">{greeting()}, {first} 👋</h1>
          <p className="mt-1 text-muted">Here&apos;s what&apos;s happening with your events.</p>
        </div>
        <RangeSelect value={range} />
      </header>
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-white/8 bg-surface p-5">
            <p className="text-sm text-fg/80">{s.label}</p>
            <div className="mt-3 flex items-end justify-between gap-2">
              <p className="text-[28px] leading-none font-semibold tracking-tight">{s.value}</p>
              {s.d ? <span className={s.d.startsWith("-") ? "text-sm font-medium text-danger" : "text-sm font-medium text-success"}>{s.d}</span> : null}
            </div>
          </div>
        ))}
      </section>
      <section aria-label="Gross sales over time">
        <AreaChart label={`Gross sales to date, ${RANGES[range].toLowerCase()}`} data={cumulative(series).map((p) => ({ label: `${shortDay(p.d, "Europe/Dublin")} · total so far`, value: p.total }))} format={{ currency: "EUR" }} />
      </section>
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-semibold tracking-tight">Your events</h2>
          <LinkButton href="/organiser/events/new" className="rounded-xl"><CalendarPlus className="size-4" />Create event</LinkButton>
        </div>
        {events.length === 0 ? (
          <EmptyState title="No upcoming events" body="Create your first event in a few minutes. You can save it as a draft and publish when you're ready." action={<LinkButton href="/organiser/events/new">Create event</LinkButton>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left">
              <thead className="text-sm text-muted"><tr className="border-b border-white/8"><th className="py-3 font-normal">Event</th><th className="font-normal">Tickets</th><th className="font-normal">Gross</th><th className="font-normal">Status</th></tr></thead>
              <tbody>
                {events.map((e) => {
                  const s = eventStatusLabel(e);
                  return (
                    <tr key={e.id} className="border-b border-white/5 last:border-0">
                      <td className="py-3">
                        <Link href={`/organiser/events/${e.id}`} className="flex items-center gap-4">
                          <span className="relative h-12 w-[72px] shrink-0 overflow-hidden rounded-lg bg-raised">{e.cover_image_url ? <Image src={e.cover_image_url} alt="" fill sizes="72px" className="object-cover" unoptimized={e.cover_image_url.endsWith(".svg")} /> : null}</span>
                          <span><span className="block font-medium">{e.title}</span><span className="block text-sm text-muted">{shortDay(e.starts_at, e.timezone)}{e.city ? ` · ${e.city}` : ""}</span></span>
                        </Link>
                      </td>
                      <td className="tabular-nums">{e.sold} / {e.total}</td>
                      <td className="tabular-nums">{money(e.gross, e.currency)}</td>
                      <td><Badge tone={s.tone}>{s.label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
