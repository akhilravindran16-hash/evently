import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { BadgeCheck, CalendarDays, Globe } from "lucide-react";
import { sql } from "@/lib/db";
import { getViewer } from "@/lib/auth/session";
import { listEvents, savedEventIds } from "@/lib/queries/events";
import { EventCard } from "@/components/events/event-card";
import { BackButton } from "@/components/events/back-button";
import { EmptyState } from "@/components/ui/states";
import { SectionHeader } from "@/components/ui/card";

interface PublicOrganiser { id: string; name: string; slug: string; bio: string; logo_url: string | null; website: string | null; verified_at: Date | null; country: string; past_events: number }

async function load(slug: string) {
  const [o] = await sql<PublicOrganiser[]>`
    select o.id, o.name, o.slug, o.bio, o.logo_url, o.website, o.verified_at, o.country,
           (select count(*)::int from events e where e.organiser_id = o.id and e.status in ('published', 'completed') and e.ends_at < now()) as past_events
    from organisers o where o.slug = ${slug} and o.status = 'approved'`;
  return o ?? null;
}

export async function generateMetadata({ params }: PageProps<"/o/[slug]">): Promise<Metadata> {
  const o = await load((await params).slug);
  if (!o) return { title: "Organiser not found" };
  return { title: o.name, description: o.bio.slice(0, 160) || `Upcoming events from ${o.name} on TIVIO.ie.` };
}

export default async function OrganiserPublicPage({ params }: PageProps<"/o/[slug]">) {
  const o = await load((await params).slug);
  if (!o) notFound();
  const viewer = await getViewer();
  const [events, saved] = await Promise.all([listEvents({ organiserId: o.id, sort: "soonest", limit: 60 }), savedEventIds(viewer?.userId)]);
  const initials = o.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const site = o.website && /^https?:\/\//.test(o.website) ? o.website : null;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-5 md:px-10">
      <div className="pt-[calc(var(--safe-top)+12px)] md:hidden"><BackButton /></div>
      <header className="flex flex-col items-start gap-5 md:flex-row md:items-center md:pt-10">
        <div className="relative flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-full bg-raised text-2xl font-bold text-accent">
          {o.logo_url ? <Image src={o.logo_url} alt="" fill sizes="96px" className="object-cover" unoptimized={o.logo_url.endsWith(".svg")} /> : initials}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="flex items-center gap-2 text-[2rem] leading-tight font-bold tracking-[-0.03em]">
            {o.name}
            {o.verified_at ? <BadgeCheck className="size-6 shrink-0 text-accent" aria-label="Verified organiser" /> : null}
          </h1>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4" />{events.length} upcoming · {o.past_events} past</span>
            {site ? <a href={site} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 hover:text-fg"><Globe className="size-4" />{new URL(site).hostname.replace(/^www\./, "")}</a> : null}
          </div>
          {o.bio ? <p className="max-w-2xl text-[15px] leading-relaxed text-muted">{o.bio}</p> : null}
        </div>
      </header>

      <section className="flex flex-col gap-4">
        <SectionHeader title="Upcoming events" />
        {events.length === 0 ? (
          <EmptyState icon={<CalendarDays className="size-6" />} title="No upcoming events" body={`${o.name} has nothing on sale right now. Check back soon.`} />
        ) : (
          <div className="grid grid-cols-1 gap-5 xs:grid-cols-2 lg:grid-cols-3">
            {events.map((e, i) => <EventCard key={e.id} event={e} saved={saved.has(e.id)} priority={i < 3} className="w-full" />)}
          </div>
        )}
      </section>
    </div>
  );
}
