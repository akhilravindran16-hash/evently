import { EventCardSkeleton, Skeleton } from "@/components/ui/states";

export default function Loading() {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-8 px-5 pt-6 md:px-10">
      <Skeleton className="h-[52svh] w-full rounded-[2rem] md:h-[420px]" />
      {[0, 1].map((i) => (
        <div key={i} className="flex flex-col gap-4">
          <Skeleton className="h-6 w-40" />
          <div className="flex gap-4 overflow-hidden">{[0, 1, 2, 3, 4].map((j) => <EventCardSkeleton key={j} />)}</div>
        </div>
      ))}
    </div>
  );
}
