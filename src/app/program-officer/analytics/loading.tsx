export default function AnalyticsLoading() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-6">
      <div
        aria-label="Loading dashboard analytics"
        aria-live="polite"
        className="w-full max-w-5xl space-y-6"
        role="status"
      >
        <span className="sr-only">Loading dashboard analytics…</span>
        <div
          aria-hidden="true"
          className="h-8 w-64 animate-pulse rounded-lg bg-border"
        />
        <div
          aria-hidden="true"
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {Array.from({ length: 4 }, (_, index) => (
            <div
              className="h-32 animate-pulse rounded-card bg-surface shadow-card"
              key={index}
            />
          ))}
        </div>
        <div
          aria-hidden="true"
          className="grid gap-6 lg:grid-cols-2"
        >
          <div className="h-64 animate-pulse rounded-card bg-surface shadow-card" />
          <div className="h-64 animate-pulse rounded-card bg-surface shadow-card" />
          <div className="h-72 animate-pulse rounded-card bg-surface shadow-card lg:col-span-2" />
        </div>
      </div>
    </main>
  );
}
