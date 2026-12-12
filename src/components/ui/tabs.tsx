import Link from "next/link";
import { cn } from "@/lib/cn";

/** Link-based tabs: state lives in the URL so tabs work without JavaScript and survive refresh. */
export function LinkTabs({ tabs, active, className }: { tabs: { key: string; label: string; href: string; count?: number }[]; active: string; className?: string }) {
  return (
    <nav className={cn("flex gap-1 rounded-full bg-raised p-1", className)}>
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} scroll={false} aria-current={t.key === active ? "page" : undefined}
          className={cn("flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-medium whitespace-nowrap transition", t.key === active ? "bg-fg text-ink" : "text-muted hover:text-fg")}>
          {t.label}{t.count != null ? <span className="text-xs opacity-60">{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
