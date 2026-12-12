"use client";
import { useState } from "react";
import { Check, Share } from "lucide-react";
import { cn } from "@/lib/cn";

export function ShareButton({ title, url, className }: { title: string; url: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      aria-label="Share event"
      className={cn("flex size-10 items-center justify-center rounded-full bg-ink/55 backdrop-blur-md active:scale-90", className)}
      onClick={async () => {
        const shareUrl = `${url}${url.includes("?") ? "&" : "?"}utm_source=share&utm_medium=social`;
        if (navigator.share) {
          await navigator.share({ title, url: shareUrl }).catch(() => {});
        } else {
          await navigator.clipboard.writeText(shareUrl);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        }
        fetch("/api/analytics", { method: "POST", body: JSON.stringify({ kind: "share", path: url }), keepalive: true }).catch(() => {});
      }}
    >
      {copied ? <Check className="size-5 text-accent" /> : <Share className="size-5" />}
    </button>
  );
}
