"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Maximize2, Minus, Plus } from "lucide-react";
import { moneyExact } from "@/lib/format";
import { cn } from "@/lib/cn";

export type PickerState = "available" | "held" | "sold" | "blocked";
export interface PickerSeat { id: string; row: string; number: number; x: number; y: number; tier: string | null; section: string; state: PickerState; accessible: boolean }
export interface PickerTable { id: string; label: string; seats: number; x: number; y: number; tier: string | null; section: string | null; state: PickerState }
export interface PickerSection { id: string; name: string; kind: string; tier: string | null; capacity: number | null; x: number | null; y: number | null; w: number | null; h: number | null }
export interface PickerTier { id: string; name: string; price_cents: number; currency: string; description: string }

/** Tier colours: distinct on the dark surface and never the lime used for "yours". */
export const TIER_COLOURS = ["#9b8cff", "#4cc3ff", "#ff8a65", "#f5c451", "#5fe0b0"];
const SEAT_R = 11;
const TABLE_R = 24;
const price = (t: PickerTier) => (t.price_cents === 0 ? "Free" : moneyExact(t.price_cents, t.currency));
const LIME = "#d7ff3a", INK = "#0a0a0b", DEAD = "#2a2a2e";

type Box = { x: number; y: number; w: number; h: number };
type Area = PickerSection & { bx: number; by: number; bw: number; bh: number };

/**
 * The customer's seat map: pan by dragging, zoom with the buttons, a pinch or ctrl+scroll,
 * and jump to a section with its chip. Seats and tables show their live state.
 */
