import type { ReactNode } from "react";
import { Search } from "lucide-react";

export function DataTable({ head, rows, min = 760, empty = "Nothing here yet." }: { head: ReactNode[]; rows: ReactNode[][]; min?: number; empty?: string }) {
  if (!rows.length) return <p className="rounded-card bg-surface p-8 text-center text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-card bg-surface">
      <table className="w-full text-left text-sm" style={{ minWidth: min }}>
        <thead className="text-muted"><tr className="border-b border-white/8">{head.map((h, i) => <th key={i} className="px-4 py-3 font-normal">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-white/5 last:border-0">{r.map((c, j) => <td key={j} className="px-4 py-3 align-middle">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function SearchBar({ q, placeholder, children }: { q: string; placeholder: string; children?: ReactNode }) {
  return (
    <form className="flex flex-wrap gap-2">
      <label className="relative min-w-64 flex-1"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" /><input name="q" defaultValue={q} placeholder={placeholder} className="h-11 w-full rounded-xl border border-white/10 bg-surface pr-3 pl-9 text-sm" /></label>
      {children}
      <button className="h-11 rounded-xl bg-raised px-5 text-sm font-medium">Search</button>
    </form>
  );
}

export const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 120) : "");
