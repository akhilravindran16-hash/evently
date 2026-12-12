import { describe, expect, it } from "vitest";
import { allocate, applyBps, calculateFees, perTicketNetPrices, planRefund, type FeeRule } from "@/lib/fees/engine";

const rule = (over: Partial<FeeRule> = {}): FeeRule => ({
  feeVersionId: null,
  configurationName: "test",
  scope: "global",
  percentBps: 500,
  fixedCents: 50,
  minCents: null,
  maxCents: null,
  bearer: "customer",
  exempt: false,
  applyToFreeTickets: false,
  taxRateBps: 0,
  processingPercentBps: 150,
  processingFixedCents: 25,
  ...over,
});
const line = (price: number, qty = 1, id = "t1") => ({ ticketTypeId: id, name: id, unitPriceCents: price, quantity: qty });

describe("fee engine", () => {
  it("matches the spec example: €25 at 5% + €0.50 = €1.75", () => {
    const b = calculateFees({ currency: "EUR", lines: [line(2500)], rule: rule() });
    expect(b.commissionCents).toBe(175);
    expect(b.customerFeeCents).toBe(175);
    expect(b.totalCents).toBe(2675);
    expect(b.organiserNetCents).toBe(2500);
    expect(b.applicationFeeCents).toBe(175);
  });

  it("customer pays: fee added on top, organiser keeps face value", () => {
    const b = calculateFees({ currency: "EUR", lines: [line(2000, 2)], rule: rule() });
    expect(b.commissionCents).toBe(200 + 100);
    expect(b.totalCents).toBe(4300);
    expect(b.organiserNetCents).toBe(4000);
  });

  it("organiser pays: price unchanged, fee deducted from organiser", () => {
    const b = calculateFees({ currency: "EUR", lines: [line(2000, 2)], rule: rule({ bearer: "organiser" }) });
    expect(b.customerFeeCents).toBe(0);
    expect(b.totalCents).toBe(4000);
    expect(b.applicationFeeCents).toBe(300);
    expect(b.organiserNetCents).toBe(3700);
  });

  it("platform absorbs: nobody is charged, absorbed amount reported, processing is a platform cost", () => {
    const b = calculateFees({ currency: "EUR", lines: [line(2000, 2)], rule: rule({ bearer: "platform" }) });
    expect(b.totalCents).toBe(4000);
    expect(b.applicationFeeCents).toBe(0);
    expect(b.organiserNetCents).toBe(4000);
    expect(b.absorbedCommissionCents).toBe(300);
    expect(b.platformNetCents).toBe(-(60 + 25));
  });

  it("zero commission and exemptions produce no fee", () => {
    expect(calculateFees({ currency: "EUR", lines: [line(2000)], rule: rule({ percentBps: 0, fixedCents: 0 }) }).commissionCents).toBe(0);
    expect(calculateFees({ currency: "EUR", lines: [line(2000)], rule: rule({ exempt: true }) }).commissionCents).toBe(0);
  });

  it("free tickets carry no fee by default and are flagged free", () => {
    const b = calculateFees({ currency: "EUR", lines: [line(0, 3)], rule: rule() });
    expect(b.commissionCents).toBe(0);
    expect(b.isFree).toBe(true);
    expect(b.processingEstimateCents).toBe(0);
  });

  it("applies min and max per ticket", () => {
    const min = calculateFees({ currency: "EUR", lines: [line(500, 2)], rule: rule({ percentBps: 100, fixedCents: 0, minCents: 99 }) });
    expect(min.commissionCents).toBe(198);
    const max = calculateFees({ currency: "EUR", lines: [line(100000)], rule: rule({ maxCents: 1500 }) });
    expect(max.commissionCents).toBe(1500);
  });

  it("charges VAT on the platform fee", () => {
    const b = calculateFees({ currency: "EUR", lines: [line(2500)], rule: rule({ taxRateBps: 2300 }) });
    expect(b.commissionTaxCents).toBe(40); // 175 * 23% = 40.25
    expect(b.customerFeeCents).toBe(215);
    expect(b.totalCents).toBe(2715);
  });

  it("applies promo discounts before commission and allocates them across lines", () => {
    const b = calculateFees({ currency: "EUR", lines: [line(3000, 1, "a"), line(1000, 1, "b")], discountCents: 1000, rule: rule() });
    expect(b.lines.map((l) => l.lineDiscountCents)).toEqual([750, 250]);
    expect(b.ticketNetCents).toBe(3000);
    expect(b.commissionCents).toBe(113 + 50 + 38 + 50);
  });

  it("never charges an organiser more than the line revenue", () => {
    const b = calculateFees({ currency: "EUR", lines: [line(30)], rule: rule({ bearer: "organiser", fixedCents: 100 }) });
    expect(b.applicationFeeCents).toBeLessThanOrEqual(30);
    expect(b.organiserNetCents).toBeGreaterThanOrEqual(0);
  });

  it("estimates processing separately from commission", () => {
    const b = calculateFees({ currency: "EUR", lines: [line(2500)], rule: rule() });
    expect(b.processingEstimateCents).toBe(applyBps(2675, 150) + 25);
    expect(b.platformNetCents).toBe(175 - b.processingEstimateCents);
  });

  it("rejects invalid input", () => {
    expect(() => calculateFees({ currency: "EUR", lines: [line(-1)], rule: rule() })).toThrow();
    expect(() => calculateFees({ currency: "EUR", lines: [line(100, 0)], rule: rule() })).toThrow();
    expect(() => calculateFees({ currency: "EUR", lines: [], rule: rule() })).toThrow();
    expect(() => calculateFees({ currency: "EUR", lines: [line(100)], rule: rule({ percentBps: 20000 }) })).toThrow();
  });
});

