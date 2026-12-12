"use client";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/cn";

export function BackButton({ fallback = "/", className }: { fallback?: string; className?: string }) {
  const router = useRouter();
  return (
    <button aria-label="Back" onClick={() => (history.length > 1 ? router.back() : router.push(fallback))} className={cn("flex size-10 items-center justify-center rounded-full bg-ink/55 backdrop-blur-md active:scale-90", className)}>
      <ChevronLeft className="size-5" />
    </button>
  );
}
