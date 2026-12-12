"use client";
import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Opt in to push on this device. Hidden when VAPID keys aren't configured. */
export function PushToggle({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<"unsupported" | "off" | "on" | "denied" | "loading">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Browser capability checks can only run after hydration.
    /* eslint-disable react-hooks/set-state-in-effect */
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) { setState("unsupported"); return; }
    if (Notification.permission === "denied") { setState("denied"); return; }
    navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()).then((s) => setState(s ? "on" : "off"), () => setState("off"));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  async function enable() {
    setError(null);
    try {
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
      const res = await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(s.toJSON()) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Couldn't turn on notifications");
      setState("on");
    } catch (e) { setError((e as Error).message); }
  }
  async function disable() {
    const reg = await navigator.serviceWorker.getRegistration();
    const s = await reg?.pushManager.getSubscription();
    if (s) { await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: s.endpoint }) }); await s.unsubscribe(); }
    setState("off");
  }

  if (!publicKey || state === "unsupported") return <p className="text-sm text-faint">Push notifications aren&apos;t available on this device. On iPhone, add TIVIO.ie to your Home Screen first.</p>;
  if (state === "denied") return <p className="text-sm text-faint">Notifications are blocked for TIVIO.ie in your browser settings.</p>;
  return (
    <div className="flex flex-col gap-2">
      {state === "on"
        ? <Button variant="secondary" onClick={disable}><BellOff className="size-4" />Turn off on this device</Button>
        : <Button variant="secondary" onClick={enable} loading={state === "loading"}><Bell className="size-4" />Turn on push notifications</Button>}
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}
