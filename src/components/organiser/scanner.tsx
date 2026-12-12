"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, CheckCircle2, Keyboard, XCircle, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/cn";

type Result = { result: "accepted" | "duplicate" | "invalid" | "wrong_event" | "not_valid"; ticket?: { holderName: string; ticketType: string; admits: number; seat: string | null; code: string }; checkedInAt?: string; status?: string; counts?: { inside: number; total: number }; error?: string };

const copy: Record<Result["result"], { title: string; tone: "ok" | "warn" | "bad" }> = {
  accepted: { title: "Valid ticket", tone: "ok" }, duplicate: { title: "Already scanned", tone: "warn" }, invalid: { title: "Not a valid ticket", tone: "bad" },
  wrong_event: { title: "Ticket for another event", tone: "bad" }, not_valid: { title: "Ticket not valid", tone: "bad" },
};

/** Camera QR scanner. Uses the native BarcodeDetector when available, otherwise decodes frames with jsQR (iOS Safari). */
export function Scanner({ eventId, initialCounts }: { eventId: string; initialCounts: { inside: number; total: number } }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const busy = useRef(false);
  const last = useRef<{ v: string; t: number }>({ v: "", t: 0 });
  const [on, setOn] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [counts, setCounts] = useState(initialCounts);
  const [manual, setManual] = useState("");

  const submit = useCallback(async (input: string) => {
    if (busy.current) return;
    const now = Date.now();
    if (input === last.current.v && now - last.current.t < 3000) return; // same code still in frame
    last.current = { v: input, t: now };
    busy.current = true;
    try {
      const r = await fetch("/api/organiser/checkin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eventId, input, device: navigator.userAgent.slice(0, 80) }) });
      const j: Result = await r.json();
      if (!r.ok) setRes({ result: "invalid", error: j.error ?? "Scan failed" });
      else { setRes(j); if (j.counts) setCounts(j.counts); navigator.vibrate?.(j.result === "accepted" ? 80 : [60, 60, 60]); }
    } catch { setRes({ result: "invalid", error: "No connection. Check your signal and try again." }); }
    finally { busy.current = false; }
  }, [eventId]);

  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null, raf = 0, stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        const v = video.current!; v.srcObject = stream; await v.play();
        type BD = { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> };
        const Native = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => BD }).BarcodeDetector;
        const detector = Native ? new Native({ formats: ["qr_code"] }) : null;
        const jsQR = detector ? null : (await import("jsqr")).default;
        const tick = async () => {
          if (stopped) return;
          if (v.readyState >= 2 && !busy.current) {
            let value: string | undefined;
            if (detector) value = (await detector.detect(v).catch(() => []))[0]?.rawValue;
            else if (jsQR) {
              const c = canvas.current!, w = 480, h = Math.round((v.videoHeight / v.videoWidth) * w) || 360;
              c.width = w; c.height = h; const ctx = c.getContext("2d", { willReadFrequently: true })!;
              ctx.drawImage(v, 0, 0, w, h);
              value = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" })?.data;
            }
            if (value) await submit(value);
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch (e) {
        setCamError((e as Error).name === "NotAllowedError" ? "Camera permission was denied. Allow it in your browser settings, or type ticket codes below." : "Couldn't start the camera on this device. Type ticket codes below instead.");
        setOn(false);
      }
    })();
    return () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [on, submit]);

  const c = res ? copy[res.result] : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between rounded-card bg-surface p-4">
        <div><p className="text-sm text-muted">Checked in</p><p className="text-2xl font-semibold tabular-nums">{counts.inside} <span className="text-base text-muted">/ {counts.total}</span></p></div>
        <div className="h-2 w-32 overflow-hidden rounded-full bg-raised"><div className="h-full bg-accent" style={{ width: `${counts.total ? (counts.inside / counts.total) * 100 : 0}%` }} /></div>
      </div>
      <div className="relative aspect-square overflow-hidden rounded-card bg-black md:aspect-video">
        <video ref={video} playsInline muted className={cn("size-full object-cover", !on && "hidden")} />
        <canvas ref={canvas} className="hidden" />
        {on ? <div className="pointer-events-none absolute inset-[18%] rounded-3xl border-2 border-accent/80 shadow-[0_0_0_9999px_rgb(0_0_0/0.35)]" /> : (
          <button onClick={() => { setCamError(null); setOn(true); }} className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted"><Camera className="size-10" /><span className="font-medium text-fg">Start camera</span></button>
        )}
        {c ? (
          <button onClick={() => setRes(null)} className={cn("absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-2xl p-4 text-left text-ink", c.tone === "ok" ? "bg-success" : c.tone === "warn" ? "bg-warning" : "bg-danger text-white")} aria-live="assertive">
            {c.tone === "ok" ? <CheckCircle2 className="size-8 shrink-0" /> : c.tone === "warn" ? <AlertTriangle className="size-8 shrink-0" /> : <XCircle className="size-8 shrink-0" />}
            <span className="min-w-0">
              <span className="block text-lg font-bold">{res?.error ?? c.title}</span>
              {res?.ticket ? <span className="block text-sm font-medium">{res.ticket.holderName} · {res.ticket.ticketType}{res.ticket.admits > 1 ? ` · admits ${res.ticket.admits}` : ""}{res.ticket.seat ? ` · ${res.ticket.seat}` : ""}</span> : null}
              {res?.result === "duplicate" && res.checkedInAt ? <span className="block text-sm">First scanned at {new Date(res.checkedInAt).toLocaleTimeString("en-IE", { hour: "2-digit", minute: "2-digit" })}</span> : null}
              {res?.result === "not_valid" && res.status ? <span className="block text-sm capitalize">Status: {res.status.replace("_", " ")}</span> : null}
            </span>
          </button>
        ) : null}
      </div>
      {camError ? <p className="text-sm text-warning">{camError}</p> : null}
      {on ? <button onClick={() => setOn(false)} className="flex items-center justify-center gap-2 text-sm text-muted"><CameraOff className="size-4" />Stop camera</button> : null}
      <form onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { last.current = { v: "", t: 0 }; submit(manual.trim().toUpperCase()); setManual(""); } }} className="flex gap-2">
        <label className="relative flex-1"><Keyboard className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" /><span className="sr-only">Ticket code</span>
          <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Type a 10-character ticket code" className="h-12 w-full rounded-xl border border-white/10 bg-surface pr-3 pl-9 font-mono uppercase" autoCapitalize="characters" /></label>
        <button className="h-12 rounded-xl bg-accent px-5 font-semibold text-ink">Check</button>
      </form>
    </div>
  );
}
