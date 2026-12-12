"use client";
import { useId, useMemo, useRef, useState } from "react";

export interface Point { label: string; value: number; value2?: number }
/** Value format, serialisable so server components can pass it. */
export type ValueFormat = { currency: string } | "count";
const fmt = (f: ValueFormat) => (n: number) => f === "count" ? n.toLocaleString("en-IE") : new Intl.NumberFormat("en-IE", { style: "currency", currency: f.currency, minimumFractionDigits: n % 100 === 0 ? 0 : 2, maximumFractionDigits: n % 100 === 0 ? 0 : 2 }).format(n / 100);

/** Smooth single-series area chart with a crosshair tooltip and an accessible table. */
export function AreaChart({ data, format: f, height = 200, color = "var(--color-accent)", label }: { data: Point[]; format: ValueFormat; height?: number; color?: string; label: string }) {
  const id = useId();
  const format = fmt(f);
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 800, H = height, pad = 6;
  const max = Math.max(1, ...data.map((d) => d.value)) * 1.1;
  const pts = useMemo(() => data.map((d, i) => [data.length === 1 ? W / 2 : (i / (data.length - 1)) * W, H - pad - (d.value / max) * (H - pad * 2)] as const), [data, max, H]);
  const line = useMemo(() => {
    if (pts.length < 2) return "";
    let p = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[Math.max(0, i - 1)], [x1, y1] = pts[i], [x2, y2] = pts[i + 1], [x3, y3] = pts[Math.min(pts.length - 1, i + 2)];
      p += ` C${x1 + (x2 - x0) / 6},${y1 + (y2 - y0) / 6} ${x2 - (x3 - x1) / 6},${y2 - (y3 - y1) / 6} ${x2},${y2}`;
    }
    return p;
  }, [pts]);
  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(data.length - 1, Math.round((x / W) * (data.length - 1)))));
  };
  const h = hover != null ? pts[hover] : null;
  return (
    <figure className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-[200px] w-full touch-none md:h-[220px]" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={label}>
        <defs>
          <linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".42" /><stop offset="1" stopColor={color} stopOpacity=".02" /></linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="white" strokeOpacity=".06" vectorEffect="non-scaling-stroke" />)}
        {line ? <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#g${id})`} /> : null}
        {line ? <path d={line} fill="none" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinecap="round" /> : null}
        {h ? <line x1={h[0]} x2={h[0]} y1="0" y2={H} stroke="white" strokeOpacity=".35" vectorEffect="non-scaling-stroke" /> : null}
      </svg>
      {h && hover != null ? (
        <div className="pointer-events-none absolute top-2 rounded-xl bg-raised px-3 py-2 text-sm shadow-card" style={{ left: `clamp(0px, calc(${(h[0] / W) * 100}% - 60px), calc(100% - 130px))` }}>
          <p className="font-semibold">{format(data[hover].value)}</p><p className="text-xs text-muted">{data[hover].label}</p>
        </div>
      ) : null}
      <table className="sr-only"><caption>{label}</caption><tbody>{data.map((d) => <tr key={d.label}><th>{d.label}</th><td>{format(d.value)}</td></tr>)}</tbody></table>
    </figure>
  );
}

/** Bar chart (rounded tops, gaps) with per-bar tooltips. With `series`, bars stack value (bottom, color) and value2 (top, neutral). */
export function BarChart({ data, format: f, color = "var(--color-violet)", label, series }: { data: Point[]; format: ValueFormat; color?: string; label: string; series?: [string, string] }) {
  const format = fmt(f);
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value + (d.value2 ?? 0)));
  const every = Math.max(1, Math.ceil(data.length / 7));
  return (
    <figure className="relative">
      {series ? (
        <figcaption className="mb-3 flex gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: color }} />{series[0]}</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-white/30" />{series[1]}</span>
        </figcaption>
      ) : null}
      <div className="relative flex h-[200px] items-end gap-[3px] border-b border-white/10 sm:gap-[6px] md:h-[220px]" role="img" aria-label={label} onPointerLeave={() => setHover(null)}>
        {[0.25, 0.5, 0.75].map((g) => <span key={g} className="pointer-events-none absolute inset-x-0 border-t border-white/[0.06]" style={{ bottom: `${g * 100}%` }} />)}
        {data.map((d, i) => (
          <button key={d.label + i} type="button" aria-label={`${d.label}: ${format(d.value)}${d.value2 != null && series ? `, ${series[1]} ${format(d.value2)}` : ""}`} onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
            className="relative flex h-full flex-1 flex-col justify-end outline-none">
            {d.value2 ? <span className="block w-full rounded-t-[4px] bg-white/30" style={{ height: `${(d.value2 / max) * 100}%`, marginBottom: 2, opacity: hover == null || hover === i ? 1 : 0.55 }} /> : null}
            <span className={d.value2 ? "block w-full" : "block w-full rounded-t-[4px]"} style={{ height: `${Math.max(d.value ? 1 : 0, (d.value / max) * 100)}%`, background: `linear-gradient(to top, color-mix(in oklab, ${color} 55%, transparent), ${color})`, opacity: hover == null || hover === i ? 1 : 0.55 }} />
          </button>
        ))}
      </div>
      <div className="mt-2 flex text-[11px] text-faint">{data.map((d, i) => <span key={d.label + i} className="flex-1 truncate text-center">{i % every === 0 ? d.label : ""}</span>)}</div>
      {hover != null ? (
        <div className="pointer-events-none absolute top-0 z-10 rounded-xl bg-raised px-3 py-2 text-sm shadow-card" style={{ left: `clamp(0px, calc(${((hover + 0.5) / data.length) * 100}% - 70px), calc(100% - 150px))` }}>
          <p className="font-semibold">{format(data[hover].value)}</p>
          {series ? <p className="text-xs text-muted">{series[0]}</p> : null}
          {series && data[hover].value2 != null ? <><p className="mt-1 font-semibold">{format(data[hover].value2!)}</p><p className="text-xs text-muted">{series[1]}</p></> : null}
          <p className="mt-1 text-xs text-faint">{data[hover].label}</p>
        </div>
      ) : null}
      <table className="sr-only"><caption>{label}</caption><tbody>{data.map((d, i) => <tr key={d.label + i}><th>{d.label}</th><td>{format(d.value)}</td>{series ? <td>{format(d.value2 ?? 0)}</td> : null}</tr>)}</tbody></table>
    </figure>
  );
}
