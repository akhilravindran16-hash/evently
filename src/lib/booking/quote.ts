import "server-only";
import { sql } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { applyBps, calculateFees, type FeeBreakdown } from "@/lib/fees/engine";
import { resolveFeeRule } from "@/lib/fees/resolve";

/**
 * Price a basket without reserving anything, so the checkout can show every
 * fee before the customer commits. The reservation recomputes the same
 * numbers inside its transaction; the stored snapshot is the source of truth.
 */
export async function quoteBooking(input: { eventId: string; items: { ticketTypeId: string; quantity: number }[]; promoCode?: string | null }): Promise<{ fees: FeeBreakdown; promoError: string | null }> {
  const items = input.items.filter((i) => i.quantity > 0);
  if (items.length === 0) throw new UserError("Choose at least one ticket.");
  const [ev] = await sql<{ id: string; organiser_id: string; country: string; currency: string }[]>`
    select id, organiser_id, country, currency from events where id = ${input.eventId} and status = 'published'`;
  if (!ev) throw new UserError("This event is not on sale.", "not_on_sale", 409);
  const types = await sql<{ id: string; name: string; price_cents: number }[]>`
    select id, name, price_cents from ticket_types where event_id = ${ev.id} and active and id in ${sql(items.map((i) => i.ticketTypeId))}`;
  const byId = new Map(types.map((t) => [t.id, t]));
  const lines = items.map((i) => {
    const t = byId.get(i.ticketTypeId);
    if (!t) throw new UserError("That ticket type is no longer available.", "unavailable", 409);
    return { ticketTypeId: t.id, name: t.name, unitPriceCents: t.price_cents, quantity: i.quantity };
  });
  const subtotal = lines.reduce((a, l) => a + l.unitPriceCents * l.quantity, 0);
  let discount = 0;
  let promoError: string | null = null;
  if (input.promoCode?.trim()) {
    const [p] = await sql<{ kind: string; percent_bps: number | null; amount_cents: number | null; max_redemptions: number | null; redeemed_count: number }[]>`
      select kind, percent_bps, amount_cents, max_redemptions, redeemed_count from promo_codes
      where code = ${input.promoCode.trim()} and active and (event_id is null or event_id = ${ev.id}) and (organiser_id is null or organiser_id = ${ev.organiser_id})
        and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
      order by event_id nulls last, organiser_id nulls last limit 1`;
    if (!p) promoError = "That promo code isn't valid for this event.";
    else if (p.max_redemptions != null && p.redeemed_count >= p.max_redemptions) promoError = "That promo code has been fully redeemed.";
    else discount = p.kind === "percent" ? applyBps(subtotal, p.percent_bps ?? 0) : Math.min(p.amount_cents ?? 0, subtotal);
  }
  const rule = await resolveFeeRule(sql, { eventId: ev.id, organiserId: ev.organiser_id, country: ev.country });
  return { fees: calculateFees({ currency: ev.currency, lines, discountCents: discount, rule }), promoError };
}
