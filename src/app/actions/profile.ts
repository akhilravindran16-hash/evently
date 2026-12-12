"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { sql } from "@/lib/db";
import { getViewer } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { deleteAccount } from "@/lib/account";
import { signOut } from "@/app/actions/auth";

export type ProfileResult = { ok: boolean; message: string } | null;

const schema = z.object({
  fullName: z.string().trim().min(1, "Enter your name.").max(120),
  phone: z.string().trim().max(32).regex(/^[+\d\s()-]*$/, "Enter a valid phone number."),
  city: z.string().trim().max(80),
});

export async function updateProfile(_: ProfileResult, form: FormData): Promise<ProfileResult> {
  const v = await getViewer();
  if (!v) return { ok: false, message: "Please log in again." };
  const p = schema.safeParse({ fullName: form.get("fullName") ?? "", phone: form.get("phone") ?? "", city: form.get("city") ?? "" });
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const consents = { marketing_consent: form.get("marketing") === "on", notify_email: form.get("notifyEmail") === "on", analytics_consent: form.get("analytics") === "on" };
  await sql.begin(async (tx) => {
    const [before] = await tx<{ marketing_consent: boolean; analytics_consent: boolean }[]>`select marketing_consent, analytics_consent from profiles where id = ${v.userId} for update`;
    await tx`update profiles set full_name = ${p.data.fullName}, phone = ${p.data.phone || null}, city = ${p.data.city || null},
      marketing_consent = ${consents.marketing_consent}, notify_email = ${consents.notify_email}, analytics_consent = ${consents.analytics_consent} where id = ${v.userId}`;
    // Consent changes are recorded so we can show when and how consent was given (GDPR Art. 7).
    if (before?.marketing_consent !== consents.marketing_consent) await tx`insert into consent_records (user_id, kind, granted) values (${v.userId}, 'marketing_email', ${consents.marketing_consent})`;
    if (before?.analytics_consent !== consents.analytics_consent) await tx`insert into consent_records (user_id, kind, granted) values (${v.userId}, 'analytics', ${consents.analytics_consent})`;
  });
  revalidatePath("/profile");
  return { ok: true, message: "Saved." };
}

export async function deleteMyAccount(_: ProfileResult, form: FormData): Promise<ProfileResult> {
  const v = await getViewer();
  if (!v) return { ok: false, message: "Please log in again." };
  if (String(form.get("confirm") ?? "").trim().toUpperCase() !== "DELETE") return { ok: false, message: "Type DELETE to confirm." };
  try {
    await deleteAccount(v.userId);
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message };
    console.error(e);
    return { ok: false, message: "We couldn't delete your account. Contact support and we'll do it for you." };
  }
  await signOut();
  redirect("/?deleted=1");
}

export async function markNotificationsRead() {
  const v = await getViewer();
  if (!v) return;
  await sql`update notifications set read_at = now() where user_id = ${v.userId} and audience = 'customer' and read_at is null`;
  revalidatePath("/notifications");
}
