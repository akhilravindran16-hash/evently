"use client";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/cn";

export function QuantityStepper({ value, min = 0, max, onChange, label, disabled }: { value: number; min?: number; max: number; onChange: (v: number) => void; label: string; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-1 rounded-full border border-white/5 bg-raised p-1" role="group" aria-label={label}>
      <button type="button" aria-label={`Fewer ${label}`} disabled={disabled || value <= min} onClick={() => onChange(Math.max(min, value - 1))}
        className="flex size-9 items-center justify-center rounded-full transition hover:bg-line disabled:opacity-30"><Minus className="size-4" /></button>
      <span className="w-7 text-center font-semibold tabular-nums" aria-live="polite">{value}</span>
      <button type="button" aria-label={`More ${label}`} disabled={disabled || value >= max} onClick={() => onChange(Math.min(max, value + 1))}
        className={cn("flex size-9 items-center justify-center rounded-full transition hover:bg-line disabled:opacity-30", value > 0 && "text-accent")}><Plus className="size-4" strokeWidth={value > 0 ? 2.8 : 2} /></button>
    </div>
  );
}
