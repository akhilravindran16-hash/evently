import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function EmptyState({ icon, title, body, action, className }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-3 rounded-card bg-surface px-6 py-12 text-center", className)}>
      {icon ? <div className="mb-1 flex size-14 items-center justify-center rounded-full bg-raised text-accent">{icon}</div> : null}
      <h3 className="text-lg font-semibold">{title}</h3>
      {body ? <p className="max-w-sm text-[15px] text-muted">{body}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ title = "Something went wrong", body, action }: { title?: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-card bg-danger/8 px-6 py-10 text-center">
      <h3 className="text-lg font-semibold text-fg">{title}</h3>
      {body ? <p className="max-w-sm text-[15px] text-muted">{body}</p> : null}
      {action}
    </div>
  );
}

export function Notice({ tone = "neutral", children, className }: { tone?: "neutral" | "warning" | "danger" | "success" | "accent"; children: ReactNode; className?: string }) {
  const t = { neutral: "bg-raised text-muted", warning: "bg-warning/10 text-warning", danger: "bg-danger/10 text-danger", success: "bg-success/10 text-success", accent: "bg-accent-soft text-accent" }[tone];
  return <div className={cn("rounded-2xl px-4 py-3 text-sm leading-relaxed", t, className)}>{children}</div>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-2xl", className)} aria-hidden />;
}

export function EventCardSkeleton({ wide }: { wide?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-3", wide ? "w-[78vw] max-w-80" : "w-full")}>
      <Skeleton className="aspect-[4/3] w-full rounded-media" />
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-3 w-1/2" />
    </div>
  );
}

export function RowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex gap-4">
          <Skeleton className="size-20 shrink-0 rounded-2xl" />
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
