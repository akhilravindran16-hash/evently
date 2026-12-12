"use client";
import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { toggleSaved } from "@/app/actions/saved";
import { cn } from "@/lib/cn";

export function SaveButton({ eventId, saved, className, size = "md" }: { eventId: string; saved: boolean; className?: string; size?: "sm" | "md" }) {
  const [optimistic, setOptimistic] = useOptimistic(saved);
  const [, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      aria-pressed={optimistic}
      aria-label={optimistic ? "Remove from saved" : "Save event"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        start(async () => {
          setOptimistic(!optimistic);
          const r = await toggleSaved(eventId);
          if ("needsLogin" in r) router.push(`/login?next=${encodeURIComponent(location.pathname)}&reason=save`);
        });
      }}
      className={cn("flex items-center justify-center rounded-full bg-ink/55 text-fg backdrop-blur-md transition active:scale-90", size === "sm" ? "size-8" : "size-10", className)}
    >
      <Heart className={cn(size === "sm" ? "size-5" : "size-5", optimistic && "fill-accent text-accent")} />
    </button>
  );
}
