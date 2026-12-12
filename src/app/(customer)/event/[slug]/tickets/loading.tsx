import { Skeleton } from "@/components/ui/states";

/** Shown instantly after "Select tickets", shaped like the ticket picker. */
export default function Loading() {
  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-xl flex-col gap-3 px-5 pt-[calc(var(--safe-top)+12px)] md:min-h-0 md:pt-10">
      <div className="mb-3 flex h-11 items-center justify-center"><Skeleton className="h-6 w-36" /></div>
      {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[92px] w-full rounded-card" />)}
    </div>
  );
}
