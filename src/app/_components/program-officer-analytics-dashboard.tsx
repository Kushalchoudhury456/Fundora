import { ApplicationStatus } from "@/generated/prisma/enums";
import type { DashboardAnalytics } from "@/lib/dashboard-analytics/service";
import { CurrencyAmount } from "./currency-amount";

type ProgramOfficerAnalyticsDashboardProps = {
  analytics: DashboardAnalytics;
};

const statusLabels: Record<ApplicationStatus, string> = {
  [ApplicationStatus.SUBMITTED]: "Submitted",
  [ApplicationStatus.ASSIGNED]: "Assigned",
  [ApplicationStatus.UNDER_REVIEW]: "Under review",
  [ApplicationStatus.DECIDED]: "Decided",
};

function formatWeekStart(weekStart: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) {
    throw new RangeError("The dashboard week must be an ISO calendar date.");
  }

  const date = new Date(`${weekStart}T00:00:00.000Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== weekStart
  ) {
    throw new RangeError("The dashboard week must be a valid calendar date.");
  }

  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    year: "numeric",
  }).format(date);
}

function formatApplicationCount(count: number): string {
  return `${count} ${count === 1 ? "application" : "applications"}`;
}

function BreakdownBar({
  count,
  total,
}: {
  count: number;
  total: number;
}) {
  const width = total > 0 ? Math.min(100, (count / total) * 100) : 0;

  return (
    <div
      aria-hidden="true"
      className="h-2 overflow-hidden rounded-full bg-accent-soft"
    >
      <div
        className="h-full rounded-full bg-brand-primary"
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

function KpiCard({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <article className="surface-card min-w-0 p-5">
      <dl>
        <dt className="text-sm font-medium text-muted">{label}</dt>
        <dd className="mt-3 break-words text-3xl font-semibold tracking-tight text-foreground">
          {value}
        </dd>
      </dl>
    </article>
  );
}

export function ProgramOfficerAnalyticsDashboard({
  analytics,
}: ProgramOfficerAnalyticsDashboardProps) {
  const activeApplicationTotal = analytics.statusBreakdown.reduce(
    (total, group) => total + group.count,
    0,
  );
  const maximumWeeklyDecisionCount = Math.max(
    0,
    ...analytics.weeklyDecisions.map((week) => week.count),
  );
  const weeklyDecisions = [...analytics.weeklyDecisions].sort((left, right) =>
    left.weekStart.localeCompare(right.weekStart),
  );

  return (
    <div className="space-y-6">
      <section aria-labelledby="analytics-page-heading">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-primary">
          Program Officer workspace
        </p>
        <h2
          className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
          id="analytics-page-heading"
        >
          Dashboard analytics
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          A summary of your applications, requested amounts, and recent decisions.
        </p>
      </section>

      <section aria-label="Application key metrics">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Open applications"
            value={analytics.openApplicationCount}
          />
          <KpiCard
            label="Overdue applications"
            value={analytics.overdueApplicationCount}
          />
          <KpiCard
            label="Decision-ready applications"
            value={analytics.decisionReadyApplicationCount}
          />
          <article className="surface-card min-w-0 p-5">
            <dl>
              <dt className="text-sm font-medium text-muted">
                Amount requested this month (USD)
              </dt>
              <dd className="mt-3 break-words text-3xl font-semibold tracking-tight text-foreground">
                <CurrencyAmount amount={analytics.amountRequestedThisMonth} />
              </dd>
            </dl>
          </article>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="status-breakdown-heading"
          className="surface-card min-w-0 p-5 sm:p-6"
        >
          <h2
            className="text-lg font-semibold tracking-tight text-foreground"
            id="status-breakdown-heading"
          >
            Application status
          </h2>
          {activeApplicationTotal === 0 ? (
            <p className="mt-4 text-sm leading-6 text-muted">
              No active applications to break down.
            </p>
          ) : (
            <ul className="mt-5 space-y-4">
              {analytics.statusBreakdown.map(({ status, count }) => (
                <li className="space-y-2" key={status}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-foreground">
                      {statusLabels[status]}
                    </span>
                    <span className="shrink-0 text-muted">
                      {formatApplicationCount(count)}
                    </span>
                  </div>
                  <BreakdownBar count={count} total={activeApplicationTotal} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="funding-round-breakdown-heading"
          className="surface-card min-w-0 p-5 sm:p-6"
        >
          <h2
            className="text-lg font-semibold tracking-tight text-foreground"
            id="funding-round-breakdown-heading"
          >
            Funding rounds
          </h2>
          {analytics.fundingRoundBreakdown.length === 0 ? (
            <p className="mt-4 text-sm leading-6 text-muted">
              No active applications are associated with a funding round.
            </p>
          ) : (
            <ul className="mt-5 space-y-4">
              {analytics.fundingRoundBreakdown.map((round) => (
                <li className="space-y-2" key={round.fundingRoundId}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 break-words font-medium text-foreground">
                      {round.fundingRoundName}
                    </span>
                    <span className="shrink-0 text-muted">
                      {formatApplicationCount(round.count)}
                    </span>
                  </div>
                  <BreakdownBar
                    count={round.count}
                    total={activeApplicationTotal}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="weekly-decisions-heading"
          className="surface-card min-w-0 p-5 sm:p-6 lg:col-span-2"
        >
          <h2
            className="text-lg font-semibold tracking-tight text-foreground"
            id="weekly-decisions-heading"
          >
            Weekly decisions
          </h2>
          <p className="mt-1 text-sm text-muted">
            Decisions recorded over the last eight Monday-start weeks.
          </p>
          {weeklyDecisions.length > 0 &&
          weeklyDecisions.every((week) => week.count === 0) ? (
            <p className="mt-4 text-sm leading-6 text-muted">
              No decisions were recorded in these eight weeks.
            </p>
          ) : null}
          {weeklyDecisions.length === 0 ? (
            <p className="mt-4 text-sm leading-6 text-muted">
              No decision history is available for this period.
            </p>
          ) : (
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[22rem] border-collapse text-left text-sm">
                <caption className="sr-only">
                  Weekly decisions over the last eight weeks
                </caption>
                <thead className="text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="pb-3 pr-4 font-semibold" scope="col">
                      Week
                    </th>
                    <th className="w-1/2 pb-3 pr-4 font-semibold" scope="col">
                      Activity
                    </th>
                    <th className="pb-3 text-right font-semibold" scope="col">
                      Decisions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {weeklyDecisions.map((week, index) => {
                    const isCurrentWeek = index === weeklyDecisions.length - 1;
                    const width =
                      maximumWeeklyDecisionCount > 0
                        ? Math.min(
                            100,
                            (week.count / maximumWeeklyDecisionCount) * 100,
                          )
                        : 0;

                    return (
                      <tr key={week.weekStart}>
                        <th
                          className="py-3 pr-4 text-left font-medium text-foreground"
                          scope="row"
                        >
                          <span>Week of {formatWeekStart(week.weekStart)}</span>
                          {isCurrentWeek ? (
                            <span className="mt-1 block text-xs font-semibold text-brand-primary">
                              Current week (in progress)
                            </span>
                          ) : null}
                        </th>
                        <td className="py-3 pr-4">
                          <div
                            aria-hidden="true"
                            className="h-2 overflow-hidden rounded-full bg-accent-soft"
                          >
                            <div
                              className="h-full rounded-full bg-brand-primary"
                              style={{ width: `${width}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3 text-right font-semibold text-foreground">
                          {week.count}{" "}
                          {week.count === 1 ? "decision" : "decisions"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
