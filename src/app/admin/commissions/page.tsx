import type { Metadata } from "next";
import { sql } from "@/lib/db";
import { hasAdminRole, requireAdmin } from "@/lib/auth/session";
import { toRule } from "@/lib/fees/resolve";
import { amount } from "@/lib/format";
import { LinkTabs } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/card";
import { FeeCalculator, type RuleOption } from "@/components/admin/fee-calculator";
import { EditFeeButton, NewFeeConfigButton } from "@/components/admin/fee-forms";
import { PlansAdmin } from "@/components/admin/plans-admin";
import { toggleFeeConfig } from "@/app/actions/admin-fees";

const bearerLabel = { customer: "Buyer-paid", organiser: "Organiser-paid", platform: "Platform-absorbed" } as const;
const feeType = (c: { exempt: boolean; percent_bps: number; fixed_cents: number }) =>
  c.exempt || (c.percent_bps === 0 && c.fixed_cents === 0) ? "Zero fee" : c.percent_bps && c.fixed_cents ? "Percentage + fixed" : c.percent_bps ? "Percentage" : "Fixed";

export const metadata: Metadata = { title: "Commissions" };

interface Cfg { id: string; name: string; scope: "global" | "country" | "organiser" | "event" | "promotional"; country: string | null; organiser: string | null; event: string | null; starts_at: Date | null; ends_at: Date | null; active: boolean;
  fee_version_id: string; version: number; percent_bps: number; fixed_cents: number; min_cents: number | null; max_cents: number | null; fee_bearer: "customer" | "organiser" | "platform"; exempt: boolean; apply_to_free_tickets: boolean; tax_rate_bps: number; processing_percent_bps: number; processing_fixed_cents: number; notes: string | null; versions: number; bookings: number; currency: string }

export default async function CommissionsPage({ searchParams }: PageProps<"/admin/commissions">) {
  const v = await requireAdmin();
  const canEdit = hasAdminRole(v, ["super_admin", "finance_admin"]);
  const tab = ["rules", "calculator", "plans", "ledger"].includes(String((await searchParams).tab)) ? String((await searchParams).tab) : "rules";
  const configs = await sql<Cfg[]>`
    select c.id, c.name, c.scope, c.country, o.name as organiser, e.title as event, c.starts_at, c.ends_at, c.active,
           fv.id as fee_version_id, fv.version, fv.percent_bps, fv.fixed_cents, fv.min_cents, fv.max_cents, fv.fee_bearer, fv.exempt, fv.apply_to_free_tickets, fv.tax_rate_bps,
           fv.processing_percent_bps, fv.processing_fixed_cents, fv.notes,
           (select count(*) from fee_versions x where x.fee_configuration_id = c.id)::int as versions,
           (select count(*) from bookings b join fee_versions x on x.id = b.fee_version_id where x.fee_configuration_id = c.id)::int as bookings,
           coalesce((select currency from countries k where k.code = c.country), 'EUR') as currency
    from fee_configurations c left join organisers o on o.id = c.organiser_id left join events e on e.id = c.event_id
    join lateral (select * from fee_versions where fee_configuration_id = c.id order by version desc limit 1) fv on true
    order by c.active desc, array_position(array['global','country','promotional','organiser','event']::fee_scope[], c.scope), c.created_at desc`;
  const countries = await sql<{ code: string; name: string }[]>`select code, name from countries order by enabled desc, name`;
  const ruleOptions: RuleOption[] = configs.filter((c) => c.active).map((c) => ({
    id: c.id, currency: c.currency, label: `${c.name} (v${c.version})`,
    rule: toRule({ ...c, name: c.name }),
  }));
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-[28px] font-semibold tracking-tight">Commissions</h1><p className="mt-1 text-muted">Most specific rule wins: event, organiser, promotion, country, then global. Every change creates a new version; past bookings keep the fee they were sold with.</p></div>
        {canEdit && tab === "rules" ? <NewFeeConfigButton countries={countries} /> : null}
      </div>
      <LinkTabs className="max-w-xl" active={tab} tabs={[{ key: "rules", label: "Fee rules", href: "/admin/commissions" }, { key: "calculator", label: "Calculator", href: "/admin/commissions?tab=calculator" }, { key: "plans", label: "Plans", href: "/admin/commissions?tab=plans" }, { key: "ledger", label: "Ledger", href: "/admin/commissions?tab=ledger" }]} />
      {tab === "rules" ? (
        <ul className="flex flex-col gap-3">
          {configs.map((c) => {
            const target = c.scope === "global" ? "All events" : c.scope === "country" ? c.country : c.scope === "organiser" ? c.organiser : c.scope === "event" ? c.event : [c.country ?? "All countries", c.organiser].filter(Boolean).join(" · ");
            const cur = c.currency;
            return (
              <li key={c.id} className={c.active ? "rounded-card bg-surface p-5" : "rounded-card bg-surface/50 p-5 opacity-60"}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><p className="text-lg font-semibold">{c.name}</p><Badge tone="violet" className="capitalize">{c.scope}</Badge><Badge>{feeType(c)}</Badge><Badge tone={c.fee_bearer === "customer" ? "success" : "warning"}>{bearerLabel[c.fee_bearer]}</Badge>{!c.active ? <Badge>Inactive</Badge> : null}<span className="text-sm text-muted">v{c.version} · {c.bookings} bookings</span></div>
                    <p className="text-sm text-muted">{target}{c.starts_at || c.ends_at ? ` · ${c.starts_at?.toLocaleDateString("en-IE") ?? "now"} → ${c.ends_at?.toLocaleDateString("en-IE") ?? "open"}` : ""}</p>
                  </div>
                  {canEdit ? <div className="flex items-center gap-4">
                    <EditFeeButton configId={c.id} name={c.name} d={{ percent: c.percent_bps / 100, fixed: c.fixed_cents / 100, min: c.min_cents == null ? null : c.min_cents / 100, max: c.max_cents == null ? null : c.max_cents / 100, bearer: c.fee_bearer, tax: c.tax_rate_bps / 100, procPercent: c.processing_percent_bps / 100, procFixed: c.processing_fixed_cents / 100, exempt: c.exempt, applyToFree: c.apply_to_free_tickets }} />
                    {c.scope !== "global" ? <form action={toggleFeeConfig}><input type="hidden" name="configId" value={c.id} /><button className="text-sm text-muted hover:text-fg">{c.active ? "Turn off" : "Turn on"}</button></form> : null}
                  </div> : null}
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
                  <div><dt className="text-muted">Commission</dt><dd className="font-medium">{c.exempt ? "Exempt" : `${c.percent_bps / 100}% + ${amount(c.fixed_cents, cur)}`}</dd></div>
                  <div><dt className="text-muted">Min / max per ticket</dt><dd className="font-medium">{c.min_cents != null ? amount(c.min_cents, cur) : "–"} / {c.max_cents != null ? amount(c.max_cents, cur) : "–"}</dd></div>
                  <div><dt className="text-muted">Paid by</dt><dd className="font-medium">{bearerLabel[c.fee_bearer]}</dd></div>
                  <div><dt className="text-muted">VAT on fee</dt><dd className="font-medium">{c.tax_rate_bps / 100}%</dd></div>
                  <div><dt className="text-muted">Processing est.</dt><dd className="font-medium">{c.processing_percent_bps / 100}% + {amount(c.processing_fixed_cents, cur)}</dd></div>
                </dl>
                {c.notes ? <p className="mt-3 text-sm text-faint">{c.notes}</p> : null}
              </li>
            );
          })}
        </ul>
      ) : tab === "calculator" ? (
        <section className="rounded-card bg-surface p-5 md:p-7"><FeeCalculator rules={ruleOptions} /></section>
      ) : tab === "plans" ? <PlansAdmin canEdit={canEdit} /> : <Ledger />}
    </div>
  );
}

