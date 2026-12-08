"use client";

export default function AnalyticsError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-6">
      <section
        aria-labelledby="analytics-error-heading"
        className="surface-card w-full max-w-lg p-6 text-center sm:p-8"
        role="alert"
      >
        <h1
          className="text-xl font-semibold tracking-tight text-foreground"
          id="analytics-error-heading"
        >
          Analytics could not be loaded
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Your dashboard data is temporarily unavailable. Please try again.
        </p>
        <button
          className="button-primary mt-5 min-h-11 px-5"
          onClick={retry}
          type="button"
        >
          Try again
        </button>
      </section>
    </main>
  );
}
