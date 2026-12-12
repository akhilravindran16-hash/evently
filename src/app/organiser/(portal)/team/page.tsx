import type { Metadata } from "next";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { organiserPlan } from "@/lib/queries/organiser";
import { Badge } from "@/components/ui/card";
import { AddMemberForm } from "@/components/organiser/team-form";
import { updateMember } from "@/app/actions/team";

export const metadata: Metadata = { title: "Team" };

const describe: Record<string, string> = { owner: "Everything, including payouts and closing the account", admin: "Events, refunds, payouts and team", staff: "Create and edit events, view attendees", scanner: "Scan tickets at the door only" };

export default async function TeamPage() {
  const { organiserId, viewer, role } = await requireOrganiser(["owner", "admin", "staff"]);
  const plan = await organiserPlan(organiserId);
  const members = await sql<{ user_id: string; role: string; email: string; full_name: string | null }[]>`
    select m.user_id, m.role, p.email, p.full_name from organiser_members m join profiles p on p.id = m.user_id where m.organiser_id = ${organiserId}
    order by array_position(array['owner','admin','staff','scanner']::member_role[], m.role), p.full_name`;
  const seats = members.filter((m) => m.role !== "scanner").length;
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div><h1 className="text-[28px] font-semibold tracking-tight">Team</h1><p className="mt-1 text-muted">{seats} of {plan.max_team_members} seats used on {plan.name}. Door scanners don&apos;t use a seat.</p></div>
      {role !== "staff" ? <section className="rounded-card bg-surface p-5"><AddMemberForm canAddAdmin={role === "owner"} /></section> : null}
      <ul className="divide-y divide-white/5 rounded-card bg-surface">
        {members.map((m) => {
          const editable = role !== "staff" && m.role !== "owner" && m.user_id !== viewer.userId && !(m.role === "admin" && role !== "owner");
          return (
            <li key={m.user_id} className="flex flex-wrap items-center gap-4 p-4">
              <span className="flex size-10 items-center justify-center rounded-full bg-raised font-semibold">{(m.full_name ?? m.email)[0].toUpperCase()}</span>
              <div className="min-w-0 flex-1"><p className="font-medium">{m.full_name ?? m.email}{m.user_id === viewer.userId ? <span className="text-muted"> (you)</span> : null}</p><p className="text-sm text-muted">{m.email} · {describe[m.role]}</p></div>
              {editable ? (
                <form action={updateMember} className="flex items-center gap-2">
                  <input type="hidden" name="userId" value={m.user_id} />
                  <select name="action" defaultValue={m.role} className="h-9 rounded-lg border border-white/10 bg-raised px-2 text-sm">
                    {role === "owner" ? <option value="admin">Admin</option> : null}<option value="staff">Staff</option><option value="scanner">Door scanner</option><option value="remove">Remove from team</option>
                  </select>
                  <button className="h-9 rounded-lg bg-raised px-3 text-sm">Save</button>
                </form>
              ) : <Badge className="capitalize">{m.role}</Badge>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
