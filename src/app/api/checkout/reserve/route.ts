import { NextResponse } from "next/server";
import { z } from "zod";
import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { getSession } from "@/lib/auth/session";
import { releaseBooking, reserveBooking } from "@/lib/booking/engine";
import { startPayment } from "@/lib/payments/service";
import { sendBookingConfirmation } from "@/lib/email/templates";
import { UserError } from "@/lib/errors";
import { rateLimit } from "@/lib/security/rate-limit";
import { hashIp } from "@/lib/security/crypto";

const schema = z.object({
  eventId: z.string().uuid(),
  items: z.array(z.object({ ticketTypeId: z.string().uuid(), quantity: z.number().int().min(1).max(100), seatIds: z.array(z.string().uuid()).max(100).optional(), tableId: z.string().uuid().optional() })).min(1).max(20),
  promoCode: z.string().trim().max(40).nullish(),
  accessCode: z.string().trim().max(40).nullish(),
  buyer: z.object({ email: z.string().trim().email().max(254), fullName: z.string().trim().min(2).max(120), phone: z.string().trim().max(40).nullish() }),
  marketingConsent: z.boolean().optional(),
  idempotencyKey: z.string().min(16).max(80),
});

/**
 * Reserve tickets and, for paid orders, create the payment. Tickets are only
 * issued here for free registrations; paid tickets are issued after the
 * payment provider confirms the payment server-side.
 */
export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ipHash = hashIp(ip);
  if (!(await rateLimit(`reserve:${ipHash}`, 20, 600))) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes." }, { status: 429 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Please check your details and try again." }, { status: 400 });
  const d = parsed.data;
  const session = await getSession();
  if (!(await rateLimit(`reserve-email:${d.buyer.email.toLowerCase()}`, 10, 600))) return NextResponse.json({ error: "Too many attempts for this email. Please wait a few minutes." }, { status: 429 });

  const store = await cookies();
  const utm = store.get("ev_utm")?.value;
  try {
    const r = await reserveBooking({
      eventId: d.eventId,
      items: d.items,
      promoCode: d.promoCode,
      accessCode: d.accessCode,
      buyer: d.buyer,
      userId: session?.userId ?? null,
      idempotencyKey: `web:${d.idempotencyKey}`,
      ipHash,
      source: utm ? { utm } : {},
    });
    if (session && d.marketingConsent !== undefined) {
      await sql`update profiles set marketing_consent = ${d.marketingConsent} where id = ${session.userId}`;
      await sql`insert into consent_records (user_id, kind, granted) values (${session.userId}, 'marketing', ${d.marketingConsent})`;
    }
    await sql`insert into analytics_events (kind, event_id, user_id) values ('checkout_start', ${d.eventId}, null)`;

    if (r.guestToken) {
      // Lets this browser open the guest booking without the link from the email.
      store.set(`ev_g_${r.reference}`, r.guestToken, { httpOnly: true, secure: env.isProduction, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
    }

    if (r.status === "confirmed") {
      await sendBookingConfirmation(r.bookingId).catch((e) => console.error("email", e));
      return NextResponse.json({ reference: r.reference, status: "confirmed" });
    }
    if (r.status !== "awaiting_payment") {
      return NextResponse.json({ error: "This reservation is no longer active. Please start again." }, { status: 409 });
    }
    let payment;
    try {
      payment = await startPayment(r.bookingId);
    } catch (err) {
      // Don't hold inventory for a booking that can't be paid for.
      await releaseBooking(r.bookingId, "failed");
      throw err;
    }
    return NextResponse.json({
      reference: r.reference,
      status: r.status,
      clientSecret: payment.clientSecret,
      expiresAt: r.expiresAt,
      totalCents: r.totalCents,
      currency: r.currency,
    });
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    console.error("reserve failed", e);
    return NextResponse.json({ error: "We couldn't reserve your tickets. Please try again." }, { status: 500 });
  }
}
