"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/lib/db";
import { requireOrganiser } from "@/lib/auth/session";
import { ownedEvent } from "@/lib/organiser/events";
import { audit } from "@/lib/audit";
import { organiserPlan } from "@/lib/queries/organiser";

export type PromoResult = { ok: boolean; message: string } | null;

const schema = z.object({
  eventId: z.string().uuid(),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, "Codes use 3–30 letters, numbers, - or _."),
  kind: z.enum(["percent", "fixed"]),
  value: z.coerce.number().positive("Enter a discount."),
  maxRedemptions: z.union([z.literal(""), z.coerce.number().int().positive()]).optional(),
});

export async function createPromo(_: PromoResult, form: FormData): Promise<PromoResult> {
  const { organiserId, viewer } = await requireOrganiser(["owner", "admin"]);
  const p = schema.safeParse(Object.fromEntries(form));
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const d = p.data;
  if (!(await organiserPlan(organiserId)).marketing_tools) return { ok: false, message: "Promo codes are part of Pro. Upgrade in Settings → Plan." };
  if (d.kind === "percent" && d.value > 100) return { ok: false, message: "A percentage can't be over 100." };
  try {
    await ownedEvent(sql, d.eventId, organiserId);
    await sql`insert into promo_codes (code, organiser_id, event_id, kind, percent_bps, amount_cents, max_redemptions, created_by)
      values (${d.code}, ${organiserId}, ${d.eventId}, ${d.kind}, ${d.kind === "percent" ? Math.round(d.value * 100) : null}, ${d.kind === "fixed" ? Math.round(d.value * 100) : null},
              ${d.maxRedemptions || null}, ${viewer.userId})`;
    await audit(sql, { actorId: viewer.userId, action: "promo.created", entityType: "event", entityId: d.eventId, after: { code: d.code, kind: d.kind, value: d.value } });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { ok: false, message: "You already have a code with that name." };
    throw e;
  }
  revalidatePath(`/organiser/events/${d.eventId}`);
  return { ok: true, message: `${d.code} is ready to share.` };
}

export async function togglePromo(form: FormData) {
  const { organiserId, viewer } = await requireOrganiser(["owner", "admin"]);
  const id = String(form.get("promoId"));
  const [p] = await sql<{ event_id: string; active: boolean }[]>`update promo_codes set active = not active where id = ${id} and organiser_id = ${organiserId} returning event_id, active`;
  if (p) {
    await audit(sql, { actorId: viewer.userId, action: p.active ? "promo.enabled" : "promo.disabled", entityType: "promo", entityId: id });
    revalidatePath(`/organiser/events/${p.event_id}`);
  }
}
