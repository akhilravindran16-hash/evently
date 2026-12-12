"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const LINKS = [
  { href: "/events", label: "Events", match: (p: string) => p === "/events" || p.startsWith("/event/") || p === "/search" },
  { href: "/organiser/register", label: "Organisers", match: (p: string) => p.startsWith("/organiser") },
  { href: "/help", label: "Help", match: (p: string) => p === "/help" },
];

/** Primary links with a lime underline on the current section. */
export function TopNavLinks() {
  const path = usePathname();
  return (
    <nav aria-label="Primary" className="flex h-16 items-stretch gap-6 text-[15px] font-medium">
      {LINKS.map((l) => {
        const on = l.match(path);
        return (
          <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined}
            className={cn("relative flex items-center text-fg/85 transition hover:text-fg", on && "text-fg after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-full after:bg-accent")}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
