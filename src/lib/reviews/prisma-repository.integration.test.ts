import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApplicationStatus,
  ReviewStatus,
} from "@/generated/prisma/enums";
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
