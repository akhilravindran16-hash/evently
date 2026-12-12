import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Bell, Briefcase, ChevronRight, Heart, HelpCircle, LogOut, Settings, Shield, Ticket } from "lucide-react";
import { sql } from "@/lib/db";
import { hasAdminRole, requireViewer } from "@/lib/auth/session";
import { PageHeader } from "@/components/site/page-header";
import { signOut } from "@/app/actions/auth";

export const metadata: Metadata = { title: "Profile" };

function Row({ href, icon, label, hint }: { href: string; icon: ReactNode; label: string; hint?: ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-4 px-4 py-4 hover:bg-raised">
      <span className="flex size-9 items-center justify-center rounded-full bg-raised text-fg">{icon}</span>
      <span className="flex-1 font-medium">{label}</span>
      {hint ? <span className="text-sm text-muted">{hint}</span> : null}
      <ChevronRight className="size-5 text-muted" />
    </Link>
  );
}

export default async function ProfilePage() {
  const v = await requireViewer("/profile");
  const [c] = await sql<{ upcoming: number; saved: number; unread: number; attended: number }[]>`
    select (select count(distinct t.event_id) from tickets t join events e on e.id = t.event_id where (t.owner_user_id = ${v.userId} or t.holder_email = ${v.email}) and t.status = 'valid' and e.ends_at > now())::int as upcoming,
           (select count(*) from saved_events where user_id = ${v.userId})::int as saved,
           (select count(*) from notifications where user_id = ${v.userId} and audience = 'customer' and read_at is null)::int as unread,
           (select count(distinct t.event_id) from tickets t where t.owner_user_id = ${v.userId} and t.status = 'checked_in')::int as attended`;
  const name = v.fullName || v.email.split("@")[0];
  const initials = name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-5 pb-10 md:px-10">
      <PageHeader title="Profile" />
      <section className="flex items-center gap-4">
        <div className="flex size-16 items-center justify-center rounded-full bg-accent text-xl font-bold text-ink">{initials}</div>
        <div className="min-w-0">
          <p className="truncate text-xl font-semibold">{name}</p>
          <p className="truncate text-muted">{v.email}</p>
        </div>
      </section>
      <section className="grid grid-cols-3 gap-3 text-center">
        {[["Upcoming", c.upcoming], ["Saved", c.saved], ["Attended", c.attended]].map(([l, n]) => (
          <div key={l} className="rounded-card bg-surface py-4"><p className="text-2xl font-semibold">{n}</p><p className="text-sm text-muted">{l}</p></div>
        ))}
      </section>
      <nav className="divide-y divide-line overflow-hidden rounded-card bg-surface">
        <Row href="/my-tickets" icon={<Ticket className="size-4" />} label="My tickets" />
        <Row href="/saved" icon={<Heart className="size-4" />} label="Saved events" />
        <Row href="/notifications" icon={<Bell className="size-4" />} label="Notifications" hint={c.unread ? <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-ink">{c.unread}</span> : null} />
        <Row href="/profile/settings" icon={<Settings className="size-4" />} label="Account & privacy" />
      </nav>
      <nav className="divide-y divide-line overflow-hidden rounded-card bg-surface">
        {v.memberships.length ? <Row href="/organiser" icon={<Briefcase className="size-4" />} label="Organiser portal" hint={v.memberships[0].name} />
          : <Row href="/organiser/register" icon={<Briefcase className="size-4" />} label="Host an event" hint="Free to start" />}
        {hasAdminRole(v) ? <Row href="/admin" icon={<Shield className="size-4" />} label="Admin" /> : null}
        <Row href="/legal/refunds" icon={<HelpCircle className="size-4" />} label="Help & refunds" />
      </nav>
      <form action={signOut}>
        <button className="flex w-full items-center justify-center gap-2 rounded-card bg-surface py-4 font-medium text-danger hover:bg-raised"><LogOut className="size-4" />Log out</button>
      </form>
    </div>
  );
}
