import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "@/generated/prisma/client";
import {
  buildActiveApplicationStatusQuery,
  buildActiveFundingRoundBreakdownArgs,
  buildDecisionAndWeeklyCountsQuery,
  buildMonthlyAmountAggregateArgs,
  buildOverdueApplicationsWhere,
  formatRequestedAmount,
} from "./queries";
import {
  createDashboardAnalyticsRepository,
  type DashboardAnalyticsPrismaClient,
} from "./prisma-repository";

const ownerId = "00000000-0000-4000-8000-000000000010";
const otherOwnerId = "00000000-0000-4000-8000-000000000011";
const roundId = "00000000-0000-4000-8000-000000000020";
const todayStart = new Date("2026-12-08T00:00:00.000Z");
const monthStart = new Date("2026-12-01T00:00:00.000Z");
const nextMonthStart = new Date("2027-01-01T00:00:00.000Z");
const firstWeekStart = new Date("2026-10-19T00:00:00.000Z");
const nextWeekStart = new Date("2026-12-14T00:00:00.000Z");

test("active status aggregate is owner-scoped and excludes archived applications", () => {
  const query = buildActiveApplicationStatusQuery(ownerId);
  const sql = query.sql.replace(/\s+/g, " ");

  assert.match(sql, /application\."ownerId" = .*application\."archivedAt" IS NULL/);
  assert.match(sql, /GROUP BY application\."status"/);
  assert.equal(query.values.includes(ownerId), true);
  assert.equal(query.values.includes(otherOwnerId), false);
});

test("overdue app count uses one active overdue episode and includes archived/decided apps", () => {
  const where = buildOverdueApplicationsWhere(ownerId, todayStart);

  assert.deepEqual(where, {
    ownerId,
    assignmentEpisodes: {
      some: {
        dueDate: { lt: todayStart },
        removedAt: null,
        completedAt: null,
      },
    },
  });
  assert.equal("archivedAt" in where, false);
  assert.equal("status" in where, false);
  assert.equal("some" in where.assignmentEpisodes, true);
});

test("monthly amount aggregate uses UTC submission-date half-open boundaries without status/archive filtering", () => {
  const args = buildMonthlyAmountAggregateArgs(
    ownerId,
    monthStart,
    nextMonthStart,
  );

  assert.deepEqual(args.where, {
    ownerId,
    submissionDate: { gte: monthStart, lt: nextMonthStart },
  });
  assert.deepEqual(args._sum, { amountRequested: true });
  assert.equal("archivedAt" in args.where, false);
  assert.equal("status" in args.where, false);
});

