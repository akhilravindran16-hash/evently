"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { RANGES, type RangeKey } from "@/lib/ranges";

export function RangeSelect({ value }: { value: RangeKey }) {
  const router = useRouter(), path = usePathname(), sp = useSearchParams();
  return (
    <label className="relative inline-flex">
      <span className="sr-only">Date range</span>
      <select value={value} onChange={(e) => { const q = new URLSearchParams(sp); q.set("range", e.target.value); router.push(`${path}?${q}`); }}
        className="h-11 appearance-none rounded-xl border border-white/10 bg-surface pr-10 pl-4 text-sm font-medium">
        {Object.entries(RANGES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" />
    </label>
  );
}
