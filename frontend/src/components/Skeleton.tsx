export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}
export function CardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="rounded-card border border-border bg-card p-4 shadow-card grid gap-2" role="status" aria-label="Cargando">
      <Skeleton className="h-4 w-2/3" />
      {Array.from({ length: rows - 1 }).map((_, i) => <Skeleton key={i} className="h-3 w-full" />)}
    </div>
  );
}
