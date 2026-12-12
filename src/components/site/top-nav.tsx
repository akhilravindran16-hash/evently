import Link from "next/link";
import { cookies } from "next/headers";
import { Heart, Search } from "lucide-react";
import { getViewer, hasAdminRole } from "@/lib/auth/session";
import { getCities } from "@/lib/queries/events";
import { LinkButton } from "@/components/ui/button";
import { CityPicker } from "./city-picker";
import { Logo } from "./logo";

/** Desktop header: logo, Discover and Events, city, search, saved, account and organiser access. Phones use the bottom navigation. */
export async function TopNav() {
  const [viewer, jar, cities] = await Promise.all([getViewer(), cookies(), getCities()]);
  const city = decodeURIComponent(jar.get("ev_city")?.value ?? "Dublin");
  const cityNames = [...new Set([city, ...cities.map((c) => c.city).filter((c) => c !== "Online")])];
  return (
    <header className="sticky top-0 z-40 hidden border-b border-transparent bg-gradient-to-b from-ink/95 to-ink/50 backdrop-blur-xl md:block">
      <div className="page flex h-16 items-center gap-6">
        <Logo size="sm" className="[&_img]:!h-[26px]" />
        <nav aria-label="Primary" className="flex items-center gap-1 text-[15px] font-medium">
          <Link href="/" className="rounded-full px-3 py-2 text-fg/85 transition hover:bg-white/5 hover:text-fg">Discover</Link>
          <Link href="/search" className="rounded-full px-3 py-2 text-fg/85 transition hover:bg-white/5 hover:text-fg">Events</Link>
        </nav>
        <CityPicker city={city} cities={cityNames} className="h-10 bg-white/6 px-4 hover:bg-white/10" />
        <form action="/search" role="search" className="flex h-10 max-w-sm flex-1 items-center gap-2.5 rounded-full bg-white/6 px-4 ring-1 ring-edge transition focus-within:bg-white/10 focus-within:ring-white/20">
          <Search className="size-4 text-muted" aria-hidden />
          <input name="q" aria-label="Search events" placeholder="Artists, shows, venues…" className="h-full flex-1 bg-transparent text-sm outline-none placeholder:text-faint" />
        </form>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/saved" aria-label="Saved events" className="flex size-10 items-center justify-center rounded-full text-fg/85 transition hover:bg-white/5 hover:text-fg"><Heart className="size-5" /></Link>
          {viewer ? (
            <>
              <Link href="/my-tickets" className="rounded-full px-3 py-2 text-[15px] font-medium text-fg/85 transition hover:bg-white/5 hover:text-fg">Tickets</Link>
              {hasAdminRole(viewer) ? <Link href="/admin" className="rounded-full px-3 py-2 text-[15px] font-medium text-fg/85 transition hover:bg-white/5 hover:text-fg">Admin</Link> : null}
              <Link href="/profile" aria-label="Profile" className="ml-1 flex size-10 items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-ink">
                {(viewer.fullName ?? viewer.email).slice(0, 1).toUpperCase()}
              </Link>
            </>
          ) : (
            <Link href="/login" className="rounded-full px-3 py-2 text-[15px] font-medium text-fg transition hover:bg-white/5">Sign in</Link>
          )}
          <LinkButton href="/organiser" variant="outline" size="sm" className="ml-2 h-10 border-white/15 px-4">For organisers</LinkButton>
        </div>
      </div>
    </header>
  );
}
