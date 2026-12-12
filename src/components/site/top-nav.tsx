import Link from "next/link";
import { cookies } from "next/headers";
import { CalendarPlus, Heart, UserRound } from "lucide-react";
import { getViewer, hasAdminRole } from "@/lib/auth/session";
import { getCities } from "@/lib/queries/events";
import { CityPicker } from "./city-picker";
import { Logo } from "./logo";
import { TopNavLinks } from "./top-nav-links";

/** Desktop header: logo, Events / Organisers / Help, city, saved, account and Create Event. Phones use the bottom navigation. */
export async function TopNav() {
  const [viewer, jar, cities] = await Promise.all([getViewer(), cookies(), getCities()]);
  const city = decodeURIComponent(jar.get("ev_city")?.value ?? "Dublin");
  const cityNames = [...new Set([city, ...cities.map((c) => c.city).filter((c) => c !== "Online")])];
  const item = "flex h-10 items-center gap-2 rounded-full px-3 text-[15px] font-medium text-fg/90 transition hover:bg-white/5 hover:text-fg";
  return (
    <header className="sticky top-0 z-40 hidden border-b border-white/8 bg-ink/90 backdrop-blur-xl md:block">
      <div className="page flex h-16 items-center gap-8">
        <div className="flex items-center"><Logo size="sm" className="[&_img]:!h-[28px]" /></div>
        <TopNavLinks />
        <div className="ml-auto flex items-center gap-2">
          <CityPicker city={city} cities={cityNames} className="h-10 min-w-[140px] justify-between rounded-control border border-edge bg-white/[0.04] px-4 hover:bg-white/10 lg:min-w-[220px]" />
          <Link href="/saved" className={item}><Heart className="size-5" /><span className="hidden lg:inline">Saved</span></Link>
          {viewer ? (
            <>
              <Link href="/my-tickets" className={item}>Tickets</Link>
              {hasAdminRole(viewer) ? <Link href="/admin" className={item}>Admin</Link> : null}
              <Link href="/profile" aria-label="Profile" className="flex size-10 items-center justify-center rounded-full bg-fg text-sm font-bold text-ink">
                {(viewer.fullName ?? viewer.email).slice(0, 1).toUpperCase()}
              </Link>
            </>
          ) : (
            <Link href="/login" className={item}><UserRound className="size-5" />Sign In</Link>
          )}
          <Link href="/organiser/events/new" className="ml-2 flex h-10 items-center gap-2 rounded-control bg-accent px-4 text-[15px] font-semibold text-accent-ink transition hover:brightness-105">
            <CalendarPlus className="size-[18px]" />Create Event
          </Link>
        </div>
      </div>
    </header>
  );
}
