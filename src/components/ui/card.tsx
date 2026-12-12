import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Card({ className, ...rest }: ComponentProps<"div">) {
  return <div className={cn("rounded-card border border-edge bg-surface p-5 shadow-card", className)} {...rest} />;
}

type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "violet";
const tones: Record<Tone, string> = {
  neutral: "bg-raised text-muted",
  accent: "bg-accent-soft text-accent",
  success: "bg-success/12 text-success",
  warning: "bg-warning/12 text-warning",
  danger: "bg-danger/12 text-danger",
  violet: "bg-violet/15 text-violet",
};
export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-medium", tones[tone], className)}>{children}</span>;
}

export function Chip({ active, className, children, ...rest }: ComponentProps<"span"> & { active?: boolean }) {
  return (
    <span className={cn("inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition", active ? "bg-fg text-ink" : "bg-raised text-fg hover:bg-[#242428]", className)} {...rest}>
      {children}
    </span>
  );
}

export function Stat({ label, value, delta, hint }: { label: string; value: ReactNode; delta?: string | null; hint?: ReactNode }) {
  return (
    <Card className="flex flex-col gap-2 p-4">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tracking-tight tabular-nums">{value}</span>
        {delta ? <span className={cn("text-xs font-medium", delta.startsWith("-") ? "text-danger" : "text-accent")}>{delta}</span> : null}
      </span>
      {hint ? <span className="text-xs text-faint">{hint}</span> : null}
    </Card>
  );
}

export function SectionHeader({ title, eyebrow, action, className }: { title: string; eyebrow?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-end justify-between gap-4", className)}>
      <div className="flex flex-col gap-2">
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h2 className="text-title font-semibold md:text-[1.75rem] md:tracking-[-0.03em]">{title}</h2>
      </div>
      {action}
    </div>
  );
}
