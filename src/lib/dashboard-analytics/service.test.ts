import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApplicationStatus,
  UserRole,
} from "@/generated/prisma/enums";
import {
  createDashboardAnalyticsService,
  createDashboardAnalyticsWindow,
} from "./service";
import type {
  DashboardAnalyticsRepository,
  DashboardApplicationStatusGroup,
  DashboardFundingRoundGroup,
  WeeklyDecisionCount,
} from "./types";

const programOfficer = {
  id: "00000000-0000-4000-8000-000000000010",
  role: UserRole.PROGRAM_OFFICER,
};
const otherProgramOfficerId = "00000000-0000-4000-8000-000000000011";
const roundA = "00000000-0000-4000-8000-000000000020";
const roundB = "00000000-0000-4000-8000-000000000021";

function statusGroups(
  overrides: Partial<DashboardApplicationStatusGroup>[] = [],
): DashboardApplicationStatusGroup[] {
  return overrides.map((override) => ({
    status: ApplicationStatus.SUBMITTED,
    count: 1,
    ...override,
  }));
}

function createRepository(
  overrides: {
    statuses?: DashboardApplicationStatusGroup[];
    fundingRounds?: DashboardFundingRoundGroup[];
    overdueCount?: number;
    decisionReadyCount?: number;
    amount?: string;
    weeklyDecisions?: WeeklyDecisionCount[];
  } = {},
) {
  const calls: {
    breakdownOwner?: string;
    overdue?: { ownerId: string; before: Date };
    decisionWeeks?: {
      ownerId: string;
      firstWeekStart: Date;
      nextWeekStart: Date;
    };
    amount?: {
      ownerId: string;
      monthStart: Date;
      nextMonthStart: Date;
    };
  } = {};
  const repository: DashboardAnalyticsRepository = {
    async getActiveApplicationBreakdowns(ownerId) {
      calls.breakdownOwner = ownerId;
      return {
        statuses: overrides.statuses ?? [],
        fundingRounds: overrides.fundingRounds ?? [],
      };
    },
    async countOverdueApplications(ownerId, before) {
      calls.overdue = { ownerId, before };
      return overrides.overdueCount ?? 0;
    },
    async getDecisionAndWeeklyCounts(
      ownerId,
      firstWeekStart,
      nextWeekStart,
    ) {
      calls.decisionWeeks = { ownerId, firstWeekStart, nextWeekStart };
      return {
        decisionReadyCount: overrides.decisionReadyCount ?? 0,
        weeklyDecisions: overrides.weeklyDecisions ?? [],
      };
    },
    async sumRequestedAmount(ownerId, monthStart, nextMonthStart) {
      calls.amount = { ownerId, monthStart, nextMonthStart };
      return overrides.amount ?? "0.00";
    },
  };
  return { repository, calls };
}

function week(date: string, count: number): WeeklyDecisionCount {
  return { weekStart: date, count };
}

