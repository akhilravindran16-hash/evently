"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, LocateFixed, MapPin } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";

function rememberCity(c: string) {
  document.cookie = `ev_city=${encodeURIComponent(c)}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

export function CityPicker({ city, cities, className }: { city: string; cities: string[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const choose = (c: string) => {
    rememberCity(c);
    setOpen(false);
    router.refresh();
  };
  return (
    <>
      <button onClick={() => setOpen(true)} className={cn("inline-flex h-9 items-center gap-1.5 rounded-full bg-raised/80 px-3.5 text-sm font-medium backdrop-blur-md", className)}>
        <MapPin className="size-4" /> {city} <ChevronDown className="size-4 text-muted" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Choose a city">
        <div className="flex flex-col gap-1">
          <button
            onClick={() => navigator.geolocation?.getCurrentPosition((p) => router.push(`/search?near=${p.coords.latitude.toFixed(3)},${p.coords.longitude.toFixed(3)}&view=map`))}
            className="flex h-12 items-center gap-3 rounded-2xl px-3 text-left font-medium text-accent hover:bg-raised"
          >
            <LocateFixed className="size-5" /> Events near my location
          </button>
          {cities.map((c) => (
            <button key={c} onClick={() => choose(c)} className={cn("flex h-12 items-center justify-between rounded-2xl px-3 text-left hover:bg-raised", c === city && "bg-raised")}>
              {c}
              {c === city ? <span className="size-2 rounded-full bg-accent" /> : null}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}