test("funding-round relation count batches owner-scoped names and counts", () => {
  const args = buildActiveFundingRoundBreakdownArgs(ownerId);

  assert.deepEqual(args, {
    where: { applications: { some: { ownerId, archivedAt: null } } },
    select: {
      id: true,
      name: true,
      _count: {
        select: {
          applications: { where: { ownerId, archivedAt: null } },
        },
      },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
});

test("combined readiness and weekly SQL scopes both metrics to the owner", () => {
  const query = buildDecisionAndWeeklyCountsQuery(
    ownerId,
    firstWeekStart,
    nextWeekStart,
  );
  const sql = query.sql.replace(/\s+/g, " ");

  assert.match(sql, /generate_series/);
  assert.match(sql, /AT TIME ZONE 'UTC'/);
  assert.match(sql, /date_trunc\('week'/);
  assert.match(sql, /application\."decidedAt" >= .*application\."decidedAt" < /);
  assert.match(sql, /application\."status" = 'DECIDED'/);
  assert.match(sql, /application\."archivedAt" IS NULL/);
  assert.match(sql, /application\."status" = 'UNDER_REVIEW'/);
  assert.match(sql, /review\."status" = 'COMPLETED'/);
  assert.doesNotMatch(sql, /review\."status" = 'DRAFT'/);
  assert.match(sql, /\) >= 3/);
  assert.equal(query.values.filter((value) => value === ownerId).length, 2);
  assert.equal(query.values.includes(otherOwnerId), false);
  assert.equal(query.values.includes(firstWeekStart), true);
  assert.equal(query.values.includes(nextWeekStart), true);
});

test("Decimal aggregate formatting preserves precision and uses a numeric string without currency", () => {
  assert.equal(
    formatRequestedAmount(new Prisma.Decimal("9007199254740993.21")),
    "9007199254740993.21",
  );
  assert.equal(formatRequestedAmount(new Prisma.Decimal("0")), "0.00");
  assert.equal(formatRequestedAmount(null), "0.00");
});

test("mocked Prisma repository applies the scoped queries and maps only aggregate data", async () => {
  const calls: {
    operations: string[];
    statusQuery?: Prisma.Sql;
    roundArgs?: ReturnType<typeof buildActiveFundingRoundBreakdownArgs>;
    overdueWhere?: ReturnType<typeof buildOverdueApplicationsWhere>;
    amountArgs?: ReturnType<typeof buildMonthlyAmountAggregateArgs>;
    decisionsQuery?: Prisma.Sql;
  } = { operations: [] };
  const weeklyRows = Array.from({ length: 8 }, (_, index) => ({
    decisionReadyCount: "3",
    weekStart: [
      "2026-10-19",
      "2026-10-26",
      "2026-11-02",
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
      "2026-11-30",
      "2026-12-07",
    ][index],
    decisionCount: index === 7 ? "2" : "0",
  }));
  const client: DashboardAnalyticsPrismaClient = {
    grantApplication: {
      async count({ where }) {
        calls.operations.push("overdue-count");
        calls.overdueWhere = where;
        return 4;
      },
      async aggregate(args) {
        calls.operations.push("monthly-amount");
        calls.amountArgs = args;
        return {
          _sum: {
            amountRequested: new Prisma.Decimal("123456789012345.67"),
          },
        };
      },
    },
    fundingRound: {
      async findMany(args) {
        calls.operations.push("round-breakdown");
        calls.roundArgs = args;
        return [
          {
            id: roundId,
            name: "2026 Community Grants",
            _count: { applications: 2 },
          },
        ];
      },
    },
    async queryApplicationStatusGroups(query) {
      calls.operations.push("status-breakdown");
      calls.statusQuery = query;
      return [
        { status: "SUBMITTED", count: "2" },
        { status: "DECIDED", count: "3" },
      ];
    },
    async queryDecisionAndWeeklyCounts(query) {
      calls.operations.push("readiness-and-weekly-decisions");
      calls.decisionsQuery = query;
      return weeklyRows;
    },
  };
  const repository = createDashboardAnalyticsRepository(client);

  const [breakdowns, overdueCount, decisionData, amount] = await Promise.all([
    repository.getActiveApplicationBreakdowns(ownerId),
    repository.countOverdueApplications(ownerId, todayStart),
    repository.getDecisionAndWeeklyCounts(
      ownerId,
      firstWeekStart,
      nextWeekStart,
    ),
    repository.sumRequestedAmount(ownerId, monthStart, nextMonthStart),
  ]);

  assert.deepEqual(breakdowns, {
    statuses: [
      { status: "SUBMITTED", count: 2 },
      { status: "DECIDED", count: 3 },
    ],
    fundingRounds: [
      {
        fundingRoundId: roundId,
        fundingRoundName: "2026 Community Grants",
        count: 2,
      },
    ],
  });
  assert.equal(overdueCount, 4);
  assert.equal(decisionData.decisionReadyCount, 3);
  assert.equal(decisionData.weeklyDecisions.length, 8);
  assert.equal(decisionData.weeklyDecisions[7].count, 2);
  assert.equal(amount, "123456789012345.67");
  assert.equal(calls.operations.length, 5);
  assert.deepEqual(calls.operations.sort(), [
    "monthly-amount",
    "overdue-count",
    "readiness-and-weekly-decisions",
    "round-breakdown",
    "status-breakdown",
  ]);
  assert.equal(calls.statusQuery?.values.includes(ownerId), true);
  assert.deepEqual(calls.roundArgs?.where, {
    applications: { some: { ownerId, archivedAt: null } },
  });
  assert.deepEqual(calls.overdueWhere?.assignmentEpisodes, {
    some: {
      dueDate: { lt: todayStart },
      removedAt: null,
      completedAt: null,
    },
  });
  assert.deepEqual(calls.amountArgs?.where, {
    ownerId,
    submissionDate: { gte: monthStart, lt: nextMonthStart },
  });
  assert.equal(calls.decisionsQuery?.values.filter((value) => value === ownerId).length, 2);
});

test("mocked repository rejects unexpected status values from the aggregate query", async () => {
  const client: DashboardAnalyticsPrismaClient = {
    grantApplication: {
      async count() {
        return 0;
      },
      async aggregate() {
        return { _sum: { amountRequested: null } };
      },
    },
    fundingRound: {
      async findMany() {
        return [];
      },
    },
    async queryApplicationStatusGroups() {
      return [{ status: "UNKNOWN", count: "1" }];
    },
    async queryDecisionAndWeeklyCounts() {
      return [];
    },
  };
  const repository = createDashboardAnalyticsRepository(client);

  await assert.rejects(
    repository.getActiveApplicationBreakdowns(ownerId),
    /unknown application status/,
  );
});
