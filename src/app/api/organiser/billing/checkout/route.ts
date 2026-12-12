import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getViewer, ORG_COOKIE } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { UserError } from "@/lib/errors";
import { startPlanCheckout } from "@/lib/payments/billing";

export async function GET(req: NextRequest) {
  const v = await getViewer();
  if (!v) return NextResponse.redirect(`${env.appUrl}/login?next=/organiser/settings?tab=plan`);
  const wanted = (await cookies()).get(ORG_COOKIE)?.value;
  const m = v.memberships.find((x) => x.organiserId === wanted) ?? v.memberships[0];
  if (!m || m.role !== "owner") return NextResponse.redirect(`${env.appUrl}/organiser/settings?tab=plan&error=${encodeURIComponent("Only the account owner can change the plan.")}`);
  try {
    return NextResponse.redirect(await startPlanCheckout(m.organiserId, req.nextUrl.searchParams.get("plan") ?? "", v.userId), 303);
  } catch (e) {
    const msg = e instanceof UserError ? e.message : "Billing is unavailable right now.";
    if (!(e instanceof UserError)) console.error(e);
    return NextResponse.redirect(`${env.appUrl}/organiser/settings?tab=plan&error=${encodeURIComponent(msg)}`, 303);
  }
}
