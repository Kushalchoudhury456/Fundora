import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApplicationStatus,
  ReviewStatus,
  UserRole,
} from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { createReviewService, type ReviewRepository } from "./service";

type IntegrationFixture = {
  applicationId: string;
  reviewerId: string;
};

async function findIncompleteAssignment(
  prisma: typeof import("@/lib/prisma").prisma,
): Promise<IntegrationFixture | null> {
  const candidates = await prisma.reviewerAssignmentEpisode.findMany({
    where: {
      removedAt: null,
      completedAt: null,
      application: {
        status: {
          in: [ApplicationStatus.ASSIGNED, ApplicationStatus.UNDER_REVIEW],
        },
      },
    },
    orderBy: [{ assignedAt: "asc" }, { id: "asc" }],
    take: 50,
    select: { applicationId: true, reviewerId: true },
  });

  for (const candidate of candidates) {
    const [conflict, review] = await Promise.all([
      prisma.conflictDeclaration.findUnique({
        where: {
          applicationId_reviewerId: {
            applicationId: candidate.applicationId,
            reviewerId: candidate.reviewerId,
          },
        },
        select: { id: true },
      }),
      prisma.review.findUnique({
        where: {
          applicationId_reviewerId: {
            applicationId: candidate.applicationId,
            reviewerId: candidate.reviewerId,
          },
        },
        select: { status: true },
      }),
    ]);
    if (!conflict && review?.status !== ReviewStatus.COMPLETED) {
      return candidate;
    }
  }
  return null;
}

test(
  "Neon transaction completes a review with its assignment and rolls back atomically",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    const [{ prisma }, { createReviewTransaction }] = await Promise.all([
      import("@/lib/prisma"),
      import("./prisma-repository"),
    ]);
    const fixture = await findIncompleteAssignment(prisma);
    assert.ok(fixture, "The database needs an incomplete seeded assignment.");
    const before = await prisma.review.findUnique({
      where: {
        applicationId_reviewerId: {
          applicationId: fixture.applicationId,
          reviewerId: fixture.reviewerId,
        },
      },
      select: { id: true, status: true, comments: true },
    });

    class RollbackProbe extends Error {}
    await assert.rejects(
      prisma.$transaction(async (databaseTransaction) => {
        const repository: ReviewRepository = {
          ...(await import("./prisma-repository")).reviewRepository,
          transaction: (work) =>
            work(createReviewTransaction(databaseTransaction)),
        };
        const service = createReviewService(repository);
        const completed = await service.completeReview(
          fixture.reviewerId,
          fixture.applicationId,
          {
            impactScore: 4,
            feasibilityScore: 3,
            budgetJustificationScore: 5,
            comments: "Rollback-safe integration assessment.",
          },
        );
        assert.equal(completed.status, ReviewStatus.COMPLETED);
        const assignment = await databaseTransaction.reviewerAssignmentEpisode.findFirst({
          where: {
            applicationId: fixture.applicationId,
            reviewerId: fixture.reviewerId,
            removedAt: null,
          },
          select: { completedAt: true },
        });
        assert.ok(assignment?.completedAt);
        throw new RollbackProbe();
      }, { maxWait: 10_000, timeout: 15_000 }),
      RollbackProbe,
    );

    const after = await prisma.review.findUnique({
      where: {
        applicationId_reviewerId: {
          applicationId: fixture.applicationId,
          reviewerId: fixture.reviewerId,
        },
      },
      select: { id: true, status: true, comments: true },
    });
    assert.deepEqual(after, before);
  },
);

