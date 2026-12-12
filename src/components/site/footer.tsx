import Link from "next/link";
import { Logo } from "./logo";

export function SiteFooter() {
  return (
    <footer className="mt-16 hidden border-t border-white/5 md:block">
      <div className="mx-auto grid max-w-7xl grid-cols-4 gap-8 px-10 py-12 text-sm">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="max-w-56 text-muted">Discover and book unforgettable events across Ireland and the UK.</p>
        </div>
        <div className="flex flex-col gap-2 text-muted">
          <span className="font-semibold text-fg">Discover</span>
          <Link href="/search?when=weekend" className="hover:text-fg">This weekend</Link>
          <Link href="/search?category=music" className="hover:text-fg">Music</Link>
          <Link href="/search?free=1" className="hover:text-fg">Free events</Link>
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
