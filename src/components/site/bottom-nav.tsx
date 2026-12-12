"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, House, Search, Ticket, User } from "lucide-react";
import { cn } from "@/lib/cn";

const items = [
  { href: "/", label: "Discover", icon: House, match: (p: string) => p === "/" },
  { href: "/search", label: "Search", icon: Search, match: (p: string) => p.startsWith("/search") },
  { href: "/saved", label: "Saved", icon: Heart, match: (p: string) => p.startsWith("/saved") },
  { href: "/my-tickets", label: "Tickets", icon: Ticket, match: (p: string) => p.startsWith("/my-tickets") },
  { href: "/profile", label: "Profile", icon: User, match: (p: string) => p.startsWith("/profile") || p.startsWith("/settings") || p.startsWith("/login") },
];

/** App-like bottom navigation for phones; hidden on desktop and on focused flows. */
export function BottomNav() {
  const path = usePathname();
  if (/^\/(checkout|event\/|booking\/)/.test(path)) return null;
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-40 border-t border-white/5 bg-ink/85 pb-[var(--safe-bottom)] backdrop-blur-xl md:hidden">
      <ul className="mx-auto grid h-[var(--bottom-nav-h)] max-w-md grid-cols-5">
        {items.map(({ href, label, icon: Icon, match }) => {
          const active = match(path);
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined} className={cn("flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition", active ? "text-accent" : "text-muted")}>
                <Icon className="size-6" strokeWidth={active ? 2.2 : 1.7} fill={active && (Icon === House || Icon === Heart || Icon === Ticket) ? "currentColor" : "none"} fillOpacity={Icon === House ? 1 : 0.25} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
