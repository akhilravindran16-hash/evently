"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { sendSimple } from "@/lib/email/templates";
import { env } from "@/lib/env";

export type AdminResult = { ok: boolean; message: string } | null;

export async function savePlan(_: AdminResult, form: FormData): Promise<AdminResult> {
  const v = await requireAdmin(["super_admin", "finance_admin"]);
  const p = z.object({
    id: z.string().uuid(), name: z.string().trim().min(2).max(60), description: z.string().trim().max(300), price: z.coerce.number().min(0).max(10000),
    priceId: z.string().trim().max(100).regex(/^(price_[A-Za-z0-9]+)?$/, "Stripe price ids start with price_"), seats: z.coerce.number().int().min(1).max(1000),
    features: z.string().max(2000),
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const d = p.data;
  const features = d.features.split("\n").map((f) => f.trim()).filter(Boolean).slice(0, 15);
  const flags = { advanced_analytics: form.get("advancedAnalytics") === "on", marketing_tools: form.get("marketingTools") === "on", custom_branding: form.get("customBranding") === "on", priority_support: form.get("prioritySupport") === "on", active: form.get("active") === "on" };
  const [before] = await sql`select * from subscription_plans where id = ${d.id}`;
  await sql`update subscription_plans set name = ${d.name}, description = ${d.description}, price_cents = ${Math.round(d.price * 100)}, provider_price_id = ${d.priceId || null},
    max_team_members = ${d.seats}, features = ${sql.json(features)}, advanced_analytics = ${flags.advanced_analytics}, marketing_tools = ${flags.marketing_tools},
    custom_branding = ${flags.custom_branding}, priority_support = ${flags.priority_support}, active = ${flags.active} where id = ${d.id}`;
  await audit(sql, { actorId: v.userId, actorRole: v.adminRoles[0], action: "plan.updated", entityType: "subscription_plan", entityId: d.id, before, after: { ...d, ...flags } });
  revalidatePath("/admin/commissions");
  return { ok: true, message: "Plan saved. Price changes apply to new subscriptions; change existing ones in Stripe." };
}

export async function setOrganiserStatus(_: AdminResult, form: FormData): Promise<AdminResult> {
  const v = await requireAdmin(["super_admin", "support_admin"]);
  const p = z.object({ id: z.string().uuid(), status: z.enum(["approved", "rejected", "suspended"]), reason: z.string().trim().max(500).default("") }).safeParse(Object.fromEntries(form));
  if (!p.success) return { ok: false, message: "Invalid request." };
  const { id, status, reason } = p.data;
  if (status !== "approved" && !reason) return { ok: false, message: "Give a reason. The organiser sees it." };
  const [o] = await sql<{ name: string; contact_email: string; status: string }[]>`select name, contact_email, status from organisers where id = ${id}`;
  if (!o) return { ok: false, message: "Organiser not found." };
  await sql`update organisers set status = ${status}, status_reason = ${reason || null}, verified_at = case when ${status} = 'approved' then coalesce(verified_at, now()) else verified_at end where id = ${id}`;
  if (status === "suspended") await sql`update events set status = 'draft' where organiser_id = ${id} and status = 'scheduled'`;
  await audit(sql, { actorId: v.userId, actorRole: v.adminRoles[0], action: `organiser.${status}`, entityType: "organiser", entityId: id, before: { status: o.status }, after: { status, reason } });
  await notify(sql, { audience: "organiser", organiserId: id, type: "account_status", title: status === "approved" ? "You're approved!" : `Account ${status}`, body: reason || "You can now publish events.", link: "/organiser" });
  await sendSimple(o.contact_email, status === "approved" ? "Your TIVIO.ie organiser account is approved" : `Your TIVIO.ie organiser account was ${status}`, status === "approved" ? "You're approved" : `Account ${status}`,
    [status === "approved" ? `${o.name} can now publish events and sell tickets.` : `Reason: ${reason}`], { href: `${env.appUrl}/organiser`, label: "Open organiser portal" }, "organiser_status");
  revalidatePath("/admin/organisers");
  return { ok: true, message: `${o.name} is now ${status}.` };
}

export async function moderateEvent(_: AdminResult, form: FormData): Promise<AdminResult> {
  const v = await requireAdmin(["super_admin", "support_admin"]);
  const p = z.object({ id: z.string().uuid(), action: z.enum(["remove", "restore", "feature", "unfeature"]), reason: z.string().trim().max(500).default("") }).safeParse(Object.fromEntries(form));
  if (!p.success) return { ok: false, message: "Invalid request." };
  const { id, action, reason } = p.data;
  if (action === "remove" && !reason) return { ok: false, message: "Give a reason for removal." };
  const [e] = await sql<{ organiser_id: string; title: string; status: string }[]>`select organiser_id, title, status from events where id = ${id}`;
  if (!e) return { ok: false, message: "Event not found." };
  if (action === "remove") await sql`update events set status = 'removed', removed_reason = ${reason} where id = ${id}`;
  if (action === "restore") await sql`update events set status = 'published', removed_reason = null where id = ${id} and status = 'removed'`;
  if (action === "feature") await sql`update events set is_featured = true, featured_rank = coalesce((select max(featured_rank) from events where is_featured), 0) + 1 where id = ${id}`;
  if (action === "unfeature") await sql`update events set is_featured = false, featured_rank = null where id = ${id}`;
  await audit(sql, { actorId: v.userId, actorRole: v.adminRoles[0], action: `event.${action}`, entityType: "event", entityId: id, before: { status: e.status }, after: { reason } });
  if (action === "remove") await notify(sql, { audience: "organiser", organiserId: e.organiser_id, type: "event_removed", title: `${e.title} was removed`, body: reason, link: `/organiser/events/${id}` });
  revalidatePath("/admin/events"); revalidatePath("/");
  return { ok: true, message: action === "remove" ? "Event removed from TIVIO.ie. Existing tickets stay valid unless you refund them." : "Done." };
}

export async function resolveFraudAlert(form: FormData) {
  const v = await requireAdmin(["super_admin", "support_admin", "finance_admin"]);
  const id = String(form.get("id"));
  await sql`update fraud_alerts set status = ${String(form.get("status")) === "dismissed" ? "dismissed" : "resolved"}, resolved_by = ${v.userId} where id = ${id} and status in ('open', 'reviewing')`;
  await audit(sql, { actorId: v.userId, actorRole: v.adminRoles[0], action: "fraud.resolved", entityType: "fraud_alert", entityId: id });
  revalidatePath("/admin/reports");
}

export async function savePlatformSetting(_: AdminResult, form: FormData): Promise<AdminResult> {
  const v = await requireAdmin(["super_admin"]);
  const key = String(form.get("key"));
  if (!["branding", "locale", "payments", "organisers", "customers"].includes(key)) return { ok: false, message: "Unknown setting." };
  let value: unknown;
  try { value = JSON.parse(String(form.get("value"))); } catch { return { ok: false, message: "That isn't valid JSON." }; }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { ok: false, message: "Settings must be a JSON object." };
  const [before] = await sql`select value from platform_settings where key = ${key}`;
  await sql`insert into platform_settings (key, value, updated_by, updated_at) values (${key}, ${sql.json(value as never)}, ${v.userId}, now())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  await audit(sql, { actorId: v.userId, actorRole: "super_admin", action: "settings.updated", entityType: "platform_setting", entityId: null, before, after: { key, value } });
  revalidatePath("/admin/settings");
  return { ok: true, message: "Saved." };
}

export async function toggleCountry(form: FormData) {
  const v = await requireAdmin(["super_admin"]);
  const code = String(form.get("code"));
  await sql`update countries set enabled = not enabled where code = ${code}`;
  await audit(sql, { actorId: v.userId, actorRole: "super_admin", action: "country.toggled", entityType: "country", entityId: null, after: { code } });
  revalidatePath("/admin/settings");
}

export async function grantAdmin(_: AdminResult, form: FormData): Promise<AdminResult> {
  const v = await requireAdmin(["super_admin"]);
  const p = z.object({ email: z.string().trim().toLowerCase().email(), role: z.enum(["super_admin", "finance_admin", "support_admin"]) }).safeParse(Object.fromEntries(form));
  if (!p.success) return { ok: false, message: "Enter an email and role." };
  const [u] = await sql<{ id: string }[]>`select id from profiles where email = ${p.data.email} and deleted_at is null`;
  if (!u) return { ok: false, message: "They need an TIVIO.ie account first." };
  await sql`insert into admin_roles (user_id, role, granted_by) values (${u.id}, ${p.data.role}, ${v.userId}) on conflict do nothing`;
  await audit(sql, { actorId: v.userId, actorRole: "super_admin", action: "admin.granted", entityType: "user", entityId: u.id, after: { role: p.data.role } });
  revalidatePath("/admin/settings");
  return { ok: true, message: `${p.data.email} is now ${p.data.role.replace("_", " ")}.` };
}

export async function revokeAdmin(form: FormData) {
  const v = await requireAdmin(["super_admin"]);
  const userId = String(form.get("userId")), role = String(form.get("role"));
  if (userId === v.userId && role === "super_admin") return; // can't lock yourself out
  await sql`delete from admin_roles where user_id = ${userId} and role = ${role}`;
  await audit(sql, { actorId: v.userId, actorRole: "super_admin", action: "admin.revoked", entityType: "user", entityId: userId, after: { role } });
  revalidatePath("/admin/settings");
}

export async function adminRefund(_: AdminResult, form: FormData): Promise<AdminResult> {
  const v = await requireAdmin(["super_admin", "finance_admin"]);
  const bookingId = String(form.get("bookingId"));
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 3) return { ok: false, message: "Give a reason. It's recorded in the audit log." };
  try {
    const { refundTickets } = await import("@/lib/payments/refunds");
    await refundTickets({ bookingId, includeFees: form.get("includeFees") === "on", reason: `admin: ${reason}`.slice(0, 300), actorId: v.userId });
  } catch (e) {
    const { UserError } = await import("@/lib/errors");
    if (e instanceof UserError) return { ok: false, message: e.message };
    console.error(e);
    return { ok: false, message: "Refund failed at the payment provider. Check the payment in Stripe." };
  }
  revalidatePath(`/admin/transactions/${bookingId}`);
  return { ok: true, message: "Refund sent." };
}
