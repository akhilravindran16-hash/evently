import { EventCardSkeleton, Skeleton } from "@/components/ui/states";

export default function Loading() {
  return (
    <div className="flex flex-col gap-10">
      <Skeleton className="mx-4 h-[340px] rounded-card md:mx-0 md:h-[480px] md:rounded-none" />
      <div className="page flex flex-col gap-10">
        <Skeleton className="h-7 w-56" />
        <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">{[0, 1, 2, 3].map((j) => <EventCardSkeleton key={j} />)}</div>
      </div>
    </div>
  );
}
