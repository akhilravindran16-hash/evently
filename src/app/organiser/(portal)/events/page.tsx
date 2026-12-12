import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { requireOrganiser } from "@/lib/auth/session";
import { eventStatusLabel, organiserEvents } from "@/lib/queries/organiser";
import { amount as money, shortDay } from "@/lib/format";
import { LinkTabs } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Events" };

export default async function OrganiserEventsPage({ searchParams }: PageProps<"/organiser/events">) {
  const { organiserId } = await requireOrganiser(["owner", "admin", "staff"]);
  const tab = ["upcoming", "draft", "past"].includes(String((await searchParams).tab)) ? String((await searchParams).tab) : "upcoming";
  const events = await organiserEvents(organiserId, { status: tab });
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-[28px] font-semibold tracking-tight">Events</h1>
        <LinkButton href="/organiser/events/new" className="rounded-xl"><CalendarPlus className="size-4" />Create event</LinkButton>
      </div>
      <LinkTabs className="max-w-md" active={tab} tabs={[{ key: "upcoming", label: "Upcoming", href: "/organiser/events" }, { key: "draft", label: "Drafts", href: "/organiser/events?tab=draft" }, { key: "past", label: "Past", href: "/organiser/events?tab=past" }]} />
      {events.length === 0 ? (
        <EmptyState title={tab === "draft" ? "No drafts" : tab === "past" ? "No past events" : "No upcoming events"} body="Events you create show up here." action={<LinkButton href="/organiser/events/new">Create event</LinkButton>} />
      ) : (
        <ul className="flex flex-col gap-2">
          {events.map((e) => {
            const s = eventStatusLabel(e);
            const pct = e.total ? Math.round((e.sold / e.total) * 100) : 0;
            return (
              <li key={e.id}>
                <Link href={e.status === "draft" ? `/organiser/events/${e.id}/edit` : `/organiser/events/${e.id}`} className="flex items-center gap-4 rounded-card bg-surface p-3 pr-5 hover:bg-raised">
                  <span className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl bg-raised">{e.cover_image_url ? <Image src={e.cover_image_url} alt="" fill sizes="96px" className="object-cover" unoptimized={e.cover_image_url.endsWith(".svg")} /> : null}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{e.title}</span>
                    <span className="block text-sm text-muted">{shortDay(e.starts_at, e.timezone)}{e.city ? ` · ${e.city}` : ""}</span>
                    <span className="mt-2 block h-1.5 max-w-48 overflow-hidden rounded-full bg-raised"><span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} /></span>
                  </span>
                  <span className="hidden text-right text-sm sm:block"><span className="block tabular-nums">{e.sold} / {e.total}</span><span className="block text-muted tabular-nums">{money(e.gross, e.currency)}</span></span>
                  <Badge tone={s.tone}>{s.label}</Badge>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
