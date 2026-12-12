"use client";
import { useEffect, useState } from "react";
import { Download, EllipsisVertical, Share, SquarePlus } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";

const installed = () =>
  typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
const isIOS = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);

/**
 * "Get the app": installs TIVIO.ie as a home-screen app. Chrome and Android use the browser's own
 * install prompt; iPhone shows the two Safari steps. Hidden once the app is installed.
 */
export function GetAppButton({ className }: { className?: string }) {
  const [show, setShow] = useState(false);
  const [help, setHelp] = useState<null | "ios" | "other">(null);
  useEffect(() => {
    const sync = () => setShow(!installed());
    sync();
    window.addEventListener("tv-installed", sync);
    return () => window.removeEventListener("tv-installed", sync);
  }, []);
  if (!show) return null;
  const install = async () => {
    const p = window.__tvInstall;
    if (p) {
      await p.prompt();
      const { outcome } = await p.userChoice;
      window.__tvInstall = null;
      if (outcome === "accepted") setShow(false);
      return;
    }
    setHelp(isIOS() ? "ios" : "other");
  };
  return (
    <>
      <button type="button" onClick={install} aria-label="Get the app" className={cn("inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2 text-[10px] font-bold uppercase tracking-wide text-accent backdrop-blur-md transition active:scale-95", className)}>
        <Download className="size-3" aria-hidden />Get the app
      </button>
      <Sheet open={help !== null} onClose={() => setHelp(null)} title="Get the TIVIO.ie app">
        <div className="flex flex-col gap-4 text-[15px]">
          <p className="text-muted">Add TIVIO.ie to your home screen. It opens full screen like an app, and your tickets are one tap away.</p>
          {help === "ios" ? (
            <ol className="flex flex-col gap-3">
              <li className="flex items-center gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-raised"><Share className="size-[18px]" /></span><span>Tap <b>Share</b> at the bottom of Safari.</span></li>
              <li className="flex items-center gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-raised"><SquarePlus className="size-[18px]" /></span><span>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</span></li>
            </ol>
          ) : (
            <ol className="flex flex-col gap-3">
              <li className="flex items-center gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-raised"><EllipsisVertical className="size-[18px]" /></span><span>Open your browser menu.</span></li>
              <li className="flex items-center gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-raised"><SquarePlus className="size-[18px]" /></span><span>Choose <b>Install app</b> or <b>Add to Home screen</b>.</span></li>
            </ol>
          )}
          <button type="button" onClick={() => setHelp(null)} className="mt-1 h-11 rounded-full bg-accent font-semibold text-accent-ink">Got it</button>
        </div>
      </Sheet>
    </>
  );
}
