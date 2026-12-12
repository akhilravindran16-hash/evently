"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { organiserPlan } from "@/lib/queries/organiser";
import { audit } from "@/lib/audit";
import { sendSimple } from "@/lib/email/templates";
import { env } from "@/lib/env";

export type TeamResult = { ok: boolean; message: string } | null;
const roles = z.enum(["admin", "staff", "scanner"]);

export async function addMember(_: TeamResult, form: FormData): Promise<TeamResult> {
  const { organiserId, viewer, organiser } = await requireOrganiser(["owner", "admin"]);
  const p = z.object({ email: z.string().trim().toLowerCase().email(), role: roles }).safeParse({ email: form.get("email"), role: form.get("role") });
  if (!p.success) return { ok: false, message: "Enter a valid email and role." };
  const plan = await organiserPlan(organiserId);
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from organiser_members where organiser_id = ${organiserId} and role <> 'scanner'`;
  if (p.data.role !== "scanner" && n >= plan.max_team_members) return { ok: false, message: `Your ${plan.name} plan includes ${plan.max_team_members} team seat${plan.max_team_members === 1 ? "" : "s"}. Door scanners are always free. Upgrade for more seats.` };
  const [u] = await sql<{ id: string }[]>`select id from profiles where email = ${p.data.email} and deleted_at is null`;
  if (!u) return { ok: false, message: "No TIVIO.ie account uses that email yet. Ask them to sign up first, then add them here." };
  const added = await sql`insert into organiser_members (organiser_id, user_id, role) values (${organiserId}, ${u.id}, ${p.data.role}) on conflict do nothing returning user_id`;
  if (!added.length) return { ok: false, message: "They're already on your team." };
  await audit(sql, { actorId: viewer.userId, action: "team.member_added", entityType: "organiser", entityId: organiserId, after: { user: u.id, role: p.data.role } });
  await sendSimple(p.data.email, `You've joined ${organiser.name} on TIVIO.ie`, "You're on the team", [`${viewer.fullName ?? "A teammate"} added you to ${organiser.name} as ${p.data.role}.`], { href: `${env.appUrl}/organiser`, label: "Open organiser portal" }, "team_added");
  revalidatePath("/organiser/team");
  return { ok: true, message: `${p.data.email} added as ${p.data.role}.` };
}

export async function updateMember(form: FormData) {
  const { organiserId, viewer, role: myRole } = await requireOrganiser(["owner", "admin"]);
  const userId = String(form.get("userId"));
  const action = String(form.get("action"));
  const [m] = await sql<{ role: string }[]>`select role from organiser_members where organiser_id = ${organiserId} and user_id = ${userId}`;
  if (!m || m.role === "owner" || userId === viewer.userId) return;
  if (m.role === "admin" && myRole !== "owner") return;
  if (action === "remove") await sql`delete from organiser_members where organiser_id = ${organiserId} and user_id = ${userId}`;
  else {
    const r = roles.safeParse(action);
    if (!r.success || (r.data === "admin" && myRole !== "owner")) return;
    await sql`update organiser_members set role = ${r.data} where organiser_id = ${organiserId} and user_id = ${userId}`;
  }
  await audit(sql, { actorId: viewer.userId, action: action === "remove" ? "team.member_removed" : "team.role_changed", entityType: "organiser", entityId: organiserId, after: { user: userId, action } });
  revalidatePath("/organiser/team");
}