async function Ledger() {
  const rows = await sql<{ id: string; created_at: Date; reference: string; organiser: string; currency: string; commission_cents: number; tax_cents: number; processing_cents: number; bearer: string; version: number | null; config: string | null; refund_id: string | null }[]>`
    select pc.id, pc.created_at, b.reference, o.name as organiser, pc.currency, pc.commission_cents, pc.tax_cents, pc.processing_cents, pc.bearer, fv.version, fc.name as config, pc.refund_id
    from platform_commissions pc join bookings b on b.id = pc.booking_id join organisers o on o.id = pc.organiser_id
    left join fee_versions fv on fv.id = pc.fee_version_id left join fee_configurations fc on fc.id = fv.fee_configuration_id
    where pc.commission_cents <> 0 or pc.tax_cents <> 0 or pc.processing_cents <> 0
    order by pc.created_at desc limit 200`;
  return (
    <div className="overflow-x-auto rounded-card bg-surface">
      <p className="p-4 text-sm text-muted">Append-only. Refunds add negative reversal rows; nothing here can be edited or deleted. <a href="/api/admin/reports?type=commissions" className="text-accent">Export CSV</a></p>
      <table className="w-full min-w-[860px] text-left text-sm">
        <thead className="text-muted"><tr className="border-y border-white/8"><th className="p-3 font-normal">Date</th><th className="font-normal">Booking</th><th className="font-normal">Organiser</th><th className="font-normal">Rule</th><th className="font-normal">Commission</th><th className="font-normal">VAT</th><th className="pr-3 font-normal">Processing</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id} className="border-b border-white/5"><td className="p-3 text-muted">{r.created_at.toLocaleDateString("en-IE")}</td><td className="font-mono text-xs">{r.reference}{r.refund_id ? <Badge tone="warning" className="ml-2 font-sans">Reversal</Badge> : null}</td><td>{r.organiser}</td><td className="text-muted">{r.config} v{r.version}</td>
            <td className="tabular-nums">{amount(r.commission_cents, r.currency)}</td><td className="tabular-nums">{amount(r.tax_cents, r.currency)}</td><td className="pr-3 tabular-nums">{amount(r.processing_cents, r.currency)}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
