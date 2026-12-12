"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Menu, UserRound, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { NavIcon, type NavIconName } from "./nav-icon";
import { BrandMark } from "@/components/site/logo";

export interface NavItem { href: string; label: string; icon: NavIconName; exact?: boolean }

/** Sidebar layout shared by the organiser and admin portals (collage: dark rail, wordmark + role label, pill active state, card at the bottom). */
export function PortalShell({ role, nav, footer, topRight, tabs, children }: { role: string; nav: NavItem[]; footer?: ReactNode; topRight?: ReactNode; tabs?: NavItem[]; children: ReactNode }) {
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
      {tabs ? (
        // App-style header: wordmark with the role under it, bell, and the avatar opening the full menu.
        <header className="sticky top-0 z-30 flex items-center justify-between bg-ink/90 px-4 pt-[calc(var(--safe-top)+10px)] pb-2 backdrop-blur md:hidden">
          <Link href="/organiser" className="flex flex-col items-start leading-none"><BrandMark size="md" className="[&_img]:!h-[26px]" /><span className="mt-1 pl-[26px] text-[12px] text-fg/80">{role}</span></Link>
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center">{topRight}</div>
            <button aria-label="Account and menu" onClick={() => setOpen(true)} className="flex size-9 items-center justify-center rounded-full bg-fg text-ink"><UserRound className="size-5" /></button>
          </div>
        </header>
      ) : (
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/5 bg-ink/90 px-4 backdrop-blur md:hidden">
          <button aria-label="Menu" onClick={() => setOpen(true)} className="flex size-10 items-center justify-center rounded-full bg-raised"><Menu className="size-5" /></button>
          <span className="flex items-center gap-2"><BrandMark size="sm" /><span className="text-sm text-muted">{role}</span></span>
          <div className="flex size-10 items-center justify-center">{topRight}</div>
        </header>
      )}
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
      <main className={cn("min-w-0 flex-1 px-4 pt-4 md:px-10 md:pt-10 md:pb-16", tabs ? "pb-[calc(84px+var(--safe-bottom))]" : "pb-16")}>{children}</main>
      {tabs ? (
        <nav aria-label="Organiser" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-white/8 bg-[#0e0e10]/95 pb-[var(--safe-bottom)] backdrop-blur md:hidden">
          {tabs.map((t) => {
            const on = (t.exact ? path === t.href : path === t.href || path.startsWith(t.href + "/")) && !(t.href === "/organiser/events" && path === "/organiser/events/new");
            return (
              <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px]", on ? "font-medium text-accent" : "text-fg/75")}>
                <NavIcon name={t.icon} className="size-[22px]" />{t.label}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}
