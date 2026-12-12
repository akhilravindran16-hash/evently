import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-4 pt-[calc(var(--safe-top)+20px)] md:pt-10">
      <div>
        <h1 className="text-[2rem] leading-tight font-bold tracking-[-0.03em] md:text-headline">{title}</h1>
        {subtitle ? <p className="mt-1 text-muted">{subtitle}</p> : null}
      </div>
      {action}
    </header>
  );
}
