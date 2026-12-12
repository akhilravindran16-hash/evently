import Link from "next/link";
import { cn } from "@/lib/cn";

export function Logo({ className, sub }: { className?: string; sub?: string }) {
  return (
    <Link href="/" className={cn("group inline-flex flex-col leading-none", className)} aria-label="Evently home">
      <span className="text-[22px] font-bold tracking-[-0.04em]">
        Evently<span className="text-accent">.</span>
      </span>
      {sub ? <span className="mt-1 text-xs font-medium text-faint">{sub}</span> : null}
    </Link>
  );
}
