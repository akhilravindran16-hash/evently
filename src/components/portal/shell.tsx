"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { NavIcon, type NavIconName } from "./nav-icon";
import { BrandMark } from "@/components/site/logo";

export interface NavItem { href: string; label: string; icon: NavIconName; exact?: boolean }

/** Sidebar layout shared by the organiser and admin portals (collage: dark rail, wordmark + role label, pill active state, card at the bottom). */
export function PortalShell({ role, nav, footer, topRight, children }: { role: string; nav: NavItem[]; footer?: ReactNode; topRight?: ReactNode; children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const matches = (n: NavItem) => (n.exact ? path === n.href : path === n.href || path.startsWith(n.href + "/"));
  // The most specific match wins, so "Create event" lights up instead of "Events" on its page.
  const best = nav.filter(matches).sort((a, b) => b.href.length - a.href.length)[0];
  const active = (n: NavItem) => best?.href === n.href;
  const links = (
    <nav className="flex flex-col gap-1">
      {nav.map((n) => (
        <Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={active(n) ? "page" : undefined}
          className={cn("flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] text-fg/85 transition hover:bg-white/5", active(n) && "bg-white/12 font-medium text-fg shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]")}>
          <NavIcon name={n.icon} className="size-[18px]" />{n.label}
        </Link>
      ))}
    </nav>
  );
  const brand = (
    <Link href="/" className="block px-2">
      <BrandMark tagline size="sm" className="[&_img]:!h-[34px] [&>span]:text-[12px]" />
      <span className="mt-4 block text-[15px] font-semibold text-fg">{role}</span>
    </Link>
  );
  return (
    <div className="min-h-dvh bg-ink md:flex">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-8 border-r border-white/5 bg-[#0e0e10] p-4 pt-7 md:flex">
        {brand}
        {links}
        <div className="mt-auto">{footer}</div>
      </aside>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/5 bg-ink/90 px-4 backdrop-blur md:hidden">
        <button aria-label="Menu" onClick={() => setOpen(true)} className="flex size-10 items-center justify-center rounded-full bg-raised"><Menu className="size-5" /></button>
        <span className="flex items-center gap-2"><BrandMark size="sm" /><span className="text-sm text-muted">{role}</span></span>
        <div className="flex size-10 items-center justify-center">{topRight}</div>
      </header>
      {open ? (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal aria-label="Menu">
          <div className="absolute inset-0 bg-black/70" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col gap-8 bg-[#0e0e10] p-4 pt-6">
            <div className="flex items-start justify-between">{brand}<button aria-label="Close" onClick={() => setOpen(false)} className="flex size-9 items-center justify-center rounded-full bg-raised"><X className="size-4" /></button></div>
            {links}
            <div className="mt-auto">{footer}</div>
          </div>
        </div>
      ) : null}
      <main className="min-w-0 flex-1 px-4 pt-6 pb-16 md:px-10 md:pt-10">{children}</main>
    </div>
  );
}
