import { Skeleton } from "@/components/ui/states";

export default function Loading() {
  return (
    <div className="page flex flex-col gap-4 pt-[calc(var(--safe-top)+12px)] md:pt-10">
      <Skeleton className="h-7 w-48" />
      <div className="flex gap-2.5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9 w-24 rounded-full" />)}</div>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex gap-3.5 py-1"><Skeleton className="size-[80px] rounded-xl" /><div className="flex flex-1 flex-col gap-2 pt-1"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-1/2" /><Skeleton className="h-3 w-2/3" /></div></div>
      ))}
    </div>
  );
}
