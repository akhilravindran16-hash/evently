import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/cn";

export const BRAND = "TIVIO.ie";
export const TAGLINE = "Discover. Book. Experience.";

/** TIVIO.ie logo. `tagline` shows "Discover. Book. Experience." under the wordmark, as on the welcome and Discover screens. */
export function BrandMark({ tagline = false, size = "md", className }: { tagline?: boolean; size?: "sm" | "md" | "lg"; className?: string }) {
  const h = { sm: 22, md: 30, lg: 46 }[size];
  return (
    <span className={cn("inline-flex flex-col items-start leading-none", className)}>
      <Image src="/brand/tivio-wordmark.webp" alt={BRAND} width={Math.round((h * 560) / 119)} height={h} priority className="block h-auto" style={{ height: h, width: "auto" }} />
      {tagline ? <span className={cn("mt-1.5 font-semibold tracking-[-0.01em] text-fg/90", size === "lg" ? "text-lg" : size === "sm" ? "text-[11px]" : "text-[15px]")}>{TAGLINE}</span> : null}
    </span>
  );
}

export function Logo({ className, sub, tagline, size }: { className?: string; sub?: string; tagline?: boolean; size?: "sm" | "md" | "lg" }) {
  return (
    <Link href="/" className={cn("group inline-flex flex-col items-start self-start leading-none", className)} aria-label={`${BRAND} home`}>
      <BrandMark tagline={tagline} size={size} />
      {sub ? <span className="mt-1 text-xs font-medium text-faint">{sub}</span> : null}
    </Link>
  );
}
