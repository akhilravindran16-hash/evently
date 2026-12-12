import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getViewer, ORG_COOKIE } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { dashboardLink } from "@/lib/payments/connect";

/** Single-use link to the organiser's Stripe Express dashboard (payout schedule, bank account, tax forms). */
export async function GET() {
  const v = await getViewer();
  if (!v) return NextResponse.redirect(`${env.appUrl}/login?next=/organiser/finance`);
  const wanted = (await cookies()).get(ORG_COOKIE)?.value;
  const m = v.memberships.find((x) => x.organiserId === wanted) ?? v.memberships[0];
  if (!m || !["owner", "admin"].includes(m.role) || !env.stripe.configured) return NextResponse.redirect(`${env.appUrl}/organiser/finance?error=role`);
  try {
    const url = await dashboardLink(m.organiserId);
    return NextResponse.redirect(url ?? `${env.appUrl}/organiser/finance`);
  } catch (e) {
    console.error(e);
    return NextResponse.redirect(`${env.appUrl}/organiser/finance?error=stripe`);
  }
}