test(
  "Neon COI transaction removes incomplete work, preserves its draft, and rolls back",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    const [{ prisma }, { reviewRepository, createReviewTransaction }] = await Promise.all([
      import("@/lib/prisma"),
      import("./prisma-repository"),
    ]);
    const fixture = await findIncompleteAssignment(prisma);
    assert.ok(fixture, "The database needs an incomplete seeded assignment.");
    const before = await prisma.review.findUnique({
      where: {
        applicationId_reviewerId: {
          applicationId: fixture.applicationId,
          reviewerId: fixture.reviewerId,
        },
      },
      select: { id: true, status: true, comments: true },
    });

    class RollbackProbe extends Error {}
    await assert.rejects(
      prisma.$transaction(async (databaseTransaction) => {
        const repository: ReviewRepository = {
          ...reviewRepository,
          transaction: (work) =>
            work(createReviewTransaction(databaseTransaction)),
        };
        const service = createReviewService(repository);
        const draft = await service.saveDraft(
          fixture.reviewerId,
          fixture.applicationId,
          {
            impactScore: 4,
            feasibilityScore: null,
            budgetJustificationScore: null,
            comments: "Preserved draft probe.",
          },
        );
        const result = await service.declareConflict(
          fixture.reviewerId,
          fixture.applicationId,
          "Rollback-safe COI integration test.",
        );
        assert.equal(result.assignmentRemoved, true);
        const [assignment, storedDraft, notification, eventCount] =
          await Promise.all([
            databaseTransaction.reviewerAssignmentEpisode.findFirst({
              where: {
                applicationId: fixture.applicationId,
                reviewerId: fixture.reviewerId,
                removedAt: { not: null },
                completedAt: null,
              },
              select: { removedAt: true, completedAt: true },
            }),
            databaseTransaction.review.findUnique({
              where: {
                applicationId_reviewerId: {
                  applicationId: fixture.applicationId,
                  reviewerId: fixture.reviewerId,
                },
              },
              select: { id: true, status: true, comments: true },
            }),
            databaseTransaction.inAppNotification.count({
              where: { applicationId: fixture.applicationId },
            }),
            databaseTransaction.timelineEvent.count({
              where: {
                applicationId: fixture.applicationId,
                eventType: {
                  in: ["CONFLICT_DECLARED", "REVIEWER_REMOVED"],
                },
              },
            }),
          ]);
        assert.ok(assignment?.removedAt);
        assert.equal(assignment?.completedAt, null);
        assert.equal(storedDraft?.id, draft.id);
        assert.equal(storedDraft?.comments, "Preserved draft probe.");
        assert.ok(notification >= 1);
        assert.ok(eventCount >= 2);
        throw new RollbackProbe();
      }, { maxWait: 10_000, timeout: 15_000 }),
      RollbackProbe,
    );

    const after = await prisma.review.findUnique({
      where: {
        applicationId_reviewerId: {
          applicationId: fixture.applicationId,
          reviewerId: fixture.reviewerId,
        },
      },
      select: { id: true, status: true, comments: true },
    });
    assert.deepEqual(after, before);
  },
);

test(
  "Neon trigger rejects updates to a completed review",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    const [{ prisma }] = await Promise.all([import("@/lib/prisma")]);
    const completed = await prisma.review.findFirst({
      where: { status: ReviewStatus.COMPLETED },
      select: { id: true, comments: true },
    });
    assert.ok(completed, "The database needs a completed seeded review.");

    await assert.rejects(
      prisma.review.update({
        where: { id: completed.id },
        data: { comments: completed.comments },
      }),
      /Completed reviews are immutable/,
    );
    assert.deepEqual(
      await prisma.review.findUnique({
        where: { id: completed.id },
        select: { comments: true },
      }),
      { comments: completed.comments },
    );
  },
);

const DEVELOPMENT_BRANCH_HOST =
  "ep-blue-flower-biu7tawa.c-5.ap-southeast-1.aws.neon.tech";

class ExportRollbackProbe extends Error {}

function assertDevelopmentBranch(): void {
  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    let hostname = "";
    try {
      hostname = new URL(process.env[name] ?? "").hostname;
    } catch {
      // An unset or malformed value fails the check below.
    }
    if (hostname !== DEVELOPMENT_BRANCH_HOST) {
      throw new Error(
        `${name} must target the development Neon branch; refusing to run.`,
      );
    }
  }
}

async function createExportUser(
  transaction: Prisma.TransactionClient,
  token: string,
  label: string,
  role: UserRole,
  displayName: string,
  disabledAt: Date | null = null,
) {
  return transaction.user.create({
    data: {
      email: `${token}-${label}@fundora.test`,
      passwordHash: "not-a-real-password-hash",
      displayName,
      role,
      disabledAt,
    },
    select: { id: true },
  });
}

