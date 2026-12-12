/**
 * Platform fee calculation engine.
 *
 * Pure and deterministic: no I/O, integer minor units only. The server calls
 * this with the fee version that applies to a booking, stores the full result
 * as the booking's fee snapshot, and never recalculates it afterwards.
 */

export type FeeBearer = "customer" | "organiser" | "platform";

export interface FeeRule {
  feeVersionId: string | null;
  configurationName: string;
  scope: "global" | "country" | "organiser" | "event" | "promotional" | "simulation";
  percentBps: number; // 500 = 5%
  fixedCents: number; // per ticket
  minCents: number | null; // per ticket, applied to paid tickets
  maxCents: number | null; // per ticket
  bearer: FeeBearer;
  exempt: boolean;
  applyToFreeTickets: boolean;
  taxRateBps: number; // VAT charged on the platform fee
  processingPercentBps: number; // estimated provider cost, per transaction
  processingFixedCents: number;
}

export interface FeeLineInput {
  ticketTypeId: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
}

export interface FeeLineResult extends FeeLineInput {
  lineSubtotalCents: number;
  lineDiscountCents: number;
  lineNetCents: number; // after discount
  lineCommissionCents: number;
}

export interface FeeBreakdown {
  engineVersion: 1;
  currency: string;
  rule: FeeRule;
  lines: FeeLineResult[];
  ticketCount: number;
  subtotalCents: number; // face value
  discountCents: number;
  ticketNetCents: number; // face value after discount
  commissionCents: number; // platform commission before tax (what the rule produces)
  commissionTaxCents: number;
  absorbedCommissionCents: number; // commission waived because the platform absorbs it
  customerFeeCents: number; // fee line shown to the customer (incl. tax)
  totalCents: number; // what the customer pays
  applicationFeeCents: number; // what the platform keeps from the charge
  organiserNetCents: number; // what the organiser receives
  processingEstimateCents: number; // provider cost, borne by the platform
  platformNetCents: number; // commission (ex tax) minus processing
  isFree: boolean;
}

/** Round a * bps / 10000 half-up, for non-negative integers. */
export function applyBps(amount: number, bps: number): number {
  if (!Number.isInteger(amount) || !Number.isInteger(bps)) throw new Error("integers required");
  if (amount < 0 || bps < 0) throw new Error("non-negative values required");
  return Math.floor((amount * bps + 5000) / 10000);
}

/** Split `total` across `weights` proportionally, using largest remainder so parts sum exactly. */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0 || total === 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const parts = raw.map(Math.floor);
  let rest = total - parts.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const o of order) {
    if (rest <= 0) break;
    parts[o.i] += 1;
    rest -= 1;
  }
  return parts;
}

function assertRule(rule: FeeRule) {
  for (const [k, v] of Object.entries({
    percentBps: rule.percentBps,
    fixedCents: rule.fixedCents,
    taxRateBps: rule.taxRateBps,
    processingPercentBps: rule.processingPercentBps,
    processingFixedCents: rule.processingFixedCents,
  })) {
    if (!Number.isInteger(v) || v < 0) throw new Error(`invalid fee rule: ${k}`);
  }
  if (rule.percentBps > 10000) throw new Error("invalid fee rule: percentBps above 100%");
  if (rule.minCents != null && rule.maxCents != null && rule.maxCents < rule.minCents) {
    throw new Error("invalid fee rule: max below min");
  }
}

export function calculateFees(input: {
  currency: string;
  lines: FeeLineInput[];
  discountCents?: number;
  rule: FeeRule;
}): FeeBreakdown {
  const { rule, currency } = input;
  assertRule(rule);
  if (input.lines.length === 0) throw new Error("no ticket lines");
  for (const l of input.lines) {
    if (!Number.isInteger(l.unitPriceCents) || l.unitPriceCents < 0) throw new Error("invalid unit price");
    if (!Number.isInteger(l.quantity) || l.quantity < 1) throw new Error("invalid quantity");
  }

  const subtotals = input.lines.map((l) => l.unitPriceCents * l.quantity);
  const subtotalCents = subtotals.reduce((a, b) => a + b, 0);
  const discountCents = Math.min(Math.max(input.discountCents ?? 0, 0), subtotalCents);
  const discounts = allocate(discountCents, subtotals);

  const lines: FeeLineResult[] = input.lines.map((l, i) => {
    const lineSubtotalCents = subtotals[i];
    const lineDiscountCents = discounts[i];
    const lineNetCents = lineSubtotalCents - lineDiscountCents;
    let lineCommissionCents = 0;
    const isFreeLine = l.unitPriceCents === 0 || lineNetCents === 0;
    if (!rule.exempt && (!isFreeLine || rule.applyToFreeTickets)) {
      lineCommissionCents = applyBps(lineNetCents, rule.percentBps) + rule.fixedCents * l.quantity;
      if (!isFreeLine && rule.minCents != null) lineCommissionCents = Math.max(lineCommissionCents, rule.minCents * l.quantity);
      if (rule.maxCents != null) lineCommissionCents = Math.min(lineCommissionCents, rule.maxCents * l.quantity);
      // An organiser can never be charged more than the ticket revenue for that line.
      if (rule.bearer === "organiser") lineCommissionCents = Math.min(lineCommissionCents, lineNetCents);
    }
    return { ...l, lineSubtotalCents, lineDiscountCents, lineNetCents, lineCommissionCents };
  });

  const ticketCount = input.lines.reduce((a, l) => a + l.quantity, 0);
  const ticketNetCents = subtotalCents - discountCents;
  const ruleCommission = lines.reduce((a, l) => a + l.lineCommissionCents, 0);

  let commissionCents = ruleCommission;
  let absorbedCommissionCents = 0;
  if (rule.bearer === "platform") {
    absorbedCommissionCents = ruleCommission;
    commissionCents = 0;
  }
  let commissionTaxCents = applyBps(commissionCents, rule.taxRateBps);
  if (rule.bearer === "organiser" && commissionCents + commissionTaxCents > ticketNetCents) {
    commissionTaxCents = Math.max(0, ticketNetCents - commissionCents);
  }
  const feeWithTax = commissionCents + commissionTaxCents;

  const customerFeeCents = rule.bearer === "customer" ? feeWithTax : 0;
  const totalCents = ticketNetCents + customerFeeCents;
  const applicationFeeCents = rule.bearer === "platform" ? 0 : feeWithTax;
  const organiserNetCents = totalCents - applicationFeeCents;
  const isFree = totalCents === 0;
  const processingEstimateCents = isFree ? 0 : applyBps(totalCents, rule.processingPercentBps) + rule.processingFixedCents;
  const platformNetCents = commissionCents - processingEstimateCents;

  return {
    engineVersion: 1,
    currency,
    rule,
    lines,
    ticketCount,
    subtotalCents,
    discountCents,
    ticketNetCents,
    commissionCents,
    commissionTaxCents,
    absorbedCommissionCents,
    customerFeeCents,
    totalCents,
    applicationFeeCents,
    organiserNetCents,
    processingEstimateCents,
    platformNetCents,
    isFree,
  };
}

