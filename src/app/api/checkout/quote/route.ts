import { NextResponse } from "next/server";
import { z } from "zod";
import { quoteBooking } from "@/lib/booking/quote";
import { UserError } from "@/lib/errors";
import { rateLimit } from "@/lib/security/rate-limit";
import { hashIp } from "@/lib/security/crypto";

const schema = z.object({
  eventId: z.string().uuid(),
  items: z.array(z.object({ ticketTypeId: z.string().uuid(), quantity: z.number().int().min(0).max(100) })).max(20),
  promoCode: z.string().max(40).nullish(),
});

export async function POST(req: Request) {
  const ip = hashIp(req.headers.get("x-forwarded-for")?.split(",")[0]);
  if (!(await rateLimit(`quote:${ip}`, 120, 60))) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    const { fees, promoError } = await quoteBooking(parsed.data);
    return NextResponse.json({
      promoError,
      currency: fees.currency,
      subtotalCents: fees.subtotalCents,
      discountCents: fees.discountCents,
      feeCents: fees.customerFeeCents,
      feeTaxCents: fees.rule.bearer === "customer" ? fees.commissionTaxCents : 0,
      totalCents: fees.totalCents,
      ticketCount: fees.ticketCount,
      bearer: fees.rule.bearer,
    });
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
