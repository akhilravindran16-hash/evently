import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { platformOverview, bookingTone } from "@/lib/queries/admin";
import { delta } from "@/lib/queries/organiser";
import { parseRange } from "@/lib/ranges";
import { amount, amountWhole, money, shortDay } from "@/lib/format";
import { RangeSelect } from "@/components/portal/range-select";
import { BarChart } from "@/components/charts/area-chart";
import { Badge } from "@/components/ui/card";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminOverview({ searchParams }: PageProps<"/admin">) {
  const sp = await searchParams;
  const range = parseRange(sp.range);
  const currency = sp.currency === "GBP" ? "GBP" : "EUR";
  const { current: c, previous: p, series, recent, top } = await platformOverview(currency, Number(range));
  const stats = [["Gross volume", c.gross, p.gross], ["Platform revenue", c.revenue, p.revenue], ["Processing costs", c.processing, p.processing], ["Net revenue", c.net, p.net]] as const;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[28px] font-semibold tracking-tight">Platform overview</h1>
        <div className="flex gap-2">
          <div className="flex rounded-xl border border-white/10 bg-surface p-1 text-sm">{(["EUR", "GBP"] as const).map((cur) => <Link key={cur} href={`/admin?currency=${cur}&range=${range}`} className={cur === currency ? "rounded-lg bg-white/10 px-3 py-1.5 font-medium" : "px-3 py-1.5 text-muted"}>{cur}</Link>)}</div>
          <RangeSelect value={range} />
        </div>
      </header>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([l, now, before]) => {
          const d = delta(now, before);
          return (
            <div key={l} className="rounded-2xl border border-white/8 bg-surface p-4">
              <p className="text-sm text-fg/80">{l}</p>
              <p className="mt-2 text-[26px] leading-tight font-semibold tracking-tight tabular-nums">{amountWhole(now, currency)}</p>
              {d ? <p className={d.startsWith("-") ? "mt-1 text-sm font-medium text-danger" : "mt-1 text-sm font-medium text-success"}>{d.replace(/^\+/, "+ ")}</p> : <p className="mt-1 text-sm text-faint">No prior data</p>}
            </div>
          );
        })}
      </section>
      <section aria-label="Finance" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {([
          ["Refunds", c.refunds, "Returned to buyers this period"],
          ["Chargebacks", c.chargebacks, "Disputed payments opened this period"],
          ["Organiser liabilities", c.liabilities, "Organisers' share of sales for events still to happen"],
        ] as const).map(([l, v, note]) => (
          <div key={l} className="rounded-2xl border border-edge bg-surface p-4">
            <p className="text-sm text-fg/80">{l}</p>
            <p className="mt-2 text-xl font-semibold tabular-nums">{amountWhole(v, currency)}</p>
            <p className="mt-1 text-xs text-muted">{note}</p>
          </div>
        ))}
      </section>
      <section aria-label="Platform revenue">
        <BarChart label="Platform net revenue and processing costs" format={{ currency }} series={["Net revenue", "Processing costs"]} data={series.map((s) => ({ label: shortDay(s.d, "Europe/Dublin"), value: Math.max(0, s.net), value2: s.processing }))} />
      </section>
      <div className="grid gap-8 lg:grid-cols-2">
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Recent bookings</h2><Link href="/admin/transactions" className="flex items-center text-sm">See all<ChevronRight className="size-4" /></Link></div>
          <ul className="flex flex-col gap-2">
            {recent.map((b) => {
              const t = bookingTone(b.status);
              return <li key={b.id}><Link href={`/admin/transactions/${b.id}`} className="flex items-center gap-4 rounded-xl border border-white/8 bg-surface px-4 py-3 hover:bg-raised"><span className="flex-1 font-medium">#{b.reference}</span><span className="tabular-nums">{money(b.total_cents, b.currency)}</span><Badge tone={t.tone} className="w-24 justify-center">{t.label}</Badge></Link></li>;
            })}
          </ul>
        </section>
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Top events</h2><Link href="/admin/events" className="flex items-center text-sm">See all<ChevronRight className="size-4" /></Link></div>
          <ul className="flex flex-col gap-2">
            {top.map((e) => <li key={e.id}><Link href={`/admin/events?q=${encodeURIComponent(e.title)}`} className="flex items-center justify-between rounded-xl border border-white/8 bg-surface px-4 py-3 hover:bg-raised"><span className="font-medium">{e.title}</span><span className="tabular-nums">{amountWhole(e.gross, e.currency)}</span></Link></li>)}
          </ul>
        </section>
      </div>
    </div>
  );
}
