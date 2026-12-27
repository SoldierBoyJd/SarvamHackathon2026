import React from 'react';

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-[var(--radius-md)] bg-[var(--room-text)]/10 ${className}`}
  />
);

export const CardGridSkeleton: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading">
    {Array.from({ length: count }).map((_, i) => (
      <div
        key={i}
        className="rounded-[var(--radius-lg)] border border-white/15 bg-[var(--room-panel)]/70 p-4"
      >
        <SkeletonBlock className="h-32 w-full" />
        <SkeletonBlock className="mt-3 h-5 w-2/3" />
        <SkeletonBlock className="mt-2 h-4 w-1/2" />
      </div>
    ))}
  </div>
);

export const ListRowsSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="space-y-3" role="status" aria-label="Loading">
    {Array.from({ length: count }).map((_, i) => (
      <div
        key={i}
        className="flex items-center gap-3 rounded-[var(--radius-md)] border border-white/10 bg-[var(--room-panel)]/60 p-3"
      >
        <SkeletonBlock className="h-10 w-10 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2">
          <SkeletonBlock className="h-4 w-1/3" />
          <SkeletonBlock className="h-3 w-2/3" />
        </div>
      </div>
    ))}
  </div>
);
