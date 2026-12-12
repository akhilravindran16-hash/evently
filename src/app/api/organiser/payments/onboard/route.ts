import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getViewer, ORG_COOKIE } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { onboardingLink } from "@/lib/payments/connect";
import { audit } from "@/lib/audit";
import { sql } from "@/lib/db";

/** Sends an organiser owner/admin to Stripe's hosted onboarding (identity, bank details). Also the refresh_url for expired links. */
export async function GET() {
  const v = await getViewer();
  if (!v) return NextResponse.redirect(`${env.appUrl}/login?next=/organiser/finance`);
  const wanted = (await cookies()).get(ORG_COOKIE)?.value;
  const m = v.memberships.find((x) => x.organiserId === wanted) ?? v.memberships[0];
  if (!m || !["owner", "admin"].includes(m.role)) return NextResponse.redirect(`${env.appUrl}/organiser/finance?error=role`);
  if (!env.stripe.configured) return NextResponse.redirect(`${env.appUrl}/organiser/finance?error=stripe_not_configured`);
  const [o] = await sql<{ status: string }[]>`select status from organisers where id = ${m.organiserId}`;
  if (o?.status === "suspended" || o?.status === "rejected") return NextResponse.redirect(`${env.appUrl}/organiser/finance?error=status`);
  try {
    const url = await onboardingLink(m.organiserId);
    await audit(sql, { actorId: v.userId, action: "payments.onboarding_started", entityType: "organiser", entityId: m.organiserId });
    return NextResponse.redirect(url);
  } catch (e) {
    console.error("stripe onboarding failed", e);
    return NextResponse.redirect(`${env.appUrl}/organiser/finance?error=stripe`);
  }
}