export interface RefundPlan {
  amountCents: number; // refunded to the customer
  ticketPortionCents: number;
  feePortionCents: number; // customer-paid fee returned
  applicationFeeRefundCents: number; // platform fee handed back (provider refund_application_fee)
  commissionReversalCents: number; // reduction in platform commission (ex tax)
  taxReversalCents: number;
  organiserReversalCents: number; // pulled back from the organiser's transfer
  refundApplicationFee: boolean; // provider flag
}

/**
 * Net price per ticket for each line, so a refund of specific tickets refunds
 * exactly what was paid for them. Remainder cents go to the first tickets.
 */
export function perTicketNetPrices(b: FeeBreakdown): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const l of b.lines) {
    const base = Math.floor(l.lineNetCents / l.quantity);
    const extra = l.lineNetCents - base * l.quantity;
    const prices = Array.from({ length: l.quantity }, (_, i) => base + (i < extra ? 1 : 0));
    out.set(l.ticketTypeId, [...(out.get(l.ticketTypeId) ?? []), ...prices]);
  }
  return out;
}

/**
 * Plan a refund of tickets whose combined net price is `ticketPortionCents`.
 *
 * Every component is proportional to the ticket value refunded, which matches
 * how Stripe reverses destination-charge transfers and application fees, and
 * the final refund takes any remainder so totals reconcile to the cent.
 *
 * includeFees: also return the customer's booking fee (e.g. event cancelled).
 * Customer-paid fees are otherwise non-refundable. Organiser-paid commission is
 * always handed back on refunded revenue, so organisers never pay commission
 * on money they did not keep.
 */
export function planRefund(
  b: FeeBreakdown,
  opts: { ticketPortionCents: number; alreadyRefundedTicketCents: number; includeFees: boolean },
): RefundPlan {
  const tp = opts.ticketPortionCents;
  const prev = opts.alreadyRefundedTicketCents;
  if (!Number.isInteger(tp) || tp < 0 || !Number.isInteger(prev) || prev < 0) throw new Error("invalid refund amount");
  if (prev + tp > b.ticketNetCents) throw new Error("refund exceeds ticket value paid");
  const last = prev + tp === b.ticketNetCents;
  const share = (total: number) => {
    if (b.ticketNetCents === 0) return 0;
    const before = Math.floor((total * prev) / b.ticketNetCents);
    const after = last ? total : Math.floor((total * (prev + tp)) / b.ticketNetCents);
    return after - before;
  };

  const feePortionCents = b.rule.bearer === "customer" && opts.includeFees ? share(b.customerFeeCents) : 0;
  const amountCents = tp + feePortionCents;

  let applicationFeeRefundCents = 0;
  let commissionReversalCents = 0;
  if (b.rule.bearer === "organiser" || (b.rule.bearer === "customer" && opts.includeFees)) {
    applicationFeeRefundCents = share(b.applicationFeeCents);
    commissionReversalCents = share(b.commissionCents);
  }
  const taxReversalCents = applicationFeeRefundCents - commissionReversalCents;
  const organiserReversalCents = amountCents - applicationFeeRefundCents;

  return {
    amountCents,
    ticketPortionCents: tp,
    feePortionCents,
    applicationFeeRefundCents,
    commissionReversalCents,
    taxReversalCents,
    organiserReversalCents,
    refundApplicationFee: applicationFeeRefundCents > 0,
  };
}

export function formatMoney(cents: number, currency = "EUR", locale = "en-IE"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: cents % 100 === 0 && Math.abs(cents) >= 100000 ? 0 : 2 }).format(cents / 100);
}