test(
  "Neon completed-review export is owner-scoped, completed-only, ordered, round-filterable and includes archived (rolled back)",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    assertDevelopmentBranch();
    const [{ prisma }, { findCompletedReviewsForExport, isActiveProgramOfficerAccount }] =
      await Promise.all([
        import("@/lib/prisma"),
        import("./prisma-repository"),
      ]);
    const token = `r7-export-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    await assert.rejects(
      prisma.$transaction(
        async (transaction) => {
          const owner = await createExportUser(transaction, token, "owner", UserRole.PROGRAM_OFFICER, "Export owner");
          const other = await createExportUser(transaction, token, "other", UserRole.PROGRAM_OFFICER, "Export other");
          const disabled = await createExportUser(transaction, token, "off", UserRole.PROGRAM_OFFICER, "Export disabled", new Date());
          const reviewerA = await createExportUser(transaction, token, "ra", UserRole.REVIEWER, "Alpha Reviewer");
          const reviewerB = await createExportUser(transaction, token, "rb", UserRole.REVIEWER, "Beta Reviewer");
          const roundOne = await transaction.fundingRound.create({ data: { name: `${token}-one` }, select: { id: true } });
          const roundTwo = await transaction.fundingRound.create({ data: { name: `${token}-two` }, select: { id: true } });

          const makeApplication = (index: number, ownerId: string, fundingRoundId: string, archived = false) =>
            transaction.grantApplication.create({
              data: {
                organizationName: `${token} Org ${index}`,
                contactEmail: `${token}-${index}@fundora.test`,
                amountRequested: "1000.00",
                submissionDate: new Date("2026-03-01T00:00:00.000Z"),
                status: ApplicationStatus.UNDER_REVIEW,
                archivedAt: archived ? new Date("2026-03-05T00:00:00.000Z") : null,
                ownerId,
                fundingRoundId,
              },
              select: { id: true },
            });
          const completed = (applicationId: string, reviewerId: string, comments: string) =>
            transaction.review.create({
              data: {
                applicationId,
                reviewerId,
                impactScore: 4,
                feasibilityScore: 3,
                budgetJustificationScore: 5,
                comments,
                status: ReviewStatus.COMPLETED,
                completedAt: new Date("2026-03-02T00:00:00.000Z"),
              },
              select: { id: true },
            });

          const appOne = await makeApplication(1, owner.id, roundOne.id);
          const appArchived = await makeApplication(2, owner.id, roundTwo.id, true);
          const appDraft = await makeApplication(3, owner.id, roundOne.id);
          const appOther = await makeApplication(4, other.id, roundOne.id);

          await completed(appOne.id, reviewerB.id, "Beta on one");
          await completed(appOne.id, reviewerA.id, "Alpha on one");
          await completed(appArchived.id, reviewerA.id, "Archived app");
          await completed(appOther.id, reviewerA.id, "Someone else's application");
          await transaction.review.create({
            data: {
              applicationId: appDraft.id,
              reviewerId: reviewerA.id,
              impactScore: 2,
              comments: "Draft only",
              status: ReviewStatus.DRAFT,
            },
          });

          const all = await findCompletedReviewsForExport(transaction, owner.id, undefined, 100);
          assert.deepEqual(
            all.map((row) => row.comments).sort(),
            ["Alpha on one", "Archived app", "Beta on one"],
          );
          assert.ok(all.every((row) => row.completedAt));
          assert.deepEqual(Object.keys(all[0]).sort(), [
            "applicationId", "budgetJustificationScore", "comments", "completedAt",
            "feasibilityScore", "fundingRoundName", "impactScore", "organizationName", "reviewerName",
          ]);

          const sameApplication = all.filter((row) => row.applicationId === appOne.id);
          assert.deepEqual(sameApplication.map((row) => row.reviewerName), ["Alpha Reviewer", "Beta Reviewer"]);
          const applicationIds = all.map((row) => row.applicationId);
          assert.deepEqual(applicationIds, [...applicationIds].sort());

          const roundTwoRows = await findCompletedReviewsForExport(transaction, owner.id, roundTwo.id, 100);
          assert.deepEqual(roundTwoRows.map((row) => row.comments), ["Archived app"]);
          assert.equal(roundTwoRows[0].fundingRoundName, `${token}-two`);

          assert.equal((await findCompletedReviewsForExport(transaction, owner.id, undefined, 2)).length, 2);
          assert.equal((await findCompletedReviewsForExport(transaction, other.id, undefined, 100)).length, 1);

          assert.equal(await isActiveProgramOfficerAccount(transaction, owner.id), true);
          assert.equal(await isActiveProgramOfficerAccount(transaction, disabled.id), false);
          assert.equal(await isActiveProgramOfficerAccount(transaction, reviewerA.id), false);
          assert.equal(await isActiveProgramOfficerAccount(transaction, "00000000-0000-4000-8000-0000000000ff"), false);
          throw new ExportRollbackProbe();
        },
        { maxWait: 10_000, timeout: 30_000 },
      ),
      ExportRollbackProbe,
    );
  },
);
