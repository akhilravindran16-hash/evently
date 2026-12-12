"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronDown, Clock, MapPin, Mic2, Search, TrendingUp, X } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";

const HISTORY_KEY = "ev_search_history";
const whenOptions = [
  { v: "", l: "Any date" }, { v: "today", l: "Today" }, { v: "tomorrow", l: "Tomorrow" }, { v: "weekend", l: "This weekend" }, { v: "week", l: "Next 7 days" }, { v: "month", l: "Next 30 days" },
];
const priceOptions = [{ v: "", l: "Any price" }, { v: "free", l: "Free" }, { v: "20", l: "Under €20" }, { v: "50", l: "Under €50" }, { v: "100", l: "Under €100" }];
const sortOptions = [{ v: "", l: "Soonest" }, { v: "popular", l: "Most popular" }, { v: "trending", l: "Trending" }, { v: "newest", l: "Just announced" }];

/** Search box with suggestions, recent searches (stored on this device only) and trending searches, plus filter sheets. */
export function SearchControls({ categories, trending }: { categories: { slug: string; name: string }[]; trending: string[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [focus, setFocus] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [fetched, setSuggestions] = useState<{ kind: "event" | "artist" | "venue"; title: string; href: string; sub?: string }[]>([]);
  const [sheet, setSheet] = useState<null | "date" | "category" | "price" | "more">(null);
  const box = useRef<HTMLDivElement>(null);
  const suggestions = q.trim().length < 2 ? [] : fetched;

  useEffect(() => {
    // Recent searches live in localStorage, which only exists after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { setHistory(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]")); } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    if (q.trim().length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => fetch(`/api/search/suggest?q=${encodeURIComponent(q.trim())}`, { signal: ctrl.signal }).then((r) => r.json()).then((d) => setSuggestions(d.results ?? [])).catch(() => {}), 150);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q]);

  const setParam = (updates: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(updates)) (v ? p.set(k, v) : p.delete(k));
    router.push(`${path}?${p}`);
  };
  const submit = (term: string) => {
    const t = term.trim();
    if (t) {
      const next = [t, ...history.filter((h) => h.toLowerCase() !== t.toLowerCase())].slice(0, 8);
      setHistory(next);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    }
    setFocus(false);
    setParam({ q: t || null });
  };

  const when = sp.get("when") ?? "";
  const cat = sp.get("category") ?? "";
  const price = sp.get("free") === "1" ? "free" : sp.get("max") ?? "";
  const sort = sp.get("sort") ?? "";
  const chip = (label: string, active: boolean, key: typeof sheet) => (
    <button onClick={() => setSheet(key)} className={cn("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition", active ? "border-accent bg-accent text-accent-ink" : "border-white/10 bg-raised text-fg")}>
      {label}<ChevronDown className="size-4" />
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div ref={box} className="relative">
        <form onSubmit={(e) => { e.preventDefault(); submit(q); }} role="search">
          <label className="flex h-14 items-center gap-3 rounded-2xl border border-white/10 bg-raised px-4">
            <Search className="size-5 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)} placeholder="Artists, bands, shows, venues, cities…" className="h-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted" enterKeyHint="search" aria-label="Search events" />
            {q ? <button type="button" aria-label="Clear" onClick={() => { setQ(""); submit(""); }}><X className="size-4 text-muted" /></button> : null}
          </label>
        </form>
        {focus && (suggestions.length || history.length || trending.length) ? (
          <div className="absolute inset-x-0 top-16 z-30 flex flex-col gap-1 rounded-2xl bg-surface p-2 shadow-float">
            {suggestions.map((s) => {
              const Icon = s.kind === "artist" ? Mic2 : s.kind === "venue" ? MapPin : CalendarDays;
              return (
                <button key={s.kind + s.href} onMouseDown={() => router.push(s.href)} className="flex min-h-12 items-center gap-3 rounded-xl px-3 py-1.5 text-left hover:bg-raised">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-raised"><Icon className="size-4 text-muted" /></span>
                  <span className="min-w-0"><span className="block truncate">{s.title}</span>{s.sub ? <span className="block truncate text-xs text-muted">{s.kind === "artist" ? "Artist · " : s.kind === "venue" ? "Venue · " : ""}{s.sub}</span> : null}</span>
                </button>
              );
            })}
            {!suggestions.length && history.length ? <p className="px-3 pt-2 text-xs font-semibold text-faint uppercase">Recent</p> : null}
            {!suggestions.length ? history.slice(0, 5).map((h) => (
              <button key={h} onMouseDown={() => { setQ(h); submit(h); }} className="flex h-11 items-center gap-3 rounded-xl px-3 text-left hover:bg-raised"><Clock className="size-4 text-muted" />{h}</button>
            )) : null}
            {!suggestions.length && trending.length ? <p className="px-3 pt-2 text-xs font-semibold text-faint uppercase">Trending</p> : null}
            {!suggestions.length ? trending.slice(0, 5).map((t) => (
              <button key={t} onMouseDown={() => { setQ(t); submit(t); }} className="flex h-11 items-center gap-3 rounded-xl px-3 text-left hover:bg-raised"><TrendingUp className="size-4 text-accent" />{t}</button>
            )) : null}
            {!suggestions.length && history.length ? <button onMouseDown={() => { localStorage.removeItem(HISTORY_KEY); setHistory([]); }} className="px-3 py-2 text-left text-xs text-muted">Clear search history</button> : null}
          </div>
        ) : null}
      </div>

      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 scrollbar-none md:mx-0 md:px-0">
        {chip(whenOptions.find((o) => o.v === when)?.l.replace("Any date", "Date") ?? "Date", Boolean(when || sp.get("from")), "date")}
        {chip(categories.find((c) => c.slug === cat)?.name ?? "Category", Boolean(cat), "category")}
        {chip(priceOptions.find((o) => o.v === price)?.l.replace("Any price", "Price") ?? "Price", Boolean(price), "price")}
        {chip("More", Boolean(sort || sp.get("city")), "more")}
        <button onClick={() => setParam({ avail: sp.get("avail") === "1" ? null : "1" })} aria-pressed={sp.get("avail") === "1"}
          className={cn("inline-flex h-10 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition", sp.get("avail") === "1" ? "border-accent bg-accent text-accent-ink" : "border-white/10 bg-raised text-fg")}>
          Tickets available
        </button>
      </div>

      <Sheet open={sheet === "date"} onClose={() => setSheet(null)} title="Date">
        <div className="flex flex-col gap-1">
          {whenOptions.map((o) => <Option key={o.v} label={o.l} active={when === o.v && !sp.get("from")} onClick={() => { setSheet(null); setParam({ when: o.v || null, from: null, to: null }); }} />)}
          <form className="mt-3 grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setSheet(null); setParam({ when: null, from: String(f.get("from") || "") || null, to: String(f.get("to") || "") || null }); }}>
            <Input type="date" name="from" defaultValue={sp.get("from") ?? ""} aria-label="From" />
            <Input type="date" name="to" defaultValue={sp.get("to") ?? ""} aria-label="To" />
            <Button className="col-span-2" variant="secondary">Apply dates</Button>
          </form>
        </div>
      </Sheet>
      <Sheet open={sheet === "category"} onClose={() => setSheet(null)} title="Category">
        <div className="flex flex-col gap-1">
          <Option label="All categories" active={!cat} onClick={() => { setSheet(null); setParam({ category: null }); }} />
          {categories.map((c) => <Option key={c.slug} label={c.name} active={cat === c.slug} onClick={() => { setSheet(null); setParam({ category: c.slug }); }} />)}
        </div>
      </Sheet>
      <Sheet open={sheet === "price"} onClose={() => setSheet(null)} title="Price">
        <div className="flex flex-col gap-1">
          {priceOptions.map((o) => <Option key={o.v} label={o.l} active={price === o.v} onClick={() => { setSheet(null); setParam({ free: o.v === "free" ? "1" : null, max: o.v && o.v !== "free" ? o.v : null }); }} />)}
        </div>
      </Sheet>
      <Sheet open={sheet === "more"} onClose={() => setSheet(null)} title="More filters">
        <div className="flex flex-col gap-1">
          <p className="px-3 pb-1 text-xs font-semibold text-faint uppercase">Sort by</p>
          {sortOptions.map((o) => <Option key={o.v} label={o.l} active={sort === o.v} onClick={() => { setSheet(null); setParam({ sort: o.v || null }); }} />)}
          <form className="mt-3 flex gap-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setSheet(null); setParam({ city: String(f.get("city") || "") || null }); }}>
            <Input name="city" placeholder="City" defaultValue={sp.get("city") ?? ""} />
            <Button variant="secondary">Apply</Button>
          </form>
          <button className="mt-2 h-11 rounded-xl text-sm text-muted" onClick={() => { setSheet(null); router.push(path); }}>Clear all filters</button>
        </div>
      </Sheet>
    </div>
  );
}

function Option({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={cn("flex h-12 items-center justify-between rounded-2xl px-3 text-left", active ? "bg-raised font-semibold" : "hover:bg-raised")}>
      {label}{active ? <span className="size-2 rounded-full bg-accent" /> : null}
    </button>
  );
}
