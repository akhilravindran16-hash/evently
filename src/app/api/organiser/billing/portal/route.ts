import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getViewer, ORG_COOKIE } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { billingPortal } from "@/lib/payments/billing";

export async function GET() {
  const v = await getViewer();
  if (!v) return NextResponse.redirect(`${env.appUrl}/login`);
  const wanted = (await cookies()).get(ORG_COOKIE)?.value;
  const m = v.memberships.find((x) => x.organiserId === wanted) ?? v.memberships[0];
  if (!m || m.role !== "owner" || !env.stripe.configured) return NextResponse.redirect(`${env.appUrl}/organiser/settings?tab=plan`);
  try { return NextResponse.redirect(await billingPortal(m.organiserId), 303); }
  catch { return NextResponse.redirect(`${env.appUrl}/organiser/settings?tab=plan`, 303); }
}
