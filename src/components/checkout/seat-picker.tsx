"use client";
import { useEffect, useMemo, useRef } from "react";
import { Check } from "lucide-react";
import { moneyExact } from "@/lib/format";
import { cn } from "@/lib/cn";

export interface PickerSeat { id: string; row: string; number: number; x: number; y: number; tier: string | null; available: boolean; section: string }
export interface PickerTier { id: string; name: string; price_cents: number; currency: string; description: string }

/** Tier colours: distinct on the dark surface and never the lime used for "your seat". */
export const TIER_COLOURS = ["#9b8cff", "#4cc3ff", "#ff8a65", "#f5c451", "#5fe0b0"];
const SEAT_R = 11;
const price = (t: PickerTier) => (t.price_cents === 0 ? "Free" : moneyExact(t.price_cents, t.currency));
const PAD = 40;

export function SeatPicker({
  seats, sections, tiers, selected, onToggle, max,
}: {
  seats: PickerSeat[]; sections: { id: string; name: string }[]; tiers: PickerTier[];
  selected: string[]; onToggle: (id: string) => void; max: number;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const colour = useMemo(() => new Map(tiers.map((t, i) => [t.id, TIER_COLOURS[i % TIER_COLOURS.length]])), [tiers]);
  const tierById = useMemo(() => new Map(tiers.map((t) => [t.id, t])), [tiers]);
  const chosen = useMemo(() => new Set(selected), [selected]);

  const box = useMemo(() => {
    const xs = seats.map((s) => s.x), ys = seats.map((s) => s.y);
    const minX = Math.min(...xs) - PAD - 26, maxX = Math.max(...xs) + PAD + 26;
    const minY = Math.min(...ys) - 126, maxY = Math.max(...ys) + PAD;
    return { minX, minY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2 };
  }, [seats]);

  // Row labels on both sides, and a heading per section above its first row.
  const rows = useMemo(() => {
    const m = new Map<string, { row: string; y: number; minX: number; maxX: number; section: string }>();
    for (const s of seats) {
      const k = `${s.section}:${s.row}`;
      const r = m.get(k);
      if (!r) m.set(k, { row: s.row, y: s.y, minX: s.x, maxX: s.x, section: s.section });
      else { r.minX = Math.min(r.minX, s.x); r.maxX = Math.max(r.maxX, s.x); r.y = Math.min(r.y, s.y); }
    }
    return [...m.values()];
  }, [seats]);
  const sectionHeads = useMemo(() => sections.map((sec) => {
    const rs = rows.filter((r) => r.section === sec.id);
    return rs.length ? { name: sec.name, y: Math.min(...rs.map((r) => r.y)) - 30 } : null;
  }).filter(Boolean) as { name: string; y: number }[], [sections, rows]);

  // Start centred on the stage on narrow screens.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, []);

  const full = selected.length >= max;

  return (
    <div className="flex flex-col gap-4">
      <div ref={scroller} className="-mx-5 overflow-x-auto overscroll-x-contain px-5 md:mx-0 md:px-0" role="group" aria-label="Seat map. The stage is at the top.">
        <svg viewBox={`${box.minX} ${box.minY} ${box.w} ${box.h}`} width={box.w} height={box.h} className="mx-auto block max-w-none select-none md:max-w-full md:h-auto" style={{ touchAction: "pan-x pan-y pinch-zoom" }}>
          <defs>
            <linearGradient id="stage" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#d7ff3a" stopOpacity="0.28" /><stop offset="1" stopColor="#d7ff3a" stopOpacity="0" /></linearGradient>
          </defs>
          <path d={`M ${box.cx - 230} ${box.minY + 18} H ${box.cx + 230} Q ${box.cx + 210} ${box.minY + 62} ${box.cx} ${box.minY + 66} Q ${box.cx - 210} ${box.minY + 62} ${box.cx - 230} ${box.minY + 18} Z`} fill="url(#stage)" stroke="#d7ff3a" strokeOpacity="0.5" />
          <text x={box.cx} y={box.minY + 46} textAnchor="middle" className="fill-fg text-[15px] font-semibold tracking-[0.3em]">STAGE</text>
          {sectionHeads.map((h) => <text key={h.name} x={box.cx} y={h.y} textAnchor="middle" className="fill-muted text-[13px] font-medium uppercase tracking-[0.18em]">{h.name}</text>)}
          {rows.map((r) => (
            <g key={`${r.section}${r.row}`} className="fill-faint text-[12px] font-medium" aria-hidden>
              <text x={r.minX - 26} y={r.y + 4} textAnchor="middle">{r.row}</text>
              <text x={r.maxX + 26} y={r.y + 4} textAnchor="middle">{r.row}</text>
            </g>
          ))}
          {seats.map((s) => {
            const tier = s.tier ? tierById.get(s.tier) : undefined;
            const on = chosen.has(s.id);
            const can = s.available && Boolean(tier) && (on || !full);
            const label = `Row ${s.row}, seat ${s.number}${tier ? `, ${tier.name} ${price(tier)}` : ""}${!s.available ? ", unavailable" : on ? ", selected" : ""}`;
            const toggle = () => { if (s.available && tier && (on || !full)) onToggle(s.id); };
            return (
              <g key={s.id} role="button" tabIndex={s.available && tier ? 0 : -1} aria-label={label} aria-pressed={on} aria-disabled={!can}
                onClick={toggle} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } }}
                className={cn("outline-none [&:focus-visible>circle:first-child]:stroke-fg", can ? "cursor-pointer" : "cursor-not-allowed")}>
                <title>{label}</title>
                {/* Bigger invisible hit area than the visible dot. */}
                <circle cx={s.x} cy={s.y} r={SEAT_R + 3} fill="transparent" strokeWidth={2} />
                <circle cx={s.x} cy={s.y} r={SEAT_R} fill={on ? "#d7ff3a" : s.available && tier ? colour.get(tier.id) : "#2a2a2e"}
                  fillOpacity={on || !s.available ? 1 : full ? 0.35 : 0.9} stroke={on ? "#0a0a0b" : "#0a0a0b"} strokeWidth={2} />
                {on ? <path d={`M ${s.x - 4.5} ${s.y} l 3 3 l 6 -6.5`} fill="none" stroke="#0a0a0b" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" /> : null}
                {!s.available ? <path d={`M ${s.x - 3.5} ${s.y - 3.5} l 7 7 M ${s.x + 3.5} ${s.y - 3.5} l -7 7`} stroke="#5c5c63" strokeWidth={1.6} strokeLinecap="round" /> : null}
              </g>
            );
          })}
        </svg>
      </div>

      <p className="-mt-2 text-center text-xs text-faint md:hidden">Drag sideways to see the whole room. Pinch to zoom.</p>
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Key">
        {tiers.map((t) => (
          <li key={t.id} className="flex items-center gap-2"><span className="size-3.5 rounded-full" style={{ background: colour.get(t.id) }} />{t.name} · {price(t)}</li>
        ))}
        <li className="flex items-center gap-2"><span className="flex size-3.5 items-center justify-center rounded-full bg-accent"><Check className="size-2.5 text-ink" strokeWidth={4} /></span>Your seats</li>
        <li className="flex items-center gap-2"><span className="size-3.5 rounded-full bg-[#2a2a2e]" />Unavailable</li>
      </ul>
      {full ? <p className="text-sm text-muted">You can pick up to {max} seats in one order.</p> : null}
    </div>
  );
}
