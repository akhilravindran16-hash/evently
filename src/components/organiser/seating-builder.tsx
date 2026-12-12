"use client";
import { useMemo, useState, useTransition } from "react";
import { Accessibility, Armchair, Ban, Copy, LayoutGrid, MousePointer2, Save, Trash2, Users, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import { blankSection, generate, PITCH, rowLabels, seatKey, TABLE_R, type LayoutSpec, type SectionSpec, type SeatedSection } from "@/lib/seating/layout";
import { saveLayoutTemplateAction, saveSeatingAction, type SeatingResult } from "@/app/actions/seating";
import { TIER_COLOURS } from "@/components/checkout/seat-picker";

type Mode = "general_admission" | "reserved" | "mixed";
interface Tier { id: string; name: string; price: string; sold: number }
interface Saved { id: string; name: string; capacity: number; layout: LayoutSpec }

const MODES: { value: Mode; label: string; body: string; icon: typeof Users }[] = [
  { value: "general_admission", label: "General admission", body: "No seat map. Buyers just choose how many tickets.", icon: Users },
  { value: "reserved", label: "Reserved seating", body: "Every ticket is a seat or a table picked on the map.", icon: Armchair },
  { value: "mixed", label: "Mixed", body: "Seats or tables plus standing areas, each with its own price.", icon: LayoutGrid },
];

/**
 * Organiser seat map builder: sections of rows and seats, standing areas and tables,
 * each linked to a ticket tier. The preview uses the same generator the server saves with.
 */
export function SeatingBuilder({ eventId, initial, initialMode, tiers, saved, locked, legacy }: {
  eventId: string; initial: LayoutSpec | null; initialMode: Mode; tiers: Tier[]; saved: Saved[]; locked: boolean; legacy: boolean;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [spec, setSpec] = useState<LayoutSpec>(initial ?? { version: 1, sections: [] });
  const [active, setActive] = useState<string | null>(initial?.sections[0]?.key ?? null);
  const [tool, setTool] = useState<"select" | "accessible" | "blocked">("select");
  const [result, setResult] = useState<SeatingResult | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [pending, start] = useTransition();

  const g = useMemo(() => generate(spec), [spec]);
  const colour = useMemo(() => new Map(tiers.map((t, i) => [t.id, TIER_COLOURS[i % TIER_COLOURS.length]])), [tiers]);
  const section = spec.sections.find((s) => s.key === active) ?? null;

  const update = (key: string, patch: Partial<SectionSpec>) => {
    setResult(null);
    setSpec((s) => ({ ...s, sections: s.sections.map((x) => (x.key === key ? ({ ...x, ...patch } as SectionSpec) : x)) }));
  };
  const add = (kind: SectionSpec["kind"]) => {
    const used = new Set(spec.sections.map((s) => s.tier));
    const tier = tiers.find((t) => !used.has(t.id))?.id ?? null;
    const s = blankSection(kind, tier);
    if (spec.sections.some((x) => x.name === s.name)) s.name = `${s.name} ${spec.sections.filter((x) => x.kind === kind).length + 1}`;
    setSpec((x) => ({ ...x, sections: [...x.sections, s] }));
    setActive(s.key);
    setResult(null);
  };
  const remove = (key: string) => { setSpec((x) => ({ ...x, sections: x.sections.filter((s) => s.key !== key) })); setActive(null); setResult(null); };
  const move = (key: string, dir: -1 | 1) => setSpec((x) => {
    const i = x.sections.findIndex((s) => s.key === key), j = i + dir;
    if (j < 0 || j >= x.sections.length) return x;
    const next = [...x.sections]; [next[i], next[j]] = [next[j], next[i]];
    return { ...x, sections: next };
  });

  const clickSeat = (sec: string, row: string, n: number) => {
    setActive(sec);
    if (tool === "select") return;
    const s = spec.sections.find((x) => x.key === sec) as SeatedSection | undefined;
    if (!s || s.kind !== "seated") return;
    const k = seatKey(row, n), list = s[tool];
    update(sec, { [tool]: list.includes(k) ? list.filter((x) => x !== k) : [...list, k] } as Partial<SeatedSection>);
  };

  // What will be saved: GA clears the map; reserved drops standing areas.
  const outgoing: LayoutSpec = mode === "general_admission" ? { version: 1, sections: [] }
    : mode === "reserved" ? { version: 1, sections: spec.sections.filter((s) => s.kind !== "standing") } : spec;
  const problems = [
    ...(mode !== "general_admission" && outgoing.sections.length === 0 ? ["Add at least one section, or choose general admission."] : []),
    ...outgoing.sections.filter((s) => !s.tier).map((s) => `Link "${s.name}" to a ticket so buyers can book it.`),
    ...(mode === "reserved" && spec.sections.some((s) => s.kind === "standing") ? ["Standing areas aren't used with reserved seating. Switch to Mixed to keep them."] : []),
  ];

  const save = () => start(async () => setResult(await saveSeatingAction(eventId, outgoing)));
  const saveTemplate = () => start(async () => setResult(await saveLayoutTemplateAction(templateName, outgoing)));
  const load = (id: string) => {
    const l = saved.find((x) => x.id === id);
    if (!l) return;
    // Link sections to this event's tickets in order; the organiser can change them.
    const sections = l.layout.sections.map((s, i) => ({ ...s, tier: tiers[i % Math.max(1, tiers.length)]?.id ?? null }));
    setSpec({ version: 1, sections });
    setMode(sections.some((s) => s.kind === "standing") && sections.some((s) => s.kind !== "standing") ? "mixed" : sections.every((s) => s.kind === "standing") ? "mixed" : "reserved");
    setActive(sections[0]?.key ?? null);
    setResult(null);
  };

  // Preview bounds.
  const xs = [...g.seats.map((s) => s.x), ...g.tables.map((t) => t.x), ...g.areas.flatMap((a) => [a.x, a.x + a.w]), -260, 260];
  const ys = [...g.seats.map((s) => s.y), ...g.tables.map((t) => t.y), ...g.areas.flatMap((a) => [a.y, a.y + a.h]), 140];
  const box = { x: Math.min(...xs) - 50, y: 0, w: Math.max(...xs) - Math.min(...xs) + 100, h: Math.max(...ys) + 50 };
  const shown = mode === "general_admission" ? [] : mode === "reserved" ? outgoing.sections : spec.sections;
  const shownKeys = new Set(shown.map((s) => s.key));

  if (locked) {
    return <Notice tone="warning">Seats on this map are already booked, so the layout is locked to protect those bookings. You can still change prices and names on the Tickets step.</Notice>;
  }

  return (
    <div className="flex flex-col gap-6">
      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="mb-3 text-sm font-medium text-muted">How do people get in?</legend>
        {MODES.map((m) => (
          <label key={m.value} className={cn("flex cursor-pointer gap-3 rounded-card border p-4 transition", mode === m.value ? "border-accent bg-accent-soft" : "border-edge bg-surface hover:border-white/25")}>
            <input type="radio" name="mode" value={m.value} checked={mode === m.value} onChange={() => { setMode(m.value); setResult(null); }} className="sr-only" />
            <m.icon className={cn("mt-0.5 size-5 shrink-0", mode === m.value ? "text-accent" : "text-muted")} />
            <span><span className="block font-semibold">{m.label}</span><span className="mt-0.5 block text-sm text-muted">{m.body}</span></span>
          </label>
        ))}
      </fieldset>

      {legacy && mode !== "general_admission" ? <Notice>This event has a seat map made before the builder. Saving here replaces it with the layout below.</Notice> : null}

      {mode === "general_admission" ? (
        <Notice tone="accent">General admission needs no seat map. Set your ticket prices and quantities on the Tickets step and you&apos;re done.</Notice>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => add("seated")}><Armchair className="size-4" />Seats</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => add("tables")}><UtensilsCrossed className="size-4" />Tables</Button>
              {mode === "mixed" ? <Button type="button" size="sm" variant="secondary" onClick={() => add("standing")}><Users className="size-4" />Standing</Button> : null}
            </div>
            {saved.length ? (
              <Field label="Start from a saved layout" htmlFor="tpl">
                <Select id="tpl" defaultValue="" onChange={(e) => { load(e.target.value); e.target.value = ""; }}>
                  <option value="" disabled>Choose a layout</option>
                  {saved.map((l) => <option key={l.id} value={l.id}>{l.name} · {l.capacity.toLocaleString("en-IE")} places</option>)}
                </Select>
              </Field>
            ) : null}
            <ul className="flex flex-col gap-2" aria-label="Sections">
              {shown.map((s, i) => {
                const area = g.areas.find((a) => a.section === s.key);
                return (
                  <li key={s.key}>
                    <button type="button" onClick={() => setActive(s.key)} className={cn("flex w-full items-center gap-3 rounded-control border px-3 py-2.5 text-left transition", active === s.key ? "border-accent bg-accent-soft" : "border-edge bg-surface hover:border-white/25")}>
                      <span className="size-3 shrink-0 rounded-full" style={{ background: s.tier ? colour.get(s.tier) : "#555" }} />
                      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{s.name}</span><span className="block text-xs text-muted">{s.kind === "seated" ? "Seats" : s.kind === "tables" ? "Tables" : "Standing"} · {area?.capacity ?? 0} places</span></span>
                      <span className="flex gap-1 text-xs text-faint">
                        <span role="button" tabIndex={0} aria-label="Move up" onClick={(e) => { e.stopPropagation(); move(s.key, -1); }} className={cn("rounded px-1 hover:text-fg", i === 0 && "invisible")}>▲</span>
                        <span role="button" tabIndex={0} aria-label="Move down" onClick={(e) => { e.stopPropagation(); move(s.key, 1); }} className={cn("rounded px-1 hover:text-fg", i === shown.length - 1 && "invisible")}>▼</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {section && shownKeys.has(section.key) ? (
              <div className="flex flex-col gap-3 rounded-card border border-edge bg-surface p-4">
                <div className="flex items-end gap-2">
                  <Field label="Section name" htmlFor="sn" className="flex-1"><Input id="sn" value={section.name} maxLength={60} onChange={(e) => update(section.key, { name: e.target.value })} /></Field>
                  <button type="button" aria-label={`Remove ${section.name}`} onClick={() => remove(section.key)} className="flex size-11 items-center justify-center rounded-full bg-raised text-muted hover:text-danger"><Trash2 className="size-4" /></button>
                </div>
                <Field label="Ticket and price" htmlFor="st" hint={tiers.length ? undefined : "Add tickets on the Tickets step first."}>
                  <Select id="st" value={section.tier ?? ""} onChange={(e) => update(section.key, { tier: e.target.value || null })}>
                    <option value="">Not on sale</option>
                    {tiers.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.price}</option>)}
                  </Select>
                </Field>
                {section.kind === "seated" ? (
                  <div className="grid grid-cols-2 gap-3">
                    <Num label="Rows" value={section.rows} min={1} max={60} onChange={(v) => update(section.key, { rows: v })} />
                    <Num label="Seats per row" value={section.seatsPerRow} min={1} max={120} onChange={(v) => update(section.key, { seatsPerRow: v })} />
                    <Field label="First row" htmlFor="fr"><Select id="fr" value={section.startRow} onChange={(e) => update(section.key, { startRow: e.target.value })}>{rowLabels("A", 24).map((r) => <option key={r}>{r}</option>)}</Select></Field>
                    <Num label="Extra seats per row" value={section.growth} min={-4} max={4} onChange={(v) => update(section.key, { growth: v })} />
                    <Field label="Aisles after seat" htmlFor="ai" hint="e.g. 4, 12" className="col-span-2">
                      <Input id="ai" defaultValue={section.aisles.join(", ")} key={section.key}
                        onChange={(e) => update(section.key, { aisles: [...new Set(e.target.value.split(/[ ,]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 120))].slice(0, 6) })} />
                    </Field>
                    <Field label="Curve" htmlFor="cv" className="col-span-2">
                      <input id="cv" type="range" min={0} max={1} step={0.1} value={section.curve} onChange={(e) => update(section.key, { curve: Number(e.target.value) })} className="w-full accent-[#d7ff3a]" />
                    </Field>
                    <p className="col-span-2 text-xs text-muted">{section.accessible.length} accessible · {section.blocked.length} blocked. Use the tools above the preview to mark seats.</p>
                  </div>
                ) : section.kind === "tables" ? (
                  <div className="grid grid-cols-2 gap-3">
                    <Num label="Tables" value={section.tables} min={1} max={200} onChange={(v) => update(section.key, { tables: v })} />
                    <Num label="Seats per table" value={section.seatsPerTable} min={1} max={20} onChange={(v) => update(section.key, { seatsPerTable: v })} />
                    <p className="col-span-2 text-xs text-muted">Tables are booked whole. The ticket price is per seat.</p>
                  </div>
                ) : (
                  <Num label="Capacity" value={section.capacity} min={1} max={100000} onChange={(v) => update(section.key, { capacity: v })} />
                )}
              </div>
            ) : null}
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Seat tools">
              {([["select", "Select", MousePointer2], ["accessible", "Accessible seats", Accessibility], ["blocked", "Block seats", Ban]] as const).map(([v, l, Icon]) => (
                <button key={v} type="button" aria-pressed={tool === v} onClick={() => setTool(v)}
                  className={cn("flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition", tool === v ? "border-accent bg-accent-soft text-accent" : "border-edge text-muted hover:text-fg")}>
                  <Icon className="size-4" />{l}
                </button>
              ))}
              <span className="ml-auto text-sm text-muted">{g.capacity.toLocaleString("en-IE")} places · {g.seats.filter((s) => !s.blocked).length} seats · {g.tables.length} tables</span>
            </div>
            <div className="overflow-auto rounded-media border border-edge bg-[#0d0d10]">
              <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className="block h-auto w-full min-w-[520px]" role="img" aria-label="Seat map preview">
                <path d={`M -220 24 H 220 Q 200 66 0 70 Q -200 66 -220 24 Z`} fill="#d7ff3a" fillOpacity={0.12} stroke="#d7ff3a" strokeOpacity={0.5} />
                <text x={0} y={52} textAnchor="middle" className="fill-fg text-[14px] font-semibold tracking-[0.3em]">STAGE</text>
                {g.areas.filter((a) => shownKeys.has(a.section)).map((a) => {
                  const s = spec.sections.find((x) => x.key === a.section)!;
                  const c = s.tier ? colour.get(s.tier) ?? "#888" : "#666";
                  return (
                    <g key={a.section} onClick={() => setActive(a.section)} className="cursor-pointer">
                      <rect x={a.x} y={a.y} width={a.w} height={a.h} rx={14} fill={c} fillOpacity={a.kind === "standing" ? 0.12 : 0.03}
                        stroke={active === a.section ? "#d7ff3a" : c} strokeOpacity={active === a.section ? 0.9 : 0.35} strokeDasharray={a.kind === "standing" ? "6 6" : undefined} strokeWidth={active === a.section ? 2 : 1} />
                      <text x={a.x + a.w / 2} y={a.kind === "standing" ? a.y + a.h / 2 + 5 : a.y - 8} textAnchor="middle" className="fill-muted text-[13px] font-medium">{a.name}{a.kind === "standing" ? ` · ${a.capacity}` : ""}</text>
                    </g>
                  );
                })}
                {g.seats.filter((s) => shownKeys.has(s.section)).map((s) => {
                  const c = s.tier ? colour.get(s.tier) ?? "#888" : "#666";
                  const r = PITCH / 2 - 3;
                  return (
                    <g key={`${s.section}${s.row}${s.number}`} onClick={() => clickSeat(s.section, s.row, s.number)} className={tool === "select" ? "cursor-pointer" : "cursor-crosshair"}>
                      <title>{`Row ${s.row}, seat ${s.number}${s.accessible ? ", accessible" : ""}${s.blocked ? ", blocked" : ""}`}</title>
                      {s.accessible
                        ? <rect x={s.x - r} y={s.y - r} width={r * 2} height={r * 2} rx={4} fill={s.blocked ? "#2a2a2e" : c} />
                        : <circle cx={s.x} cy={s.y} r={r} fill={s.blocked ? "#2a2a2e" : c} fillOpacity={0.9} />}
                      {s.blocked ? <path d={`M ${s.x - 4} ${s.y - 4} l 8 8 M ${s.x + 4} ${s.y - 4} l -8 8`} stroke="#77777f" strokeWidth={1.6} /> : null}
                      {s.accessible && !s.blocked ? <text x={s.x} y={s.y + 4} textAnchor="middle" className="fill-ink text-[10px] font-bold">A</text> : null}
                    </g>
                  );
                })}
                {g.tables.filter((t) => shownKeys.has(t.section)).map((t) => {
                  const c = t.tier ? colour.get(t.tier) ?? "#888" : "#666";
                  return (
                    <g key={`${t.section}${t.label}`} onClick={() => setActive(t.section)} className="cursor-pointer">
                      {Array.from({ length: t.seats }, (_, i) => { const a = (i / t.seats) * Math.PI * 2 - Math.PI / 2; return <circle key={i} cx={t.x + Math.cos(a) * (TABLE_R + 11)} cy={t.y + Math.sin(a) * (TABLE_R + 11)} r={6} fill={c} fillOpacity={0.7} />; })}
                      <circle cx={t.x} cy={t.y} r={TABLE_R} fill={c} fillOpacity={0.25} stroke={c} strokeWidth={2} />
                      <text x={t.x} y={t.y + 5} textAnchor="middle" className="fill-fg text-[13px] font-semibold">{t.label}</text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
              {tiers.map((t) => {
                const n = g.areas.filter((a) => shownKeys.has(a.section) && spec.sections.find((s) => s.key === a.section)?.tier === t.id).reduce((x, a) => x + a.capacity, 0);
                return <li key={t.id} className="flex items-center gap-2"><span className="size-3 rounded-full" style={{ background: colour.get(t.id) }} />{t.name}: {n ? `${n} on the map` : "not on the map (sold by quantity)"}</li>;
              })}
            </ul>
          </div>
        </div>
      )}

      {problems.length ? <Notice tone="warning"><ul className="list-disc pl-4">{problems.map((p) => <li key={p}>{p}</li>)}</ul></Notice> : null}
      {result ? <Notice tone={result.ok ? "success" : "danger"}>{result.message}</Notice> : null}
      <div className="flex flex-col gap-3 border-t border-edge pt-5 sm:flex-row sm:items-end">
        <Button type="button" size="lg" loading={pending} disabled={problems.length > 0 && mode !== "general_admission"} onClick={save}><Save className="size-4" />Save seating</Button>
        {mode !== "general_admission" && outgoing.sections.length ? (
          <div className="flex flex-1 items-end gap-2 sm:justify-end">
            <Field label="Save as a reusable layout" htmlFor="tn" className="w-full sm:max-w-64"><Input id="tn" value={templateName} maxLength={80} placeholder="e.g. Main hall" onChange={(e) => setTemplateName(e.target.value)} /></Field>
            <Button type="button" variant="secondary" disabled={!templateName.trim() || pending} onClick={saveTemplate}><Copy className="size-4" />Save layout</Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Num({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const id = `n-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <Field label={label} htmlFor={id}>
      <Input id={id} type="number" inputMode="numeric" min={min} max={max} value={Number.isFinite(value) ? value : ""}
        onChange={(e) => { const v = Math.round(Number(e.target.value)); if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v))); }} />
    </Field>
  );
}

