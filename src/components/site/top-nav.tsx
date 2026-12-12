import Link from "next/link";
import { Search } from "lucide-react";
import { getViewer, hasAdminRole } from "@/lib/auth/session";
import { LinkButton } from "@/components/ui/button";
import { Logo } from "./logo";

/** Desktop header. Mobile uses the bottom navigation instead. */
export async function TopNav() {
  const viewer = await getViewer();
  return (
    <header className="sticky top-0 z-40 hidden border-b border-white/5 bg-ink/80 backdrop-blur-xl md:block">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-8 px-6 lg:px-10">
        <Logo />
        <nav aria-label="Primary" className="flex items-center gap-6 text-sm font-medium text-muted">
          <Link href="/search" className="hover:text-fg">Events</Link>
          <Link href="/organiser" className="hover:text-fg">Organise</Link>
          <Link href="/pricing" className="hover:text-fg">Pricing</Link>
          {viewer ? <Link href="/my-tickets" className="hover:text-fg">My tickets</Link> : null}
          {viewer ? <Link href="/saved" className="hover:text-fg">Saved</Link> : null}
          {hasAdminRole(viewer) ? <Link href="/admin" className="hover:text-fg">Admin</Link> : null}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <Link href="/search" aria-label="Search" className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-raised hover:text-fg"><Search className="size-5" /></Link>
          {viewer ? (
            <Link href="/profile" className="flex items-center gap-2 rounded-full bg-raised py-1 pr-4 pl-1 text-sm font-medium">
              <span className="flex size-8 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-ink">{(viewer.fullName ?? viewer.email).slice(0, 1).toUpperCase()}</span>
              {viewer.fullName?.split(" ")[0] ?? "Profile"}
            </Link>
          ) : (
            <Link href="/login" className="text-sm font-medium text-fg hover:text-accent">Log in</Link>
          )}
          <LinkButton href="/organiser/events/create" size="sm">Create event</LinkButton>
        </div>
      </div>
    </header>
  );
}
