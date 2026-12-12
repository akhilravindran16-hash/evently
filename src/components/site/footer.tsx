import Link from "next/link";
import { Logo } from "./logo";

export function SiteFooter() {
  return (
    <footer className="mt-16 hidden border-t border-edge md:block">
      <div className="page grid grid-cols-5 gap-8 py-14 text-sm">
        <div className="flex flex-col gap-3">
          <Logo tagline size="sm" />
          <p className="max-w-56 text-muted">Concerts, festivals, theatre, comedy and live shows across Ireland and the UK.</p>
        </div>
        <div className="flex flex-col gap-2 text-muted">
          <span className="font-semibold text-fg">Discover</span>
          <Link href="/search?category=concerts" className="hover:text-fg">Concerts</Link>
          <Link href="/search?category=festivals" className="hover:text-fg">Festivals</Link>
          <Link href="/search?category=theatre" className="hover:text-fg">Theatre</Link>
        </div>
        <div className="flex flex-col gap-2 text-muted">
          <span className="font-semibold text-fg">&nbsp;</span>
          <Link href="/search?category=comedy" className="hover:text-fg">Comedy</Link>
          <Link href="/search?category=live-shows" className="hover:text-fg">Live shows</Link>
          <Link href="/search?category=sports" className="hover:text-fg">Sports</Link>
        </div>
        <div className="flex flex-col gap-2 text-muted">
          <span className="font-semibold text-fg">Organisers</span>
          <Link href="/organiser/register" className="hover:text-fg">Start selling</Link>
          <Link href="/pricing" className="hover:text-fg">Pricing and fees</Link>
          <Link href="/organiser" className="hover:text-fg">Dashboard</Link>
        </div>
        <div className="flex flex-col gap-2 text-muted">
          <span className="font-semibold text-fg">Company</span>
          <Link href="/legal/terms" className="hover:text-fg">Terms</Link>
          <Link href="/legal/privacy" className="hover:text-fg">Privacy</Link>
          <Link href="/legal/refunds" className="hover:text-fg">Refund policy</Link>
        </div>
      </div>
    </footer>
  );
}
