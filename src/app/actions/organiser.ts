"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/lib/db";
import { getViewer, ORG_COOKIE, requireOrganiser } from "@/lib/auth/session";
import { slugify } from "@/lib/format";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { rateLimit } from "@/lib/security/rate-limit";

export type FormResult = { ok: boolean; message: string; fieldErrors?: Record<string, string> } | null;

const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your organiser name.").max(120),
  kind: z.enum(["individual", "business"]),
  country: z.string().length(2),
  contactEmail: z.string().trim().email("Enter a valid contact email."),
  contactPhone: z.string().trim().max(32).optional(),
  legalName: z.string().trim().max(160).optional(),
  companyNumber: z.string().trim().max(40).optional(),
  vatNumber: z.string().trim().max(40).optional(),
  website: z.string().trim().max(200).optional(),
  bio: z.string().trim().max(1000).optional(),
  terms: z.literal("on", { message: "Please accept the organiser terms." }),
});

export async function registerOrganiser(_: FormResult, form: FormData): Promise<FormResult> {
  const v = await getViewer();
  if (!v) redirect("/login?next=/organiser/register");
  if (!(await rateLimit(`org-register:${v.userId}`, 5, 86400))) return { ok: false, message: "Too many attempts today." };
  const raw = Object.fromEntries([...form.entries()].map(([k, val]) => [k, typeof val === "string" && val !== "" ? val : undefined]));
  const p = registerSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), i.message])) };
  const d = p.data;
  if (d.kind === "business" && !d.legalName) return { ok: false, message: "Check the highlighted fields.", fieldErrors: { legalName: "Enter the registered business name." } };
  const [country] = await sql`select 1 from countries where code = ${d.country} and enabled`;
  if (!country) return { ok: false, message: "We don't support organisers in that country yet." };
  const base = slugify(d.name) || "organiser";
  const [taken] = await sql<{ n: number }[]>`select count(*)::int as n from organisers where slug = ${base} or slug like ${base + "-%"}`;
  const slug = taken.n ? `${base}-${taken.n + 1}` : base;
  const [free] = await sql<{ id: string }[]>`select id from subscription_plans where code = 'free'`;
  const id = await sql.begin(async (tx) => {
    const [o] = await tx<{ id: string }[]>`
      insert into organisers (slug, name, kind, legal_name, company_number, vat_number, contact_email, contact_phone, website, bio, country, plan_id, created_by)
      values (${slug}, ${d.name}, ${d.kind}, ${d.legalName ?? null}, ${d.companyNumber ?? null}, ${d.vatNumber ?? null}, ${d.contactEmail}, ${d.contactPhone ?? null},
              ${d.website ?? null}, ${d.bio ?? ""}, ${d.country}, ${free?.id ?? null}, ${v.userId}) returning id`;
    await tx`insert into organiser_members (organiser_id, user_id, role) values (${o.id}, ${v.userId}, 'owner')`;
    await audit(tx, { actorId: v.userId, action: "organiser.registered", entityType: "organiser", entityId: o.id, after: { name: d.name, kind: d.kind, country: d.country } });
    await notify(tx, { audience: "admin", type: "organiser_pending", title: "New organiser to review", body: d.name, link: `/admin/organisers?status=pending` });
    return o.id;
  });
  (await cookies()).set(ORG_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  redirect("/organiser?welcome=1");
}

export async function switchOrganiser(form: FormData) {
  const v = await getViewer();
  const id = String(form.get("organiserId") ?? "");
  if (!v || !v.memberships.some((m) => m.organiserId === id)) return;
  (await cookies()).set(ORG_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  redirect("/organiser");
}

export async function markOrganiserNotificationsRead() {
  const { organiserId } = await requireOrganiser(["owner", "admin", "staff"]);
  await sql`update notifications set read_at = now() where organiser_id = ${organiserId} and audience = 'organiser' and read_at is null`;
  revalidatePath("/organiser/notifications");
}

const profileSchema = z.object({
  name: z.string().trim().min(2).max(120), bio: z.string().trim().max(1000).default(""), contactEmail: z.string().trim().email(),
  contactPhone: z.string().trim().max(32).default(""), website: z.union([z.literal(""), z.string().trim().url().max(200)]).default(""),
});

export async function updateOrganiserProfile(_: FormResult, form: FormData): Promise<FormResult> {
  const { organiserId, viewer } = await requireOrganiser(["owner", "admin"]);
  const p = profileSchema.safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
  if (!p.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), i.message])) };
  let logo: string | null = null;
  const file = form.get("logo");
  if (file instanceof File && file.size > 0) {
    const { storeImage } = await import("@/lib/storage");
    try { logo = await storeImage(file, `organisers/${organiserId}`); } catch (e) { return { ok: false, message: (e as Error).message }; }
  }
  const d = p.data;
  await sql`update organisers set name = ${d.name}, bio = ${d.bio}, contact_email = ${d.contactEmail}, contact_phone = ${d.contactPhone || null}, website = ${d.website || null},
    logo_url = coalesce(${logo}, logo_url) where id = ${organiserId}`;
  await audit(sql, { actorId: viewer.userId, action: "organiser.profile_updated", entityType: "organiser", entityId: organiserId, after: { name: d.name } });
  revalidatePath("/organiser/settings");
  return { ok: true, message: "Saved." };
}
