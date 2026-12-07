export default function ApplicationsLoading() {
  return (
    <div
      aria-label="Loading applications"
      aria-live="polite"
      className="space-y-5"
      role="status"
    >
      <span className="sr-only">Loading applications…</span>
      <div className="h-8 w-56 animate-pulse rounded-lg bg-border" />
      <div className="h-28 animate-pulse rounded-card bg-surface shadow-card" />
      <div className="h-72 animate-pulse rounded-card bg-surface shadow-card" />
    </div>
  );
}