export function SeatPicker({
  seats, tables = [], sections, tiers, selected, selectedTables = [], onToggle, onToggleTable, max,
}: {
  seats: PickerSeat[]; tables?: PickerTable[]; sections: PickerSection[]; tiers: PickerTier[];
  selected: string[]; selectedTables?: string[]; onToggle: (id: string) => void; onToggleTable?: (id: string) => void; max: number;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const colour = useMemo(() => new Map(tiers.map((t, i) => [t.id, TIER_COLOURS[i % TIER_COLOURS.length]])), [tiers]);
  const tierById = useMemo(() => new Map(tiers.map((t) => [t.id, t])), [tiers]);
  const chosen = useMemo(() => new Set(selected), [selected]);
  const chosenTables = useMemo(() => new Set(selectedTables), [selectedTables]);

  // Section boxes: drawn by the builder, or measured from the seats for older maps.
  const areas = useMemo(() => sections.map((sec): Area | null => {
    if (sec.w != null && sec.h != null && sec.x != null && sec.y != null) return { ...sec, bx: sec.x, by: sec.y, bw: sec.w, bh: sec.h };
    const pts = [...seats.filter((s) => s.section === sec.id), ...tables.filter((t) => t.section === sec.id)];
    if (!pts.length) return null;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const minX = Math.min(...xs) - 20, minY = Math.min(...ys) - 20;
    return { ...sec, bx: minX, by: minY, bw: Math.max(...xs) + 20 - minX, bh: Math.max(...ys) + 20 - minY };
  }).filter((a): a is Area => a !== null), [sections, seats, tables]);

  const full: Box = useMemo(() => {
    const xs = [...seats.map((s) => s.x), ...tables.map((t) => t.x), ...areas.flatMap((a) => [a.bx, a.bx + a.bw])];
    const ys = [...seats.map((s) => s.y), ...tables.map((t) => t.y), ...areas.flatMap((a) => [a.by, a.by + a.bh])];
    if (!xs.length) return { x: -300, y: 0, w: 600, h: 400 };
    const minX = Math.min(...xs, -240) - 56, maxX = Math.max(...xs, 240) + 56;
    const minY = Math.min(...ys) - 150, maxY = Math.max(...ys) + 48;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }, [seats, tables, areas]);
  const cx = full.x + full.w / 2;

  const [view, setView] = useState<Box>(full);
  const [lastFull, setLastFull] = useState(full);
  if (lastFull !== full) { setLastFull(full); setView(full); }

  const clampW = useCallback((w: number) => Math.min(full.w * 1.2, Math.max(Math.min(full.w / 8, 360), 160, w)), [full]);
  const zoomBy = useCallback((factor: number, at?: { x: number; y: number }) => {
    setView((v) => {
      const w = clampW(v.w / factor);
      const h = (v.h / v.w) * w;
      const px = at?.x ?? v.x + v.w / 2, py = at?.y ?? v.y + v.h / 2;
      return { x: px - ((px - v.x) / v.w) * w, y: py - ((py - v.y) / v.h) * h, w, h };
    });
  }, [clampW]);

  const focus = (a: Area) => {
    const pad = 40, aspect = full.h / full.w;
    let w = a.bw + pad * 2, h = a.bh + pad * 2;
    if (h / w > aspect) w = h / aspect; else h = w * aspect;
    setView({ x: a.bx + a.bw / 2 - w / 2, y: a.by + a.bh / 2 - h / 2, w, h });
  };

  // Screen point to map point. The viewBox keeps its aspect (meet), so one scale fits both axes.
  const toSvg = (clientX: number, clientY: number, v: Box) => {
    const r = svgRef.current!.getBoundingClientRect();
    const s = Math.max(v.w / r.width, v.h / r.height);
    const ox = (r.width * s - v.w) / 2, oy = (r.height * s - v.h) / 2;
    return { x: v.x - ox + (clientX - r.left) * s, y: v.y - oy + (clientY - r.top) * s, s };
  };

  // Pointer pan and pinch. A press that moves more than a few pixels is a drag, not a tap.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) dragged.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    if (pointers.current.size === 1) {
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      if (!dragged.current && Math.hypot(dx, dy) < 6) return;
      dragged.current = true;
      setView((v) => { const { s } = toSvg(0, 0, v); return { ...v, x: v.x - dx * s, y: v.y - dy * s }; });
    } else if (pointers.current.size === 2) {
      dragged.current = true;
      const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const before = Math.hypot(prev.x - other.x, prev.y - other.y);
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        if (before > 0) zoomBy(after / before, toSvg((e.clientX + other.x) / 2, (e.clientY + other.y) / 2, view));
      }
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onPointerUp = (e: React.PointerEvent) => { pointers.current.delete(e.pointerId); };

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return; // plain scrolling keeps scrolling the page
      e.preventDefault();
      setView((v) => {
        const r = el.getBoundingClientRect();
        const s = Math.max(v.w / r.width, v.h / r.height);
        const at = { x: v.x - (r.width * s - v.w) / 2 + (e.clientX - r.left) * s, y: v.y - (r.height * s - v.h) / 2 + (e.clientY - r.top) * s };
        const w = clampW(v.w / Math.exp(-e.deltaY * 0.01));
        const h = (v.h / v.w) * w;
        return { x: at.x - ((at.x - v.x) / v.w) * w, y: at.y - ((at.y - v.y) / v.h) * h, w, h };
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [clampW]);

  // Row labels on both sides of each seated row.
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

  const isFull = selected.length >= max;
  const tap = (fn: () => void) => () => { if (!dragged.current) fn(); };
  const zoomed = view.w < full.w * 0.98;
  const hasAccessible = seats.some((s) => s.accessible);
  const hasHeld = seats.some((s) => s.state === "held") || tables.some((t) => t.state === "held");

  return (
    <div className="flex flex-col gap-3">
      {areas.length > 1 ? (
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:px-0" aria-label="Jump to a section">
          <button type="button" onClick={() => setView(full)} className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-sm transition", !zoomed ? "border-accent bg-accent-soft text-accent" : "border-edge text-muted hover:text-fg")}>Whole venue</button>
          {areas.map((a) => (
            <button key={a.id} type="button" onClick={() => focus(a)} className="flex shrink-0 items-center gap-2 rounded-full border border-edge px-3.5 py-1.5 text-sm text-muted transition hover:border-white/25 hover:text-fg">
              {a.tier && colour.get(a.tier) ? <span className="size-2.5 rounded-full" style={{ background: colour.get(a.tier) }} /> : null}{a.name}
            </button>
          ))}
        </div>
      ) : null}

      <div className="relative -mx-5 overflow-hidden border-y border-edge bg-[#0d0d10] md:mx-0 md:rounded-media md:border">
        <svg ref={svgRef} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet"
          className="block h-[min(52vh,560px)] md:h-[min(64vh,560px)] w-full cursor-grab touch-none select-none active:cursor-grabbing"
          role="group" aria-label="Seat map. The stage is at the top. Drag to move around, use the plus and minus buttons to zoom."
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <defs>
            <linearGradient id="stage" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={LIME} stopOpacity="0.28" /><stop offset="1" stopColor={LIME} stopOpacity="0" /></linearGradient>
            <pattern id="standing" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="10" stroke="#ffffff" strokeOpacity="0.06" strokeWidth="4" /></pattern>
          </defs>
          <path d={`M ${cx - 230} ${full.y + 24} H ${cx + 230} Q ${cx + 210} ${full.y + 68} ${cx} ${full.y + 72} Q ${cx - 210} ${full.y + 68} ${cx - 230} ${full.y + 24} Z`} fill="url(#stage)" stroke={LIME} strokeOpacity="0.5" />
          <text x={cx} y={full.y + 52} textAnchor="middle" className="fill-fg text-[15px] font-semibold tracking-[0.3em]">STAGE</text>

          {areas.map((a) => {
            const tier = a.tier ? tierById.get(a.tier) : undefined;
            const standing = a.kind === "standing" || a.kind === "vip_area";
            const c = tier ? colour.get(tier.id) : "#ffffff";
            return (
              <g key={a.id}>
                {standing ? (
                  <>
                    <rect x={a.bx} y={a.by} width={a.bw} height={a.bh} rx={16} fill={c} fillOpacity={0.1} stroke={c} strokeOpacity={0.45} strokeDasharray="6 6" />
                    <rect x={a.bx} y={a.by} width={a.bw} height={a.bh} rx={16} fill="url(#standing)" />
                    <text x={a.bx + a.bw / 2} y={a.by + a.bh / 2 - 4} textAnchor="middle" className="fill-fg text-[16px] font-semibold">{a.name}</text>
                    <text x={a.bx + a.bw / 2} y={a.by + a.bh / 2 + 18} textAnchor="middle" className="fill-muted text-[12px]">Standing{tier ? ` · ${price(tier)}` : ""} · choose below</text>
                  </>
                ) : (
                  <text x={a.bx + a.bw / 2} y={a.by - 10} textAnchor="middle" className="fill-muted text-[13px] font-medium uppercase tracking-[0.18em]" aria-hidden>{a.name}</text>
                )}
              </g>
            );
          })}

          {rows.map((r) => (
            <g key={`${r.section}${r.row}`} className="fill-faint text-[12px] font-medium" aria-hidden>
              <text x={r.minX - 26} y={r.y + 4} textAnchor="middle">{r.row}</text>
              <text x={r.maxX + 26} y={r.y + 4} textAnchor="middle">{r.row}</text>
            </g>
          ))}

          {seats.map((s) => {
            const tier = s.tier ? tierById.get(s.tier) : undefined;
            const on = chosen.has(s.id);
            const open = s.state === "available" && Boolean(tier);
            const can = open && (on || !isFull);
            const held = s.state === "held" && !on;
            const status = on ? "selected" : held ? "on hold" : s.state === "sold" ? "sold" : open ? "available" : "unavailable";
            const label = `Row ${s.row}, seat ${s.number}${s.accessible ? ", accessible" : ""}${tier ? `, ${tier.name} ${price(tier)}` : ""}, ${status}`;
            const toggle = () => { if (can || on) onToggle(s.id); };
            const fill = on ? LIME : open ? colour.get(tier!.id) : held ? "transparent" : DEAD;
            const common = { fill, fillOpacity: on || !open ? 1 : isFull ? 0.35 : 0.9, stroke: held ? "#8a8a93" : INK, strokeWidth: 2, strokeDasharray: held ? "3 3" : undefined };
            return (
              <g key={s.id} role="button" tabIndex={open ? 0 : -1} aria-label={label} aria-pressed={on} aria-disabled={!can}
                onClick={tap(toggle)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } }}
                className={cn("outline-none [&:focus-visible>*:nth-child(3)]:stroke-fg", can ? "cursor-pointer" : "cursor-not-allowed")}>
                <title>{label}</title>
                <circle cx={s.x} cy={s.y} r={SEAT_R + 3} fill="transparent" />
                {s.accessible
                  ? <rect x={s.x - SEAT_R} y={s.y - SEAT_R} width={SEAT_R * 2} height={SEAT_R * 2} rx={5} {...common} />
                  : <circle cx={s.x} cy={s.y} r={SEAT_R} {...common} />}
                {on ? <path d={`M ${s.x - 4.5} ${s.y} l 3 3 l 6 -6.5`} fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
                  : s.accessible && open ? <text x={s.x} y={s.y + 4} textAnchor="middle" className="fill-ink text-[11px] font-bold" aria-hidden>A</text>
                  : s.state === "sold" ? <path d={`M ${s.x - 3.5} ${s.y - 3.5} l 7 7 M ${s.x + 3.5} ${s.y - 3.5} l -7 7`} stroke="#5c5c63" strokeWidth={1.6} strokeLinecap="round" /> : null}
              </g>
            );
          })}

          {tables.map((t) => {
            const tier = t.tier ? tierById.get(t.tier) : undefined;
            const on = chosenTables.has(t.id);
            const open = t.state === "available" && Boolean(tier) && Boolean(onToggleTable);
            const status = on ? "selected" : t.state === "held" ? "on hold" : t.state === "sold" ? "booked" : open ? "available" : "unavailable";
            const label = `Table ${t.label}, ${t.seats} seats${tier ? `, ${tier.name} ${price(tier)} per seat` : ""}, ${status}`;
            const toggle = () => { if (open || on) onToggleTable?.(t.id); };
            const base = on ? LIME : open ? colour.get(tier!.id)! : DEAD;
            return (
              <g key={t.id} role="button" tabIndex={open ? 0 : -1} aria-label={label} aria-pressed={on} aria-disabled={!open && !on}
                onClick={tap(toggle)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } }}
                className={cn("outline-none [&:focus-visible>.top]:stroke-fg", open || on ? "cursor-pointer" : "cursor-not-allowed")}>
                <title>{label}</title>
                {Array.from({ length: t.seats }, (_, i) => {
                  const a = (i / t.seats) * Math.PI * 2 - Math.PI / 2;
                  return <circle key={i} cx={t.x + Math.cos(a) * (TABLE_R + 11)} cy={t.y + Math.sin(a) * (TABLE_R + 11)} r={6} fill={base} fillOpacity={on || open ? 0.75 : 1} />;
                })}
                <circle className="top" cx={t.x} cy={t.y} r={TABLE_R} fill={base} fillOpacity={on ? 1 : open ? 0.22 : 1} stroke={on ? INK : open ? base : "#3a3a40"} strokeWidth={2}
                  strokeDasharray={t.state === "held" && !on ? "4 4" : undefined} />
                <text x={t.x} y={t.y + 5} textAnchor="middle" className={cn("text-[14px] font-semibold", on ? "fill-ink" : open ? "fill-fg" : "fill-faint")}>{t.label}</text>
              </g>
            );
          })}
        </svg>

        <div className="absolute right-3 bottom-3 flex flex-col overflow-hidden rounded-control border border-edge bg-ink/90 backdrop-blur">
          <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.5)} className="flex size-10 items-center justify-center text-fg hover:bg-white/5"><Plus className="size-4" /></button>
          <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.5)} className="flex size-10 items-center justify-center border-t border-edge text-fg hover:bg-white/5"><Minus className="size-4" /></button>
          <button type="button" aria-label="Show the whole venue" onClick={() => setView(full)} className="flex size-10 items-center justify-center border-t border-edge text-fg hover:bg-white/5"><Maximize2 className="size-4" /></button>
        </div>
      </div>

      <p className="text-center text-xs text-faint">Drag to move around. Pinch or use + and − to zoom.</p>
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Key">
        {tiers.filter((t) => seats.some((s) => s.tier === t.id) || tables.some((x) => x.tier === t.id)).map((t) => (
          <li key={t.id} className="flex items-center gap-2"><span className="size-3.5 rounded-full" style={{ background: colour.get(t.id) }} />{t.name} · {price(t)}</li>
        ))}
        <li className="flex items-center gap-2"><span className="flex size-3.5 items-center justify-center rounded-full bg-accent"><Check className="size-2.5 text-ink" strokeWidth={4} /></span>Yours</li>
        {hasAccessible ? <li className="flex items-center gap-2"><span className="flex size-3.5 items-center justify-center rounded-[4px] bg-white/70 text-[9px] font-bold text-ink">A</span>Accessible</li> : null}
        {hasHeld ? <li className="flex items-center gap-2"><span className="size-3.5 rounded-full border-2 border-dashed border-[#8a8a93]" />On hold</li> : null}
        <li className="flex items-center gap-2"><span className="size-3.5 rounded-full bg-[#2a2a2e]" />Sold or unavailable</li>
      </ul>
      {isFull ? <p className="text-sm text-muted">You can pick up to {max} seats in one order.</p> : null}
    </div>
  );
}
