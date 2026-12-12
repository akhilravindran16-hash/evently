import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import { Logo } from "@/components/site/logo";

export const metadata: Metadata = { title: "Offline" };
export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-5 px-6 text-center">
      <Logo />
      <div className="flex size-16 items-center justify-center rounded-full bg-raised text-accent"><WifiOff className="size-7" /></div>
      <h1 className="text-2xl font-semibold tracking-tight">You&apos;re offline</h1>
      <p className="text-muted">Check your connection and try again. Tickets you&apos;ve opened recently are saved on this device, so you can still show them at the door.</p>
      {/* A full page load, so the service worker can serve cached tickets. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/my-tickets" className="flex h-12 items-center justify-center rounded-full bg-accent px-6 font-semibold text-accent-ink">Open my tickets</a>
    </main>
  );
}