describe("helpers", () => {
  it("rounds half up", () => {
    expect(applyBps(25, 500)).toBe(1); // 1.25
    expect(applyBps(30, 500)).toBe(2); // 1.5
  });
  it("allocates exactly", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(0, [1, 2])).toEqual([0, 0]);
  });
  it("splits line prices per ticket to the cent", () => {
    const b = calculateFees({ currency: "EUR", lines: [line(1000, 3)], discountCents: 1, rule: rule() });
    const p = perTicketNetPrices(b).get("t1")!;
    expect(p.reduce((a, c) => a + c, 0)).toBe(2999);
  });
});

describe("refund planning", () => {
  const b = calculateFees({ currency: "EUR", lines: [line(2500, 2)], rule: rule() }); // fee 350, total 5350

  it("customer-initiated refund keeps the customer's booking fee", () => {
    const r = planRefund(b, { ticketPortionCents: 2500, alreadyRefundedTicketCents: 0, includeFees: false });
    expect(r.amountCents).toBe(2500);
    expect(r.applicationFeeRefundCents).toBe(0);
    expect(r.organiserReversalCents).toBe(2500);
  });

  it("cancellation refund returns everything and reconciles across partial refunds", () => {
    const r1 = planRefund(b, { ticketPortionCents: 2500, alreadyRefundedTicketCents: 0, includeFees: true });
    const r2 = planRefund(b, { ticketPortionCents: 2500, alreadyRefundedTicketCents: 2500, includeFees: true });
    expect(r1.amountCents + r2.amountCents).toBe(b.totalCents);
    expect(r1.commissionReversalCents + r2.commissionReversalCents).toBe(b.commissionCents);
    expect(r1.organiserReversalCents + r2.organiserReversalCents).toBe(b.organiserNetCents);
  });

  it("organiser-paid commission is handed back on refunded revenue", () => {
    const o = calculateFees({ currency: "EUR", lines: [line(2500, 2)], rule: rule({ bearer: "organiser" }) });
    const r = planRefund(o, { ticketPortionCents: 5000, alreadyRefundedTicketCents: 0, includeFees: false });
    expect(r.amountCents).toBe(5000);
    expect(r.applicationFeeRefundCents).toBe(o.applicationFeeCents);
    expect(r.organiserReversalCents).toBe(o.organiserNetCents);
  });

  it("refuses to refund more than was paid", () => {
    expect(() => planRefund(b, { ticketPortionCents: 5001, alreadyRefundedTicketCents: 0, includeFees: false })).toThrow();
  });
});
