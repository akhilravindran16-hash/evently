import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { EmptyState } from "@/components/ui/states";
import { markOrganiserNotificationsRead } from "@/app/actions/organiser";

export const metadata: Metadata = { title: "Notifications" };

export default async function OrganiserNotifications() {
  const { organiserId } = await requireOrganiser(["owner", "admin", "staff"]);
  const rows = await sql<{ id: string; title: string; body: string; link: string | null; read_at: Date | null; created_at: Date }[]>`
    select id, title, body, link, read_at, created_at from notifications where organiser_id = ${organiserId} and audience = 'organiser' order by created_at desc limit 100`;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div className="flex items-center justify-between"><h1 className="text-[28px] font-semibold tracking-tight">Notifications</h1>
        {rows.some((r) => !r.read_at) ? <form action={markOrganiserNotificationsRead}><button className="text-sm font-medium text-accent">Mark all read</button></form> : null}</div>
      {rows.length === 0 ? <EmptyState title="Nothing new" body="Sales milestones, refund requests and payouts appear here." /> : (
        <ul className="divide-y divide-white/5 rounded-card bg-surface">
          {rows.map((n) => {
            const inner = <div className="flex gap-3 p-4"><span className={n.read_at ? "mt-1.5 size-2 shrink-0" : "mt-1.5 size-2 shrink-0 rounded-full bg-accent"} /><div className="flex-1"><p className="font-medium">{n.title}</p><p className="text-sm text-muted">{n.body}</p></div><span className="text-xs text-faint">{n.created_at.toLocaleDateString("en-IE", { day: "numeric", month: "short" })}</span></div>;
            return <li key={n.id}>{n.link ? <Link href={n.link} className="block hover:bg-raised">{inner}</Link> : inner}</li>;
          })}
        </ul>
      )}
    </div>
  );
}
