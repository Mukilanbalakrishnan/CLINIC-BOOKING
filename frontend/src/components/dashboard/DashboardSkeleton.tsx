export function DashboardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse" aria-label="Loading dashboard content">
      <div className="h-40 rounded-3xl bg-[#EDE4F7]/75 border border-[#E5DDED]" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 rounded-2xl bg-white/80 border border-[#E5DDED]" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-56 rounded-2xl bg-white/80 border border-[#E5DDED]" />
        ))}
      </div>
    </div>
  );
}
