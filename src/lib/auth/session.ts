import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import { DEV_COOKIE, verifyDevSession } from "./dev-session";

export type AdminRole = "super_admin" | "finance_admin" | "support_admin";
export type MemberRole = "owner" | "admin" | "staff" | "scanner";

export interface Viewer {
  userId: string;
  email: string;
  fullName: string | null;
  avatarUrl: string | null;
  adminRoles: AdminRole[];
  memberships: { organiserId: string; name: string; slug: string; role: MemberRole; status: string }[];
}

/** Verified identity for this request (server-side check, never trusts client claims). */
export const getSession = cache(async (): Promise<{ userId: string; email: string } | null> => {
  // Always read request cookies first. This marks every caller as per-request, so a
  // signed-out result can never be prerendered and served to everyone, whatever
  // integrations the build happened to have configured.
  const store = await cookies();
  if (env.supabase.configured) {
    const supabase = await supabaseServer();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return null;
    return { userId: data.user.id, email: data.user.email ?? "" };
  }
  if (env.devAuthEnabled) {
    return verifyDevSession(store.get(DEV_COOKIE)?.value);
  }
  return null;
});

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const s = await getSession();
  if (!s) return null;
  const [profile] = await sql<{ full_name: string | null; avatar_url: string | null; deleted_at: Date | null }[]>`
    select full_name, avatar_url, deleted_at from profiles where id = ${s.userId}`;
  if (profile?.deleted_at) return null;
  const roles = await sql<{ role: AdminRole }[]>`select role from admin_roles where user_id = ${s.userId}`;
  const memberships = await sql<Viewer["memberships"]>`
    select o.id as "organiserId", o.name, o.slug, m.role, o.status
    from organiser_members m join organisers o on o.id = m.organiser_id
    where m.user_id = ${s.userId} order by m.created_at`;
  return {
    userId: s.userId,
    email: s.email,
    fullName: profile?.full_name ?? null,
    avatarUrl: profile?.avatar_url ?? null,
    adminRoles: roles.map((r) => r.role),
    memberships: [...memberships],
  };
});

export async function requireViewer(next = "/profile"): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect(`/login?next=${encodeURIComponent(next)}`);
  return v;
}

export function hasAdminRole(v: Viewer | null, allowed: AdminRole[] = ["super_admin", "finance_admin", "support_admin"]) {
  return Boolean(v && v.adminRoles.some((r) => r === "super_admin" || allowed.includes(r)));
}

export async function requireAdmin(allowed?: AdminRole[]): Promise<Viewer> {
  const v = await requireViewer("/admin");
  if (!hasAdminRole(v, allowed)) redirect("/?denied=admin");
  return v;
}

export const ORG_COOKIE = "ev_org";

/** The organiser the viewer is acting for, checked against their memberships. */
export async function requireOrganiser(roles: MemberRole[] = ["owner", "admin", "staff"], next = "/organiser") {
  const v = await requireViewer(next);
  if (v.memberships.length === 0) redirect("/organiser/register");
  const store = await cookies();
  const wanted = store.get(ORG_COOKIE)?.value;
  const m = v.memberships.find((x) => x.organiserId === wanted) ?? v.memberships[0];
  if (!roles.includes(m.role)) redirect("/organiser?denied=role");
  return { viewer: v, organiserId: m.organiserId, role: m.role, organiser: m };
}

/** Non-redirecting check used by route handlers. */
export async function organiserRoleFor(userId: string, organiserId: string): Promise<MemberRole | null> {
  const [m] = await sql<{ role: MemberRole }[]>`select role from organiser_members where user_id = ${userId} and organiser_id = ${organiserId}`;
  return m?.role ?? null;
}
