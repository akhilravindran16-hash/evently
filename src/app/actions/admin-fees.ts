"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/session";
import { audit } from "@/lib/audit";

export type AdminResult = { ok: boolean; message: string } | null;

const pct = z.coerce.number().min(0).max(100);
const money = z.union([z.literal(""), z.coerce.number().min(0).max(10000)]).optional();
const versionSchema = z.object({
  percent: pct, fixed: z.coerce.number().min(0).max(1000), min: money, max: money,
  bearer: z.enum(["customer", "organiser", "platform"]), tax: pct, procPercent: pct, procFixed: z.coerce.number().min(0).max(100),
  exempt: z.boolean(), applyToFree: z.boolean(), notes: z.string().trim().max(500).default(""),
});
const cents = (v: number | "" | undefined) => (v === "" || v == null ? null : Math.round(v * 100));
const bps = (v: number) => Math.round(v * 100);

function parseVersion(form: FormData) {
  return versionSchema.safeParse({ ...Object.fromEntries(form), exempt: form.get("exempt") === "on", applyToFree: form.get("applyToFree") === "on" });
}

/** Creates a fee configuration with version 1. Finance and super admins only. */
export async function createFeeConfig(_: AdminResult, form: FormData): Promise<AdminResult> {
  const v = await requireAdmin(["super_admin", "finance_admin"]);
  const base = z.object({
    name: z.string().trim().min(3).max(120), scope: z.enum(["global", "country", "organiser", "event", "promotional"]),
    country: z.string().length(2).optional().or(z.literal("")), organiserSlug: z.string().trim().max(120).optional(), eventSlug: z.string().trim().max(120).optional(),
    startsAt: z.string().optional(), endsAt: z.string().optional(),
  }).safeParse(Object.fromEntries(form));
  const ver = parseVersion(form);
  if (!base.success || !ver.success) return { ok: false, message: (base.error ?? ver.error)!.issues[0].message };
  const b = base.data, d = ver.data;
  if (d.min !== "" && d.max !== "" && d.min != null && d.max != null && d.max < d.min) return { ok: false, message: "Maximum fee must be at least the minimum." };
  let organiserId: string | null = null, eventId: string | null = null;
  if (b.organiserSlug) { const [o] = await sql<{ id: string }[]>`select id from organisers where slug = ${b.organiserSlug}`; if (!o) return { ok: false, message: "No organiser with that slug." }; organiserId = o.id; }
  if (b.eventSlug) { const [e] = await sql<{ id: string }[]>`select id from events where slug = ${b.eventSlug}`; if (!e) return { ok: false, message: "No event with that slug." }; eventId = e.id; }
  if (b.scope === "organiser" && !organiserId) return { ok: false, message: "Organiser rules need an organiser." };
  if (b.scope === "event" && !eventId) return { ok: false, message: "Event rules need an event." };
  if (b.scope === "country" && !b.country) return { ok: false, message: "Country rules need a country." };
  const startsAt = b.startsAt ? new Date(b.startsAt) : null, endsAt = b.endsAt ? new Date(b.endsAt) : null;
  if (b.scope === "promotional" && !endsAt) return { ok: false, message: "Promotions need an end date." };
  try {
    await sql.begin(async (tx) => {
      if (b.scope === "global") await tx`update fee_configurations set active = false where scope = 'global' and active`;
      const [c] = await tx<{ id: string }[]>`insert into fee_configurations (name, scope, country, organiser_id, event_id, starts_at, ends_at, created_by)
        values (${b.name}, ${b.scope}, ${b.country || null}, ${organiserId}, ${eventId}, ${startsAt}, ${endsAt}, ${v.userId}) returning id`;
      await tx`insert into fee_versions (fee_configuration_id, version, percent_bps, fixed_cents, min_cents, max_cents, fee_bearer, exempt, apply_to_free_tickets, tax_rate_bps, processing_percent_bps, processing_fixed_cents, notes, created_by)
        values (${c.id}, 1, ${bps(d.percent)}, ${Math.round(d.fixed * 100)}, ${cents(d.min)}, ${cents(d.max)}, ${d.bearer}, ${d.exempt}, ${d.applyToFree}, ${bps(d.tax)}, ${bps(d.procPercent)}, ${Math.round(d.procFixed * 100)}, ${d.notes || null}, ${v.userId})`;
      await audit(tx, { actorId: v.userId, actorRole: v.adminRoles[0], action: "fee.config_created", entityType: "fee_configuration", entityId: c.id, after: { ...b, ...d } });
    });
  } catch (e) { console.error(e); return { ok: false, message: "Couldn't save the rule. Check the dates and scope." }; }
  revalidatePath("/admin/commissions");
  return { ok: true, message: "Fee rule created. It applies to new bookings from now; existing bookings keep their fee snapshot." };
}

/** Editing a rule appends an immutable version; past bookings keep the version they were sold under. */
export async function addFeeVersion(_: AdminResult, form: FormData): Promise<AdminResult> {
  const v = await requireAdmin(["super_admin", "finance_admin"]);
  const id = String(form.get("configId"));
  const ver = parseVersion(form);
  if (!ver.success) return { ok: false, message: ver.error.issues[0].message };
  const d = ver.data;
  if (!d.notes) return { ok: false, message: "Add a note explaining the change. It goes in the audit log." };
  try {
    await sql.begin(async (tx) => {
      const [prev] = await tx<Record<string, unknown>[]>`select * from fee_versions where fee_configuration_id = ${id} order by version desc limit 1 for update`;
      if (!prev) throw new Error("not found");
      await tx`insert into fee_versions (fee_configuration_id, version, percent_bps, fixed_cents, min_cents, max_cents, fee_bearer, exempt, apply_to_free_tickets, tax_rate_bps, processing_percent_bps, processing_fixed_cents, notes, created_by)
        values (${id}, ${Number(prev.version) + 1}, ${bps(d.percent)}, ${Math.round(d.fixed * 100)}, ${cents(d.min)}, ${cents(d.max)}, ${d.bearer}, ${d.exempt}, ${d.applyToFree}, ${bps(d.tax)}, ${bps(d.procPercent)}, ${Math.round(d.procFixed * 100)}, ${d.notes}, ${v.userId})`;
      await audit(tx, { actorId: v.userId, actorRole: v.adminRoles[0], action: "fee.version_added", entityType: "fee_configuration", entityId: id, before: prev, after: d });
    });
  } catch (e) { console.error(e); return { ok: false, message: "Couldn't save the new version." }; }
  revalidatePath("/admin/commissions");
  return { ok: true, message: "New version saved and live for new bookings." };
}

export async function toggleFeeConfig(form: FormData) {
  const v = await requireAdmin(["super_admin", "finance_admin"]);
  const id = String(form.get("configId"));
  const [c] = await sql<{ scope: string; active: boolean }[]>`select scope, active from fee_configurations where id = ${id}`;
  if (!c || c.scope === "global") return; // the global rule can only be replaced, never switched off
  await sql`update fee_configurations set active = not active where id = ${id}`;
  await audit(sql, { actorId: v.userId, actorRole: v.adminRoles[0], action: c.active ? "fee.config_disabled" : "fee.config_enabled", entityType: "fee_configuration", entityId: id });
  revalidatePath("/admin/commissions");
}
