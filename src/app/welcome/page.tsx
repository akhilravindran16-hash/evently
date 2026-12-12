import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export const metadata: Metadata = { title: "Welcome" };

/** First-run screen (PWA start). */
export default function WelcomePage() {
  return (
    <main className="relative mx-auto flex min-h-dvh max-w-md flex-col bg-ink">
      <div className="absolute inset-x-0 top-0 h-[62dvh]">
        <Image src="/demo/hero.svg" alt="" fill priority sizes="448px" className="object-cover grayscale" unoptimized />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/10 via-ink/40 to-ink" />
      </div>
      <div className="relative mt-auto flex flex-col gap-5 px-6 pb-[calc(env(safe-area-inset-bottom)+28px)]">
        <h1 className="text-[2.6rem] leading-[1.02] font-bold tracking-[-0.04em]">Discover and book unforgettable events</h1>
        <p className="text-lg leading-snug text-fg/85">Live music, parties, food, culture and more – all in one place.</p>
        <div className="mt-10 flex flex-col items-center gap-5">
          <Link href="/login?mode=signup" className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-ink active:scale-[.98]">Get started<ArrowRight className="size-5" /></Link>
          <Link href="/" className="font-medium">Browse events</Link>
        </div>
      </div>
    </main>
  );
}
