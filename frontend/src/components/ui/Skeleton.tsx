interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = "" }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={`block skeleton-shimmer rounded-[2px] ${className}`.trim()}
    />
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading dashboard">
      {/* ResourcePanel skeleton */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] px-4 sm:px-5 py-4 space-y-4">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-8 w-8 rounded-[2px]" />
          </div>
          <div className="flex flex-wrap gap-3">
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-3.5 w-44" />
          </div>
        </div>
        <div className="pt-3.5 border-t border-[var(--border-subtle)] grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-x-5 gap-y-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-3 w-14" />
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-1 w-full rounded-full" />
            </div>
          ))}
        </div>
      </div>

      {/* QuickAppsPanel skeleton */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4 space-y-3">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-64" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="p-3.5 border border-[var(--border-subtle)] rounded-[4px] space-y-3"
            >
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3 w-44" />
              </div>
              <div className="pt-2.5 border-t border-[var(--border-subtle)] grid grid-cols-4 gap-2">
                <Skeleton className="h-7 w-full" />
                <Skeleton className="h-7 w-full" />
                <Skeleton className="h-7 w-full" />
                <Skeleton className="h-7 w-full" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* AllContainers skeleton */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4 space-y-3">
        <Skeleton className="h-4 w-32" />
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full rounded-[2px]" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function DockerSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading Docker containers">
      <div className="px-3.5 py-2.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] flex items-center justify-between gap-2">
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-5 w-28" />
      </div>
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2 flex-1">
              <div className="flex items-center gap-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-4 w-16" />
              </div>
              <Skeleton className="h-3 w-56" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="h-3.5 w-28" />
            </div>
          </div>
          <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center gap-2">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-24" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function FilesTableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[var(--border-subtle)]" role="status" aria-label="Loading files">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <Skeleton className="h-4 w-4 shrink-0" />
            <Skeleton className="h-3.5 w-44 max-w-full" />
          </div>
          <Skeleton className="h-3.5 w-16 shrink-0" />
          <Skeleton className="h-3.5 w-28 shrink-0 hidden sm:block" />
          <div className="flex items-center gap-1.5 shrink-0">
            <Skeleton className="h-7 w-7" />
            <Skeleton className="h-7 w-7" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CardsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading content">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="p-4 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] space-y-3"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-72 max-w-full" />
            </div>
            <Skeleton className="h-8 w-24 shrink-0" />
          </div>
        </div>
      ))}
    </div>
  );
}
