import "server-only";
import type { Db } from "@/lib/db";
import type { FeeRule } from "./engine";

interface Row {
  fee_version_id: string;
  name: string;
  scope: FeeRule["scope"];
  percent_bps: number;
  fixed_cents: number;
  min_cents: number | null;
  max_cents: number | null;
  fee_bearer: FeeRule["bearer"];
  exempt: boolean;
  apply_to_free_tickets: boolean;
  tax_rate_bps: number;
  processing_percent_bps: number;
  processing_fixed_cents: number;
}

/**
 * Pick the fee version that applies right now. Precedence:
 * event override > organiser override > active promotion > country > global.
 * Promotions may be narrowed to a country and/or organiser.
 */
export async function resolveFeeRule(db: Db, ctx: { eventId: string; organiserId: string; country: string }): Promise<FeeRule> {
  const rows = await db<Row[]>`
    select v.id as fee_version_id, c.name, c.scope, v.percent_bps, v.fixed_cents, v.min_cents, v.max_cents, v.fee_bearer,
           v.exempt, v.apply_to_free_tickets, v.tax_rate_bps, v.processing_percent_bps, v.processing_fixed_cents
    from fee_configurations c
    join lateral (select * from fee_versions fv where fv.fee_configuration_id = c.id order by fv.version desc limit 1) v on true
    where c.active
      and (c.starts_at is null or c.starts_at <= now())
      and (c.ends_at is null or c.ends_at > now())
      and (
        (c.scope = 'event' and c.event_id = ${ctx.eventId}) or
        (c.scope = 'organiser' and c.organiser_id = ${ctx.organiserId}) or
        (c.scope = 'promotional' and (c.country is null or c.country = ${ctx.country}) and (c.organiser_id is null or c.organiser_id = ${ctx.organiserId}) and (c.event_id is null or c.event_id = ${ctx.eventId})) or
        (c.scope = 'country' and c.country = ${ctx.country}) or
        (c.scope = 'global')
      )
    order by case c.scope when 'event' then 1 when 'organiser' then 2 when 'promotional' then 3 when 'country' then 4 else 5 end,
             c.created_at desc
    limit 1`;
  const r = rows[0];
  if (!r) throw new Error("No active fee configuration. An administrator must create a global fee configuration.");
  return toRule(r);
}

export function toRule(r: Row): FeeRule {
  return {
    feeVersionId: r.fee_version_id,
    configurationName: r.name,
    scope: r.scope,
    percentBps: r.percent_bps,
    fixedCents: r.fixed_cents,
    minCents: r.min_cents,
    maxCents: r.max_cents,
    bearer: r.fee_bearer,
    exempt: r.exempt,
    applyToFreeTickets: r.apply_to_free_tickets,
    taxRateBps: r.tax_rate_bps,
    processingPercentBps: r.processing_percent_bps,
    processingFixedCents: r.processing_fixed_cents,
  };
}
