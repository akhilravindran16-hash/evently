"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { PRICE, WHEN } from "./discover-filters";

// A pill that sizes to its label, with the native picker laid invisibly over it.
function Pill({ k, label, value, options, onPick }: { k: string; label: string; value: string; options: { v: string; l: string }[]; onPick: (k: string, v: string) => void }) {
  const current = options.find((o) => o.v === value && o.v);
  return (
    <label className={cn("relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[14px] font-medium transition focus-within:border-accent",
      value ? "border-accent/60 bg-accent-soft text-accent" : "border-edge bg-raised text-fg")}>
      {current ? current.l : label}
      <ChevronDown className="size-4" aria-hidden />
      <select aria-label={label} className="absolute inset-0 cursor-pointer appearance-none opacity-0" value={value} onChange={(e) => onPick(k, e.target.value)}>
        <option value="">{label}: any</option>
        {options.filter((o) => o.v).map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
    </label>
  );
}

/** Date, Category and Price pills for the events list. Each one updates the URL. */
export function EventsFilters({ categories }: { categories: { slug: string; name: string }[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set(k, v); else p.delete(k);
    start(() => router.replace(`${path}?${p}`, { scroll: false }));
  };
  const when = sp.get("when") ?? "", cat = sp.get("category") ?? "", max = sp.get("max") ?? "";
  return (
    <div className={cn("-mx-5 flex gap-2.5 overflow-x-auto px-5 scrollbar-none md:mx-0 md:px-0", pending && "opacity-70")} role="group" aria-label="Filter events">
      <Pill onPick={set} k="when" label="Date" value={when} options={WHEN.map((o) => ({ v: o.v, l: o.l }))} />
      <Pill onPick={set} k="category" label="Category" value={cat} options={categories.map((c) => ({ v: c.slug, l: c.name }))} />
      <Pill onPick={set} k="max" label="Price" value={max} options={PRICE.map((o) => ({ v: o.v, l: o.l }))} />
    </div>
  );
}