test("builds UTC month and eight Monday-start decision-week boundaries", () => {
  const now = new Date("2026-12-08T13:24:22.483Z");
  const window = createDashboardAnalyticsWindow(now);

  assert.equal(window.todayStart.toISOString(), "2026-12-08T00:00:00.000Z");
  assert.equal(window.monthStart.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(window.nextMonthStart.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(window.firstWeekStart.toISOString(), "2026-10-19T00:00:00.000Z");
  assert.equal(window.nextWeekStart.toISOString(), "2026-12-14T00:00:00.000Z");
});

test("builds UTC month boundaries across a year change", () => {
  const window = createDashboardAnalyticsWindow(
    new Date("2027-01-01T00:30:00.000+05:30"),
  );

  assert.equal(window.todayStart.toISOString(), "2026-12-31T00:00:00.000Z");
  assert.equal(window.monthStart.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(window.nextMonthStart.toISOString(), "2027-01-01T00:00:00.000Z");
});

test("aggregates open and breakdown counts while retaining all statuses and actual rounds", async () => {
  const { repository, calls } = createRepository({
    statuses: statusGroups([
      { status: ApplicationStatus.SUBMITTED, count: 2 },
      { status: ApplicationStatus.ASSIGNED, count: 3 },
      { status: ApplicationStatus.UNDER_REVIEW, count: 4 },
      { status: ApplicationStatus.DECIDED, count: 6 },
    ]),
    fundingRounds: [
      {
        fundingRoundId: roundB,
        fundingRoundName: "Round B",
        count: 10,
      },
      {
        fundingRoundId: roundA,
        fundingRoundName: "Round A",
        count: 5,
      },
    ],
    overdueCount: 7,
    decisionReadyCount: 2,
    amount: "9999999999.99",
    weeklyDecisions: [
      week("2026-10-19", 1),
      week("2026-12-07", 3),
    ],
  });
  const service = createDashboardAnalyticsService(repository);

  const result = await service.getForProgramOfficer(
    programOfficer,
    new Date("2026-12-08T13:24:22.483Z"),
  );

  assert.equal(result.openApplicationCount, 9);
  assert.equal(result.overdueApplicationCount, 7);
  assert.equal(result.decisionReadyApplicationCount, 2);
  assert.equal(result.amountRequestedThisMonth, "9999999999.99");
  assert.deepEqual(result.statusBreakdown, [
    { status: ApplicationStatus.SUBMITTED, count: 2 },
    { status: ApplicationStatus.ASSIGNED, count: 3 },
    { status: ApplicationStatus.UNDER_REVIEW, count: 4 },
    { status: ApplicationStatus.DECIDED, count: 6 },
  ]);
  assert.deepEqual(result.fundingRoundBreakdown, [
    { fundingRoundId: roundA, fundingRoundName: "Round A", count: 5 },
    { fundingRoundId: roundB, fundingRoundName: "Round B", count: 10 },
  ]);
  assert.deepEqual(result.weeklyDecisions, [
    week("2026-10-19", 1),
    week("2026-10-26", 0),
    week("2026-11-02", 0),
    week("2026-11-09", 0),
    week("2026-11-16", 0),
    week("2026-11-23", 0),
    week("2026-11-30", 0),
    week("2026-12-07", 3),
  ]);
  assert.equal(result.weeklyDecisions.length, 8);

  assert.equal(calls.breakdownOwner, programOfficer.id);
  assert.equal(calls.overdue?.ownerId, programOfficer.id);
  assert.equal(calls.decisionWeeks?.ownerId, programOfficer.id);
  assert.equal(calls.amount?.ownerId, programOfficer.id);
  assert.equal(calls.overdue?.before.toISOString(), "2026-12-08T00:00:00.000Z");
  assert.equal(
    calls.decisionWeeks?.firstWeekStart.toISOString(),
    "2026-10-19T00:00:00.000Z",
  );
  assert.equal(
    calls.decisionWeeks?.nextWeekStart.toISOString(),
    "2026-12-14T00:00:00.000Z",
  );
  assert.equal(calls.amount?.monthStart.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(
    calls.amount?.nextMonthStart.toISOString(),
    "2027-01-01T00:00:00.000Z",
  );
});

test("returns a stable empty dashboard shape and zero-filled weeks", async () => {
  const { repository } = createRepository();
  const service = createDashboardAnalyticsService(repository);

  const result = await service.getForProgramOfficer(
    programOfficer,
    new Date("2026-12-08T13:24:22.483Z"),
  );

  assert.equal(result.openApplicationCount, 0);
  assert.equal(result.overdueApplicationCount, 0);
  assert.equal(result.decisionReadyApplicationCount, 0);
  assert.equal(result.amountRequestedThisMonth, "0.00");
  assert.deepEqual(
    result.statusBreakdown.map(({ count }) => count),
    [0, 0, 0, 0],
  );
  assert.deepEqual(result.fundingRoundBreakdown, []);
  assert.deepEqual(
    result.weeklyDecisions.map(({ count }) => count),
    [0, 0, 0, 0, 0, 0, 0, 0],
  );
});

test("rejects a non-Program-Officer principal before querying", async () => {
  const { repository, calls } = createRepository();
  const service = createDashboardAnalyticsService(repository);

  await assert.rejects(
    service.getForProgramOfficer(
      { id: otherProgramOfficerId, role: UserRole.REVIEWER },
      new Date("2026-12-08T13:24:22.483Z"),
    ),
    { name: "ProgramOfficerDashboardAnalyticsForbiddenError" },
  );
  assert.deepEqual(calls, {});
});

test("rejects an invalid clock value rather than emitting malformed query dates", () => {
  assert.throws(
    () => createDashboardAnalyticsWindow(new Date(Number.NaN)),
    RangeError,
  );
});

test("keeps decision weeks inside the requested eight-bucket interval", async () => {
  const { repository } = createRepository({
    weeklyDecisions: [
      week("2026-10-12", 99),
      week("2026-10-19", 2),
      week("2026-12-14", 77),
    ],
  });
  const service = createDashboardAnalyticsService(repository);
  const result = await service.getForProgramOfficer(
    programOfficer,
    new Date("2026-12-08T13:24:22.483Z"),
  );

  assert.equal(result.weeklyDecisions.length, 8);
  assert.equal(result.weeklyDecisions[0].count, 2);
  assert.equal(result.weeklyDecisions.some(({ count }) => count === 99 || count === 77), false);
});
