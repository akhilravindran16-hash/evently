"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, KeyRound, Tag } from "lucide-react";
import { QuantityStepper } from "@/components/ui/quantity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { money, moneyExact } from "@/lib/format";
import { cn } from "@/lib/cn";
import { SeatPicker, TIER_COLOURS, type PickerSeat, type PickerSection, type PickerState, type PickerTable } from "./seat-picker";

interface T {
  id: string; name: string; description: string; kind: string; price_cents: number; currency: string; admits: number;
  min_per_order: number; max_per_order: number; sales_start: string | null; sales_end: string | null; remaining: number;
}
interface Quote { subtotalCents: number; discountCents: number; feeCents: number; feeTaxCents: number; totalCents: number; ticketCount: number; promoError: string | null; error?: string }

export function TicketSelector({ event, types, accessCode, canUseCode, seatMap }: {
  event: { id: string; slug: string; currency: string }; types: T[]; accessCode: string | null; canUseCode: boolean;
  seatMap?: { sections: PickerSection[]; seats: PickerSeat[]; tables: PickerTable[] } | null;
}) {
  const router = useRouter();
  const [stepperQty, setQty] = useState<Record<string, number>>({});
  const [seatIds, setSeatIds] = useState<string[]>([]);
  const [tableIds, setTableIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  // Live states, refreshed while the buyer is choosing.
  const [live, setLive] = useState<{ seats: Record<string, PickerState>; tables: Record<string, PickerState> } | null>(null);
  const mapSeats = useMemo(() => (seatMap?.seats ?? []).map((s) => (live?.seats[s.id] ? { ...s, state: live.seats[s.id] } : s)), [seatMap, live]);
  const mapTables = useMemo(() => (seatMap?.tables ?? []).map((t) => (live?.tables[t.id] ? { ...t, state: live.tables[t.id] } : t)), [seatMap, live]);
  const seatById = useMemo(() => new Map(mapSeats.map((s) => [s.id, s])), [mapSeats]);
  const tableById = useMemo(() => new Map(mapTables.map((t) => [t.id, t])), [mapTables]);
  // Tiers drawn on the map are chosen there; the rest (standing, GA) use steppers.
  const mapTiers = useMemo(() => new Set([...mapSeats, ...mapTables].map((x) => x.tier).filter(Boolean) as string[]), [mapSeats, mapTables]);
  const stepperTypes = seatMap ? types.filter((t) => !mapTiers.has(t.id)) : types;
  // One ticket per picked seat (priced by its tier), a whole table per picked table, plus steppers.
  const qty = useMemo(() => {
    if (!seatMap) return stepperQty;
    const q: Record<string, number> = {};
    for (const [k, v] of Object.entries(stepperQty)) if (!mapTiers.has(k)) q[k] = v;
    for (const id of seatIds) { const t = seatById.get(id)?.tier; if (t) q[t] = (q[t] ?? 0) + 1; }
    for (const id of tableIds) { const t = tableById.get(id); if (t?.tier) q[t.tier] = (q[t.tier] ?? 0) + t.seats; }
    return q;
  }, [seatMap, stepperQty, seatIds, tableIds, seatById, tableById, mapTiers]);

  useEffect(() => {
    if (!seatMap) return;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/events/${event.id}/seats`, { cache: "no-store" });
        if (res.ok && !stop) setLive(await res.json());
      } catch { /* offline: keep the last known map */ }
    };
    const iv = setInterval(tick, 15000);
    const onFocus = () => { if (document.visibilityState === "visible") void tick(); };
    document.addEventListener("visibilitychange", onFocus);
    return () => { stop = true; clearInterval(iv); document.removeEventListener("visibilitychange", onFocus); };
  }, [seatMap, event.id]);

  // Someone else took a seat or table you'd picked: drop it and say so.
  const [lastLive, setLastLive] = useState(live);
  if (live !== lastLive) {
    setLastLive(live);
    if (live) {
      const lostSeats = seatIds.filter((id) => live.seats[id] && live.seats[id] !== "available");
      const lostTables = tableIds.filter((id) => live.tables[id] && live.tables[id] !== "available");
      if (lostSeats.length) setSeatIds((ids) => ids.filter((id) => !lostSeats.includes(id)));
      if (lostTables.length) setTableIds((ids) => ids.filter((id) => !lostTables.includes(id)));
      if (lostSeats.length || lostTables.length) setNotice(`Sorry, ${lostSeats.length + lostTables.length === 1 ? "one of your picks was" : "some of your picks were"} just taken by someone else. Please choose again.`);
    }
  }
  const toggleTable = (id: string) => {
    const t = tableById.get(id);
    setNotice(null);
    // One table per price tier in an order; picking another of the same tier swaps it.
    setTableIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids.filter((x) => tableById.get(x)?.tier !== t?.tier), id]));
  };
  const maxSeats = Math.min(10, ...types.map((t) => t.max_per_order));
  const [promo, setPromo] = useState("");
  const [promoDraft, setPromoDraft] = useState("");
  const [sheet, setSheet] = useState<null | "promo" | "code">(null);
  const [codeDraft, setCodeDraft] = useState(accessCode ?? "");
  const [fetchedQuote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState(false);
  const items = useMemo(() => Object.entries(qty).filter(([, q]) => q > 0).map(([ticketTypeId, quantity]) => ({ ticketTypeId, quantity })), [qty]);
  const count = items.reduce((a, i) => a + i.quantity, 0);
  const quote = items.length ? fetchedQuote : null;
  const [now] = useState(() => Date.now());

  useEffect(() => {
    if (items.length === 0) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch("/api/checkout/quote", { method: "POST", signal: ctrl.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId: event.id, items, promoCode: promo || null }) });
        setQuote(await res.json());
      } catch {
        /* aborted */
      } finally {
        setLoading(false);
      }
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [items, promo, event.id]);

  const proceed = () => {
    const p = new URLSearchParams({ e: event.slug, items: items.map((i) => `${i.ticketTypeId}:${i.quantity}`).join(",") });
    if (promo && !quote?.promoError) p.set("promo", promo);
    if (accessCode) p.set("code", accessCode);
    if (seatMap) { p.set("seats", seatIds.join(",")); p.set("tables", tableIds.join(",")); }
    router.push(`/checkout?${p}`);
  };

  return (
    <div className="flex flex-1 flex-col gap-3 pb-40 md:pb-6">
      {types.length === 0 ? <p className="rounded-card bg-surface p-5 text-muted">No tickets are available right now.</p> : null}
      {seatMap ? (
        <>
          <SeatPicker seats={mapSeats} tables={mapTables} sections={seatMap.sections} tiers={types} selected={seatIds} selectedTables={tableIds} max={maxSeats}
            onToggle={(id) => { setNotice(null); setSeatIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])); }} onToggleTable={toggleTable} />
          {notice ? <p role="alert" className="rounded-card border border-danger/40 bg-danger/10 p-4 text-sm text-danger">{notice}</p> : null}
          <div className="rounded-card border border-edge bg-surface p-5" aria-live="polite">
            <p className="font-semibold">{mapTables.length && !mapSeats.length ? "Your table" : "Your selection"}</p>
            {seatIds.length === 0 && tableIds.length === 0 ? <p className="mt-1 text-sm text-muted">Tap {mapSeats.length ? "seats" : ""}{mapSeats.length && mapTables.length ? " or " : ""}{mapTables.length ? "a table" : ""} on the map to pick. The colour shows the price.</p> : (
              <ul className="mt-3 flex flex-wrap gap-2">
                {tableIds.map((id) => {
                  const tb = tableById.get(id)!;
                  const ti = types.findIndex((t) => t.id === tb.tier);
                  const tt = types[ti];
                  return (
                    <li key={id}>
                      <button onClick={() => toggleTable(id)} aria-label={`Remove table ${tb.label}`} className="flex items-center gap-2 rounded-full bg-raised py-1.5 pr-3 pl-2 text-sm">
                        <span className="size-3 rounded-full" style={{ background: TIER_COLOURS[ti % TIER_COLOURS.length] }} />
                        Table {tb.label} · {tb.seats} seats<span className="text-faint">{tt ? (tt.price_cents === 0 ? "Free" : moneyExact(tt.price_cents * tb.seats, tt.currency)) : ""}</span>
                        <span aria-hidden className="text-faint">×</span>
                      </button>
                    </li>
                  );
                })}
                {seatIds.map((id) => {
                  const st = seatById.get(id)!;
                  const ti = types.findIndex((t) => t.id === st.tier);
                  return (
                    <li key={id}>
                      <button onClick={() => setSeatIds((s) => s.filter((x) => x !== id))} aria-label={`Remove row ${st.row} seat ${st.number}`}
                        className="flex items-center gap-2 rounded-full bg-raised py-1.5 pr-3 pl-2 text-sm">
                        <span className="size-3 rounded-full" style={{ background: TIER_COLOURS[ti % TIER_COLOURS.length] }} />
                        Row {st.row} · Seat {st.number}<span className="text-faint">{types[ti] ? (types[ti].price_cents === 0 ? "Free" : moneyExact(types[ti].price_cents, types[ti].currency)) : ""}</span>
                        <span aria-hidden className="text-faint">×</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      ) : null}
      {seatMap && stepperTypes.length ? <p className="mt-3 font-semibold">{mapSeats.length || mapTables.length ? "Standing and other tickets" : "Tickets"}</p> : null}
      {stepperTypes.map((t) => {
        const notYet = t.sales_start && new Date(t.sales_start).getTime() > now;
        const ended = t.sales_end && new Date(t.sales_end).getTime() <= now;
        const soldOut = t.remaining <= 0;
        const disabled = Boolean(notYet || ended || soldOut);
        const q = qty[t.id] ?? 0;
        const max = Math.min(t.max_per_order, t.remaining);
        return (
          <div key={t.id} className={cn("flex items-center gap-4 rounded-card bg-surface p-5 ring-1 transition", q > 0 ? "ring-accent" : "ring-transparent", disabled && "opacity-55")}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{t.name}</p>
              <p className="text-lg font-semibold">{t.price_cents === 0 ? "Free" : moneyExact(t.price_cents, t.currency)}{t.admits > 1 ? <span className="ml-1 text-sm font-normal text-muted">· admits {t.admits}</span> : null}</p>
              <p className="mt-1 text-sm text-muted">
                {soldOut ? "Sold out" : notYet ? `On sale ${new Date(t.sales_start!).toLocaleString("en-IE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ended ? "Sales ended" : t.description || (t.remaining <= 10 ? `Only ${t.remaining} left` : "")}
              </p>
            </div>
            <QuantityStepper
              label={t.name}
              value={q}
              max={max}
              disabled={disabled}
              onChange={(v) => setQty((s) => ({ ...s, [t.id]: v > 0 && v < t.min_per_order ? (v > q ? t.min_per_order : 0) : v }))}
            />
          </div>
        );
      })}

      <button onClick={() => { setPromoDraft(promo); setSheet("promo"); }} className="flex items-center gap-3 rounded-card bg-surface px-5 py-4 text-left">
        <Tag className="size-5 text-muted" />
        <span className="flex-1">{promo ? <>Promo <span className="font-semibold">{promo.toUpperCase()}</span>{quote?.promoError ? <span className="block text-sm text-danger">{quote.promoError}</span> : quote?.discountCents ? <span className="block text-sm text-accent">−{money(quote.discountCents, event.currency)}</span> : null}</> : "Have a promo code?"}</span>
        <ChevronRight className="size-5 text-muted" />
      </button>
      {canUseCode ? (
        <button onClick={() => setSheet("code")} className="flex items-center gap-3 rounded-card bg-surface p-5 text-left">
          <KeyRound className="size-5 text-muted" />
          <span className="flex-1">{accessCode ? <>Access code <span className="font-semibold">{accessCode}</span></> : "Unlock hidden tickets with an access code"}</span>
          <ChevronRight className="size-5 text-muted" />
        </button>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-30 bg-ink px-5 pb-safe md:static md:mt-4 md:bg-transparent md:px-0 md:pb-0">
        <div className="mx-auto max-w-xl border-t border-white/10 pt-5" />
        <div className="mx-auto flex max-w-xl flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-muted">{count ? `Total (${count} ticket${count === 1 ? "" : "s"})` : "Total"}</span>
            <span className={cn("text-2xl font-semibold tabular-nums", loading && "opacity-50")}>{quote && !quote.error ? moneyExact(quote.totalCents, event.currency) : moneyExact(0, event.currency)}</span>
          </div>
          {quote && !quote.error && quote.feeCents > 0 ? (
            <p className="-mt-2 text-right text-xs text-muted">Includes {moneyExact(quote.feeCents, event.currency)} booking fee{quote.feeTaxCents ? ` (incl. ${moneyExact(quote.feeTaxCents, event.currency)} VAT)` : ""}</p>
          ) : null}
          {quote?.error ? <p className="text-sm text-danger">{quote.error}</p> : null}
          <Button size="lg" disabled={count === 0 || loading || Boolean(quote?.error)} onClick={proceed}>Continue to checkout</Button>
        </div>
      </div>

      <Sheet open={sheet === "promo"} onClose={() => setSheet(null)} title="Promo code">
        <form onSubmit={(e) => { e.preventDefault(); setPromo(promoDraft.trim()); setSheet(null); }} className="flex flex-col gap-3">
          <Input autoFocus value={promoDraft} onChange={(e) => setPromoDraft(e.target.value)} placeholder="Enter code" autoCapitalize="characters" maxLength={40} />
          <div className="flex gap-3">
            {promo ? <Button type="button" variant="secondary" className="flex-1" onClick={() => { setPromo(""); setSheet(null); }}>Remove</Button> : null}
            <Button className="flex-1">Apply</Button>
          </div>
        </form>
      </Sheet>
      <Sheet open={sheet === "code"} onClose={() => setSheet(null)} title="Access code">
        <form onSubmit={(e) => { e.preventDefault(); router.replace(`/event/${event.slug}/tickets?code=${encodeURIComponent(codeDraft.trim())}`); setSheet(null); }} className="flex flex-col gap-3">
          <Input autoFocus value={codeDraft} onChange={(e) => setCodeDraft(e.target.value)} placeholder="Enter access code" maxLength={40} />
          <Button>Unlock tickets</Button>
        </form>
      </Sheet>
    </div>
  );
}
