"use client";
import { useMemo, useState } from "react";
import { calculateFees, type FeeRule } from "@/lib/fees/engine";
import { Field, Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/cn";

const fmt = (c: number, cur: string) => new Intl.NumberFormat("en-IE", { style: "currency", currency: cur }).format(c / 100);

export interface RuleOption { id: string; label: string; currency: string; rule: FeeRule }

/** Live what-if calculator using the same pure engine as checkout. */
export function FeeCalculator({ rules }: { rules: RuleOption[] }) {
  const [ruleId, setRuleId] = useState(rules[0]?.id ?? "custom");
  const base = rules.find((r) => r.id === ruleId) ?? rules[0];
  const [price, setPrice] = useState("20");
  const [qty, setQty] = useState("2");
  const [discount, setDiscount] = useState("0");
  const [override, setOverride] = useState<Partial<FeeRule>>({});
  const rule: FeeRule = { ...base.rule, ...override, scope: Object.keys(override).length ? "simulation" : base.rule.scope };
  const result = useMemo(() => {
    try {
      return calculateFees({ currency: base.currency, rule, discountCents: Math.round(Number(discount || 0) * 100), lines: [{ ticketTypeId: "t", name: "Ticket", unitPriceCents: Math.round(Number(price || 0) * 100), quantity: Math.max(1, Math.floor(Number(qty) || 1)) }] });
    } catch (e) { return (e as Error).message; }
  }, [rule, price, qty, discount, base.currency]);
  const num = (k: keyof FeeRule, factor: number) => ({ value: override[k] != null ? String(Number(override[k]) / factor) : String(Number(base.rule[k] ?? 0) / factor), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setOverride((o) => ({ ...o, [k]: Math.round(Number(e.target.value || 0) * factor) })) });
  const cur = base.currency;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <div className="flex flex-col gap-4">
        <Field label="Start from rule" htmlFor="rule"><Select id="rule" value={ruleId} onChange={(e) => { setRuleId(e.target.value); setOverride({}); }}>{rules.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label={`Ticket price (${cur})`} htmlFor="cp"><Input id="cp" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
          <Field label="Tickets" htmlFor="cq"><Input id="cq" type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Field label="Discount" htmlFor="cd"><Input id="cd" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
        </div>
        <p className="text-sm font-medium text-muted">Try different settings{Object.keys(override).length ? <button type="button" onClick={() => setOverride({})} className="ml-3 text-accent">Reset</button> : null}</p>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Percent %" htmlFor="op"><Input id="op" inputMode="decimal" {...num("percentBps", 100)} /></Field>
          <Field label="Fixed / ticket" htmlFor="of"><Input id="of" inputMode="decimal" {...num("fixedCents", 100)} /></Field>
          <Field label="VAT on fee %" htmlFor="ot"><Input id="ot" inputMode="decimal" {...num("taxRateBps", 100)} /></Field>
        </div>
        <Field label="Who pays the fee" htmlFor="ob"><Select id="ob" value={rule.bearer} onChange={(e) => setOverride((o) => ({ ...o, bearer: e.target.value as FeeRule["bearer"] }))}><option value="customer">Customer (added at checkout)</option><option value="organiser">Organiser (taken from payout)</option><option value="platform">Platform (absorbed)</option></Select></Field>
      </div>
      <div className="rounded-card border border-white/10 bg-raised/40 p-5">
        {typeof result === "string" ? <p className="text-danger">{result}</p> : (
          <dl className="flex flex-col gap-2 text-sm">
            {[
              ["Tickets (face value)", result.subtotalCents], ["Discount", -result.discountCents], ["Booking fee shown to buyer", result.customerFeeCents],
              ["Buyer pays", result.totalCents, "strong"], ["—", 0, "sep"],
              ["Platform commission (ex VAT)", result.commissionCents], ["VAT on commission", result.commissionTaxCents], ["Application fee kept by platform", result.applicationFeeCents],
              ["Organiser receives", result.organiserNetCents, "strong"], ["—", 0, "sep"],
              ["Estimated card processing (platform cost)", -result.processingEstimateCents], ["Platform net (ex VAT)", result.platformNetCents, "strong"],
              ...(result.absorbedCommissionCents ? [["Commission absorbed by platform", result.absorbedCommissionCents] as const] : []),
            ].map(([l, v, k], i) => k === "sep" ? <hr key={i} className="my-1 border-white/10" /> : (
              <div key={String(l)} className={cn("flex justify-between", k === "strong" && "text-base font-semibold")}><dt className={k === "strong" ? "" : "text-muted"}>{l}</dt><dd className={cn("tabular-nums", typeof v === "number" && v < 0 && "text-muted")}>{fmt(Number(v), cur)}</dd></div>
            ))}
            {result.platformNetCents < 0 ? <p className="mt-2 rounded-xl bg-danger/15 p-3 text-danger">The platform loses money on this order: processing costs exceed commission.</p> : null}
          </dl>
        )}
      </div>
    </div>
  );
}
