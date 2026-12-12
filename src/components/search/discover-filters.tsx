"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/cn";

export const WHEN = [
  { v: "", l: "Any date" }, { v: "today", l: "Today" }, { v: "tomorrow", l: "Tomorrow" }, { v: "weekend", l: "This weekend" }, { v: "week", l: "Next 7 days" }, { v: "month", l: "Next 30 days" },
];
export const PRICE = [{ v: "", l: "Any price" }, { v: "20", l: "Under €20" }, { v: "50", l: "Under €50" }, { v: "100", l: "Under €100" }];

/**
 * Filters for the "Discover all events" grid: city, date, category, price, free and availability.
 * Each change updates the URL (so results are shareable and work without JavaScript on reload) and resets paging.
 */
export function DiscoverFilters({ categories, cities, city }: { categories: { slug: string; name: string }[]; cities: string[]; city: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const set = (k: string, v: string | null) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set(k, v); else p.delete(k);
    p.delete("page");
    start(() => router.push(`${path}?${p}#discover`, { scroll: false }));
  };
  const active = ["dcity", "dwhen", "dcat", "dmax", "dfree", "davail"].some((k) => sp.get(k));
  const select = "h-11 shrink-0 appearance-none rounded-full border border-edge bg-raised bg-[length:16px] bg-[right_14px_center] bg-no-repeat pr-10 pl-4 text-sm font-medium text-fg outline-none transition hover:border-white/20 focus-visible:border-accent";
  const chevron = { backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' stroke='%239a9aa1' stroke-width='2' viewBox='0 0 24 24'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" };
  const toggle = (k: string, label: string) => {
    const on = sp.get(k) === "1";
    return (
      <button type="button" aria-pressed={on} onClick={() => set(k, on ? null : "1")}
        className={cn("h-11 shrink-0 rounded-full border px-4 text-sm font-medium transition", on ? "border-accent bg-accent text-accent-ink" : "border-edge bg-raised text-fg hover:border-white/20")}>
        {label}
      </button>
    );
  };
  return (
    <div className={cn("-mx-5 flex items-center gap-2 overflow-x-auto px-5 pb-1 scrollbar-none md:mx-0 md:flex-wrap md:px-0", pending && "opacity-70")} role="group" aria-label="Filter events">
      <SlidersHorizontal className="mr-1 hidden size-5 shrink-0 text-muted md:block" aria-hidden />
      <select aria-label="City" className={select} style={chevron} value={sp.get("dcity") ?? ""} onChange={(e) => set("dcity", e.target.value || null)}>
        <option value="">All cities</option>
        {cities.map((c) => <option key={c} value={c}>{c}{c === city ? " (yours)" : ""}</option>)}
      </select>
      <select aria-label="Date" className={select} style={chevron} value={sp.get("dwhen") ?? ""} onChange={(e) => set("dwhen", e.target.value || null)}>
        {WHEN.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
      <select aria-label="Category" className={select} style={chevron} value={sp.get("dcat") ?? ""} onChange={(e) => set("dcat", e.target.value || null)}>
        <option value="">All categories</option>
        {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
      </select>
      <select aria-label="Price" className={select} style={chevron} value={sp.get("dmax") ?? ""} onChange={(e) => set("dmax", e.target.value || null)}>
        {PRICE.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
      {toggle("dfree", "Free")}
      {toggle("davail", "Tickets available")}
      {active ? (
        <button type="button" onClick={() => start(() => router.push(`${path}#discover`, { scroll: false }))} className="flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted hover:text-fg">
          <X className="size-4" /> Clear
        </button>
      ) : null}
    </div>
  );
}
