import Link from "next/link";
import { Logo } from "@/components/site/logo";

export default function NotFound() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo />
      <div>
        <p className="eyebrow">404</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">This page has left the stage</h1>
        <p className="mt-2 max-w-md text-muted">The link may be old, or the event may no longer be listed.</p>
      </div>
      <div className="flex gap-3">
        <Link href="/" className="flex h-12 items-center rounded-full bg-accent px-6 font-semibold text-accent-ink">Discover events</Link>
        <Link href="/search" className="flex h-12 items-center rounded-full border border-edge px-6 font-medium">Search</Link>
      </div>
    </main>
  );
}
