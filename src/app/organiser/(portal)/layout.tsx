import Link from "next/link";
import { ArrowRight, Bell } from "lucide-react";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { PortalShell, type NavItem } from "@/components/portal/shell";
import { Notice } from "@/components/ui/states";

const nav: NavItem[] = [
  { href: "/organiser", label: "Overview", icon: "overview", exact: true },
  { href: "/organiser/events", label: "Events", icon: "events" },
  { href: "/organiser/events/new", label: "Create event", icon: "create" },
  { href: "/organiser/tickets", label: "Tickets", icon: "tickets" },
  { href: "/organiser/attendees", label: "Attendees", icon: "attendees" },
  { href: "/organiser/seating", label: "Seating", icon: "seating" },
  { href: "/organiser/sales", label: "Sales", icon: "sales" },
  { href: "/organiser/finance", label: "Payouts", icon: "payouts" },
  { href: "/organiser/analytics", label: "Analytics", icon: "analytics" },
  { href: "/organiser/team", label: "Team", icon: "team" },
  { href: "/organiser/settings", label: "Settings", icon: "settings" },
];

// Phone bottom tabs, as in the app. Everything else is under the avatar menu.
const tabs: NavItem[] = [
  { href: "/organiser", label: "Overview", icon: "home", exact: true },
  { href: "/organiser/events", label: "Events", icon: "events" },
  { href: "/organiser/sales", label: "Sales", icon: "analytics" },
  { href: "/organiser/settings", label: "Settings", icon: "settings" },
];

export default async function OrganiserLayout({ children }: LayoutProps<"/organiser">) {
  const { organiserId, role } = await requireOrganiser(["owner", "admin", "staff", "scanner"]);
  const [o] = await sql<{ status: string; status_reason: string | null; plan_code: string | null; unread: number }[]>`
    select o.status, o.status_reason, p.code as plan_code,
      (select count(*) from notifications n where n.organiser_id = o.id and n.audience = 'organiser' and n.read_at is null)::int as unread
    from organisers o left join subscription_plans p on p.id = o.plan_id where o.id = ${organiserId}`;
  const items = role === "scanner" ? [{ href: "/organiser/scan", label: "Scan tickets", icon: "scan" as const }] : [...nav.slice(0, 5), { href: "/organiser/scan", label: "Scan tickets", icon: "scan" as const }, ...nav.slice(5)];
  const footer = o.plan_code === "free" || !o.plan_code ? (
    <div className="rounded-2xl border border-white/8 bg-white/[0.04] p-4">
      <p className="font-semibold">Upgrade to Pro</p>
      <p className="mt-1 text-sm text-muted">Unlock advanced tools and insights.</p>
      <Link href="/organiser/settings?tab=plan" className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-semibold text-ink">Upgrade<ArrowRight className="size-4" /></Link>
    </div>
  ) : (
    <div className="rounded-2xl border border-white/8 bg-white/[0.04] p-4 text-sm"><p className="font-semibold capitalize">{o.plan_code} plan</p><Link href="/organiser/settings?tab=plan" className="text-muted hover:text-fg">Manage plan</Link></div>
  );
  return (
    <PortalShell role="Organiser" nav={items} tabs={role === "scanner" ? undefined : tabs} footer={role === "scanner" ? null : footer}
      topRight={<Link href="/organiser/notifications" aria-label="Notifications" className="relative"><Bell className="size-5" />{o.unread ? <span className="absolute -top-1 -right-1 size-2 rounded-full bg-accent" /> : null}</Link>}>
      {o.status === "pending" ? <Notice tone="warning" className="mb-6">Your organiser account is being reviewed. You can build events now and publish them once approved, usually within one working day.</Notice> : null}
      {o.status === "suspended" || o.status === "rejected" ? <Notice tone="danger" className="mb-6">Your organiser account is {o.status}. {o.status_reason ?? "Contact support for details."}</Notice> : null}
      {children}
    </PortalShell>
  );
}
