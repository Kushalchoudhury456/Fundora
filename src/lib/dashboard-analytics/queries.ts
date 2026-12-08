import { Prisma } from "@/generated/prisma/client";

export function buildActiveApplicationStatusQuery(ownerId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT
      application."status"::text AS "status",
      COUNT(*)::text AS "count"
    FROM "grant_applications" AS application
    WHERE application."ownerId" = ${ownerId}::uuid
      AND application."archivedAt" IS NULL
    GROUP BY application."status"
  `;
}

export function buildActiveFundingRoundBreakdownArgs(ownerId: string) {
  const applicationWhere = { ownerId, archivedAt: null };
  return {
    where: {
      applications: { some: applicationWhere },
    },
    select: {
      id: true,
      name: true,
      _count: {
        select: {
          applications: { where: applicationWhere },
        },
      },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  } satisfies Prisma.FundingRoundFindManyArgs;
}

export function buildOverdueApplicationsWhere(
  ownerId: string,
  before: Date,
) {
  return {
    ownerId,
    assignmentEpisodes: {
      some: {
        dueDate: { lt: before },
        removedAt: null,
        completedAt: null,
      },
    },
  };
}

export function buildMonthlyAmountAggregateArgs(
  ownerId: string,
  monthStart: Date,
  nextMonthStart: Date,
) {
  return {
    where: {
      ownerId,
      submissionDate: { gte: monthStart, lt: nextMonthStart },
    },
    _sum: { amountRequested: true },
  } satisfies Prisma.GrantApplicationAggregateArgs;
}

export function buildDecisionAndWeeklyCountsQuery(
  ownerId: string,
  firstWeekStart: Date,
  nextWeekStart: Date,
): Prisma.Sql {
  return Prisma.sql`
    WITH bounds AS (
      SELECT
        (${firstWeekStart}::timestamptz AT TIME ZONE 'UTC')::date AS first_week_start,
        (${nextWeekStart}::timestamptz AT TIME ZONE 'UTC')::date AS next_week_start
    ),
    weeks AS (
      SELECT generate_series(
        bounds.first_week_start,
        bounds.next_week_start - 7,
        INTERVAL '7 days'
      )::date AS week_start
      FROM bounds
    ),
    decisions AS (
      SELECT
        date_trunc('week', application."decidedAt" AT TIME ZONE 'UTC')::date AS week_start,
        COUNT(*) AS decision_count
      FROM "grant_applications" AS application
      CROSS JOIN bounds
      WHERE application."ownerId" = ${ownerId}::uuid
        AND application."status" = 'DECIDED'
        AND application."decidedAt" >= ${firstWeekStart}::timestamptz
        AND application."decidedAt" < ${nextWeekStart}::timestamptz
      GROUP BY 1
    ),
    decision_ready AS (
      SELECT COUNT(*) AS decision_ready_count
      FROM "grant_applications" AS application
      WHERE application."ownerId" = ${ownerId}::uuid
        AND application."archivedAt" IS NULL
        AND application."status" = 'UNDER_REVIEW'
        AND (
          SELECT COUNT(*)
          FROM "reviews" AS review
          WHERE review."applicationId" = application."id"
            AND review."status" = 'COMPLETED'
        ) >= 3
    )
    SELECT
      decision_ready.decision_ready_count::text AS "decisionReadyCount",
      to_char(weeks.week_start, 'YYYY-MM-DD') AS "weekStart",
      COALESCE(decisions.decision_count, 0)::text AS "decisionCount"
    FROM weeks
    CROSS JOIN decision_ready
    LEFT JOIN decisions USING (week_start)
    ORDER BY weeks.week_start ASC
  `;
}

export function formatRequestedAmount(
  amount: Prisma.Decimal | null,
): string {
  return amount?.toFixed(2) ?? "0.00";
}
