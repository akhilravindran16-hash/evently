"use client";
import { useEffect } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global { interface Window { __tvInstall?: InstallEvent | null } }

export function RegisterServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
    // Keep Chrome's install prompt so "Get the app" can show it later.
    const onPrompt = (e: Event) => { e.preventDefault(); window.__tvInstall = e as InstallEvent; window.dispatchEvent(new Event("tv-install-ready")); };
    const onInstalled = () => { window.__tvInstall = null; window.dispatchEvent(new Event("tv-installed")); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);
  return null;
}
