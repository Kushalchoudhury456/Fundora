import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  ApplicationStatus,
  DecisionOutcome,
  ReviewStatus,
  UserRole,
} from "@/generated/prisma/enums";
import { createDashboardAnalyticsWindow } from "./service";

const DEVELOPMENT_BRANCH_HOST =
  "ep-blue-flower-biu7tawa.c-5.ap-southeast-1.aws.neon.tech";
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 90_000 };
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

class RollbackProbe extends Error {}

type ApplicationFixture = {
  key: string;
  ownerId: string;
  fundingRoundId: string;
  status: ApplicationStatus;
  submissionDate: Date;
  amountRequested: string;
  archivedAt?: Date;
  decidedAt?: Date;
};

function assertDevelopmentBranch(): void {
  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    let hostname = "";
    try {
      hostname = new URL(process.env[name] ?? "").hostname;
    } catch {
      // An unset or malformed value fails the development-host check below.
    }

    if (hostname !== DEVELOPMENT_BRANCH_HOST) {
      throw new Error(
        `${name} must target the development Neon branch; refusing to run.`,
      );
    }
  }
}

test(
  "Neon R8 analytics aggregates enforce metric boundaries and owner isolation (rolled back)",
  {
    skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1",
    timeout: 120_000,
  },
  async () => {
    await import("dotenv/config");
    assertDevelopmentBranch();

    const [
      { prisma },
      { createDashboardAnalyticsRepository },
      { createDashboardAnalyticsService },
    ] = await Promise.all([
      import("@/lib/prisma"),
      import("./prisma-repository"),
      import("./service"),
    ]);

    const token = `r8-analytics-${randomUUID()}`;
    const ownerId = randomUUID();
    const otherOwnerId = randomUUID();
    const reviewerIds = Array.from({ length: 15 }, () => randomUUID());
    const [roundAlphaId, roundBetaId, otherOwnerRoundId] = Array.from(
      { length: 3 },
      () => randomUUID(),
    );
    const now = new Date();
    const window = createDashboardAnalyticsWindow(now);
    const monthStart = window.monthStart;
    const nextMonthStart = window.nextMonthStart;
    const previousMonthDate = new Date(
      monthStart.getTime() - MILLISECONDS_PER_DAY,
    );
    const middleMonthDate = new Date(
      monthStart.getTime() + 14 * MILLISECONDS_PER_DAY,
    );
    const lastMonthDate = new Date(
      nextMonthStart.getTime() - MILLISECONDS_PER_DAY,
    );
    const overdueDueDate = previousMonthDate;
    const currentWeekStart = new Date(
      window.nextWeekStart.getTime() - 7 * MILLISECONDS_PER_DAY,
    );

    const applicationFixtures: ApplicationFixture[] = [
      {
        key: "submitted-current-month",
        ownerId,
        fundingRoundId: roundAlphaId,
        status: ApplicationStatus.SUBMITTED,
        submissionDate: monthStart,
        amountRequested: "0.10",
      },
      {
        key: "multiple-active-overdue-episodes",
        ownerId,
        fundingRoundId: roundAlphaId,
        status: ApplicationStatus.ASSIGNED,
        submissionDate: monthStart,
        amountRequested: "0.01",
      },
      {
        key: "due-today",
        ownerId,
        fundingRoundId: roundAlphaId,
        status: ApplicationStatus.UNDER_REVIEW,
        submissionDate: monthStart,
        amountRequested: "0.01",
      },
      {
        key: "removed-overdue-episode",
        ownerId,
        fundingRoundId: roundAlphaId,
        status: ApplicationStatus.SUBMITTED,
        submissionDate: monthStart,
        amountRequested: "0.01",
      },
      {
        key: "completed-overdue-episode",
        ownerId,
        fundingRoundId: roundAlphaId,
        status: ApplicationStatus.ASSIGNED,
        submissionDate: monthStart,
        amountRequested: "0.01",
      },
      {
        key: "three-completed-reviews",
        ownerId,
        fundingRoundId: roundBetaId,
        status: ApplicationStatus.UNDER_REVIEW,
        submissionDate: monthStart,
        amountRequested: "0.01",
      },
      {
        key: "two-completed-one-draft",
        ownerId,
        fundingRoundId: roundBetaId,
        status: ApplicationStatus.UNDER_REVIEW,
        submissionDate: monthStart,
        amountRequested: "0.01",
      },
      {
        key: "draft-reviews-only",
        ownerId,
        fundingRoundId: roundBetaId,
        status: ApplicationStatus.UNDER_REVIEW,
        submissionDate: monthStart,
        amountRequested: "0.01",
      },
      {
        key: "archived-three-completed-reviews",
        ownerId,
        fundingRoundId: roundBetaId,
        status: ApplicationStatus.UNDER_REVIEW,
        submissionDate: middleMonthDate,
        amountRequested: "0.20",
        archivedAt: now,
      },
      {
        key: "archived-decided-overdue",
        ownerId,
        fundingRoundId: roundBetaId,
        status: ApplicationStatus.DECIDED,
        submissionDate: lastMonthDate,
        amountRequested: "0.30",
        archivedAt: now,
        decidedAt: now,
      },
      {
        key: "decision-at-first-week-start",
        ownerId,
        fundingRoundId: roundAlphaId,
        status: ApplicationStatus.DECIDED,
        submissionDate: monthStart,
        amountRequested: "0.40",
        decidedAt: window.firstWeekStart,
      },
      {
        key: "decision-in-current-partial-week",
        ownerId,
        fundingRoundId: roundAlphaId,
        status: ApplicationStatus.DECIDED,
        submissionDate: monthStart,
        amountRequested: "0.01",
        decidedAt: now,
      },
      {
        key: "decision-before-eight-week-window",
        ownerId,
        fundingRoundId: roundAlphaId,
        status: ApplicationStatus.DECIDED,
        submissionDate: monthStart,
        amountRequested: "0.01",
        decidedAt: new Date(window.firstWeekStart.getTime() - 1),
      },
      {
        key: "decision-at-exclusive-window-end",
        ownerId,
        fundingRoundId: roundAlphaId,
        status: ApplicationStatus.DECIDED,
        submissionDate: monthStart,
        amountRequested: "0.01",
        decidedAt: window.nextWeekStart,
      },
      {
        key: "submission-before-month",
        ownerId,
        fundingRoundId: roundAlphaId,
        status: ApplicationStatus.SUBMITTED,
        submissionDate: previousMonthDate,
        amountRequested: "12.00",
      },
      {
        key: "submission-at-next-month-start",
        ownerId,
        fundingRoundId: roundAlphaId,
        status: ApplicationStatus.DECIDED,
        submissionDate: nextMonthStart,
        amountRequested: "18.00",
        decidedAt: window.nextWeekStart,
      },
      {
        key: "other-owner-open-and-overdue",
        ownerId: otherOwnerId,
        fundingRoundId: otherOwnerRoundId,
        status: ApplicationStatus.SUBMITTED,
        submissionDate: monthStart,
        amountRequested: "99.99",
      },
      {
        key: "other-owner-decision-ready",
        ownerId: otherOwnerId,
        fundingRoundId: otherOwnerRoundId,
        status: ApplicationStatus.UNDER_REVIEW,
        submissionDate: monthStart,
        amountRequested: "0.01",
      },
      {
        key: "other-owner-weekly-decision",
        ownerId: otherOwnerId,
        fundingRoundId: otherOwnerRoundId,
        status: ApplicationStatus.DECIDED,
        submissionDate: monthStart,
        amountRequested: "0.01",
        decidedAt: now,
      },
    ];
    const applicationIds = new Map(
      applicationFixtures.map(({ key }) => [key, randomUUID()]),
    );
    const applicationId = (key: string): string => {
      const id = applicationIds.get(key);
      if (!id) {
        throw new Error(`Missing R8 integration fixture: ${key}.`);
      }
      return id;
    };

    await assert.rejects(
      prisma.$transaction(
        async (transaction) => {
          await transaction.user.createMany({
            data: [
              {
                id: ownerId,
                email: `${token}-owner@fundora.test`,
                passwordHash: "not-a-real-password-hash",
                displayName: "R8 analytics fixture owner",
                role: UserRole.PROGRAM_OFFICER,
              },
              {
                id: otherOwnerId,
                email: `${token}-other-owner@fundora.test`,
                passwordHash: "not-a-real-password-hash",
                displayName: "R8 analytics fixture other owner",
                role: UserRole.PROGRAM_OFFICER,
              },
              ...reviewerIds.map((id, index) => ({
                id,
                email: `${token}-reviewer-${index}@fundora.test`,
                passwordHash: "not-a-real-password-hash",
                displayName: `R8 analytics fixture reviewer ${index}`,
                role: UserRole.REVIEWER,
              })),
            ],
          });

          await transaction.fundingRound.createMany({
            data: [
              { id: roundAlphaId, name: `${token} Round Alpha` },
              { id: roundBetaId, name: `${token} Round Beta` },
              { id: otherOwnerRoundId, name: `${token} Other Owner Round` },
            ],
          });

          await transaction.grantApplication.createMany({
            data: applicationFixtures.map((fixture) => ({
              id: applicationId(fixture.key),
              organizationName: `${token} ${fixture.key}`,
              contactEmail: `${token}-${fixture.key}@fundora.test`,
              amountRequested: fixture.amountRequested,
              submissionDate: fixture.submissionDate,
              fundingRoundId: fixture.fundingRoundId,
              ownerId: fixture.ownerId,
              status: fixture.status,
              archivedAt: fixture.archivedAt ?? null,
              ...(fixture.status === ApplicationStatus.DECIDED
                ? {
                    decisionOutcome: DecisionOutcome.REJECTED,
                    decidedAt: fixture.decidedAt,
                    decidedById: fixture.ownerId,
                    decisionRationale: `${token} rollback-only decision fixture`,
                  }
                : {}),
            })),
          });

          const reviewFixtures = [
            { key: "three-completed-reviews", completed: 3, drafts: 0 },
            { key: "two-completed-one-draft", completed: 2, drafts: 1 },
            { key: "draft-reviews-only", completed: 0, drafts: 3 },
            {
              key: "archived-three-completed-reviews",
              completed: 3,
              drafts: 0,
            },
            {
              key: "decision-at-first-week-start",
              completed: 3,
              drafts: 0,
            },
            { key: "other-owner-decision-ready", completed: 3, drafts: 0 },
          ];
          const reviewRows = reviewFixtures.flatMap(
            ({ key, completed, drafts }) => [
              ...Array.from({ length: completed }, (_, index) => ({
                applicationId: applicationId(key),
                reviewerId: reviewerIds[index],
                impactScore: 4,
                feasibilityScore: 4,
                budgetJustificationScore: 4,
                comments: `${token} completed fixture review`,
                status: ReviewStatus.COMPLETED,
                completedAt: now,
              })),
              ...Array.from({ length: drafts }, (_, index) => ({
                applicationId: applicationId(key),
                reviewerId: reviewerIds[completed + index],
                status: ReviewStatus.DRAFT,
              })),
            ],
          );
          await transaction.review.createMany({ data: reviewRows });

          await transaction.reviewerAssignmentEpisode.createMany({
            data: [
              ...[reviewerIds[0], reviewerIds[1]].map((reviewerId) => ({
                applicationId: applicationId("multiple-active-overdue-episodes"),
                reviewerId,
                assignedById: ownerId,
                dueDate: overdueDueDate,
              })),
              {
                applicationId: applicationId("due-today"),
                reviewerId: reviewerIds[2],
                assignedById: ownerId,
                dueDate: window.todayStart,
              },
              {
                applicationId: applicationId("removed-overdue-episode"),
                reviewerId: reviewerIds[3],
                assignedById: ownerId,
                dueDate: overdueDueDate,
                removedAt: now,
              },
              {
                applicationId: applicationId("completed-overdue-episode"),
                reviewerId: reviewerIds[4],
                assignedById: ownerId,
                dueDate: overdueDueDate,
                completedAt: now,
              },
              {
                applicationId: applicationId("archived-decided-overdue"),
                reviewerId: reviewerIds[5],
                assignedById: ownerId,
                dueDate: overdueDueDate,
              },
              {
                applicationId: applicationId("other-owner-open-and-overdue"),
                reviewerId: reviewerIds[6],
                assignedById: otherOwnerId,
                dueDate: overdueDueDate,
              },
            ],
          });

          const repository = createDashboardAnalyticsRepository({
            grantApplication: {
              count: (args) => transaction.grantApplication.count(args),
              aggregate: (args) => transaction.grantApplication.aggregate(args),
            },
            fundingRound: {
              findMany: (args) => transaction.fundingRound.findMany(args),
            },
            queryApplicationStatusGroups: (query) =>
              transaction.$queryRaw<Array<{ status: string; count: string }>>(
                query,
              ),
            queryDecisionAndWeeklyCounts: (query) =>
              transaction.$queryRaw<
                Array<{
                  decisionReadyCount: string;
                  weekStart: string;
                  decisionCount: string;
                }>
              >(query),
          });
          const analytics = await createDashboardAnalyticsService(
            repository,
          ).getForProgramOfficer(
            { id: ownerId, role: UserRole.PROGRAM_OFFICER },
            now,
          );

          assert.equal(analytics.openApplicationCount, 9);
          assert.equal(
            analytics.overdueApplicationCount,
            2,
            "multiple episodes count once; removed, completed, due-today, and other-owner episodes are excluded",
          );
          assert.equal(analytics.decisionReadyApplicationCount, 1);
          assert.equal(
            analytics.amountRequestedThisMonth,
            "1.10",
            "the month-start row, ten owner-scoped one-cent fixtures, and archived/decided rows sum exactly; previous- and next-month boundaries and other-owner rows are excluded",
          );
          assert.deepEqual(analytics.statusBreakdown, [
            { status: ApplicationStatus.SUBMITTED, count: 3 },
            { status: ApplicationStatus.ASSIGNED, count: 2 },
            { status: ApplicationStatus.UNDER_REVIEW, count: 4 },
            { status: ApplicationStatus.DECIDED, count: 5 },
          ]);
          assert.deepEqual(analytics.fundingRoundBreakdown, [
            {
              fundingRoundId: roundAlphaId,
              fundingRoundName: `${token} Round Alpha`,
              count: 11,
            },
            {
              fundingRoundId: roundBetaId,
              fundingRoundName: `${token} Round Beta`,
              count: 3,
            },
          ]);

          const expectedWeekStarts = Array.from({ length: 8 }, (_, index) =>
            new Date(
              window.firstWeekStart.getTime() +
                index * 7 * MILLISECONDS_PER_DAY,
            )
              .toISOString()
              .slice(0, 10),
          );
          const currentWeekStartDate = currentWeekStart
            .toISOString()
            .slice(0, 10);
          assert.equal(expectedWeekStarts[7], currentWeekStartDate);
          assert.deepEqual(
            analytics.weeklyDecisions,
            expectedWeekStarts.map((weekStart, index) => ({
              weekStart,
              count: index === 0 ? 1 : index === 7 ? 2 : 0,
            })),
          );

          throw new RollbackProbe(
            "Roll back all R8 analytics integration fixtures.",
          );
        },
        TRANSACTION_OPTIONS,
      ),
      (error: unknown) => error instanceof RollbackProbe,
    );

    assert.equal(
      await prisma.grantApplication.count({
        where: { organizationName: { startsWith: token } },
      }),
      0,
      "the rollback leaves no R8 fixture applications persisted",
    );
  },
);
