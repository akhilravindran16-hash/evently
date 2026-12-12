import { Skeleton } from "@/components/ui/states";

/** Shown instantly when an event is tapped, shaped like the event page. */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <Skeleton className="aspect-[4/3] w-full rounded-none md:aspect-auto md:h-[min(78svh,720px)]" />
      <div className="page -mt-12 flex flex-col gap-3">
        <Skeleton className="h-7 w-24 rounded-full" />
        <Skeleton className="h-8 w-4/5" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="mt-3 h-16 w-full" />
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-edge bg-ink/90 px-4 pt-2.5 pb-[calc(var(--safe-bottom)+10px)] md:hidden">
        <div className="flex h-11 items-center justify-center rounded-full bg-accent/60 text-[15px] font-semibold text-accent-ink">Select tickets</div>
      </div>
    </div>
  );
}
