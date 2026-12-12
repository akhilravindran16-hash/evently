import type { Metadata } from "next";
import Link from "next/link";
import { Bell } from "lucide-react";
import { sql } from "@/lib/db";
import { requireViewer } from "@/lib/auth/session";
import { PageHeader } from "@/components/site/page-header";
import { EmptyState } from "@/components/ui/states";
import { markNotificationsRead } from "@/app/actions/profile";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Notifications" };

const ago = (d: Date) => {
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};

export default async function NotificationsPage() {
  const v = await requireViewer("/notifications");
  const rows = await sql<{ id: string; title: string; body: string; link: string | null; read_at: Date | null; created_at: Date }[]>`
    select id, title, body, link, read_at, created_at from notifications where user_id = ${v.userId} and audience = 'customer' order by created_at desc limit 100`;
  const unread = rows.some((r) => !r.read_at);
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5 px-5 md:px-10">
      <PageHeader title="Notifications" action={unread ? <form action={markNotificationsRead}><button className="text-sm font-medium text-accent">Mark all read</button></form> : null} />
      {rows.length === 0 ? <EmptyState icon={<Bell className="size-6" />} title="You're all caught up" body="Booking confirmations, reminders and event changes will show up here." /> : (
        <ul className="flex flex-col gap-2">
          {rows.map((n) => {
            const inner = (
              <div className={cn("flex gap-3 rounded-card bg-surface p-4", !n.read_at && "ring-1 ring-accent/30")}>
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-accent")} />
                <div className="min-w-0 flex-1"><p className="font-medium">{n.title}</p>{n.body ? <p className="text-sm text-muted">{n.body}</p> : null}</div>
                <span className="text-xs text-faint">{ago(n.created_at)}</span>
              </div>
            );
            return <li key={n.id}>{n.link ? <Link href={n.link}>{inner}</Link> : inner}</li>;
          })}
        </ul>
      )}
    </div>
  );
}
