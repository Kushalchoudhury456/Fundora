import "server-only";

import { ReviewStatus, UserRole } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { createApplicationTransaction } from "@/lib/grant-applications/prisma-repository";
import { prisma } from "@/lib/prisma";
import type {
  AssignmentRecord,
  CompletedReviewExportRow,
  ProgramOfficerNotification,
  ReviewApplication,
  ReviewRecord,
  ReviewRepository,
  ReviewTransaction,
  ReviewerAssignment,
  ReviewerAssignmentPage,
  TimelineEventInput,
} from "./service";
import {
  toReviewerAssignment as projectReviewerAssignment,
  toReviewerCompletedReview,
} from "./service";
import type { ReviewerAssignmentListQuery } from "./validation";
import {
  buildReviewerAssignmentAccessWhere,
  buildReviewerAssignmentOrderBy,
  buildReviewerAssignmentWhere,
  buildReviewerEligibleAssignmentWhere,
} from "./assignment-list-query";
import { buildCompletedReviewExportQuery } from "./export-query";

const reviewSelect = {
  id: true,
  applicationId: true,
  reviewerId: true,
  impactScore: true,
  feasibilityScore: true,
  budgetJustificationScore: true,
  comments: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  completedAt: true,
} satisfies Prisma.ReviewSelect;

const applicationSelect = {
  id: true,
  organizationName: true,
  contactEmail: true,
  amountRequested: true,
  submissionDate: true,
  status: true,
  archivedAt: true,
  ownerId: true,
  fundingRound: {
    select: { id: true, name: true, blindReviewEnabled: true },
  },
} satisfies Prisma.GrantApplicationSelect;

const assignmentSelect = {
  id: true,
  applicationId: true,
  reviewerId: true,
  dueDate: true,
  assignedAt: true,
  removedAt: true,
  completedAt: true,
  application: {
    select: applicationSelect,
  },
} satisfies Prisma.ReviewerAssignmentEpisodeSelect;

const notificationSelect = {
  id: true,
  applicationId: true,
  message: true,
  createdAt: true,
  readAt: true,
  application: {
    select: { organizationName: true },
  },
} satisfies Prisma.InAppNotificationSelect;

type DatabaseReview = Prisma.ReviewGetPayload<{ select: typeof reviewSelect }>;
type DatabaseApplication = Prisma.GrantApplicationGetPayload<{
  select: typeof applicationSelect;
}>;
type DatabaseAssignment = Prisma.ReviewerAssignmentEpisodeGetPayload<{
  select: typeof assignmentSelect;
}>;
type DatabaseReviewerAssignment = Prisma.ReviewerAssignmentEpisodeGetPayload<{
  select: ReturnType<typeof withReviewerReview>;
}>;
type DatabaseNotification = Prisma.InAppNotificationGetPayload<{
  select: typeof notificationSelect;
}>;

function toReviewRecord(review: DatabaseReview): ReviewRecord {
  return {
    id: review.id,
    applicationId: review.applicationId,
    reviewerId: review.reviewerId,
    impactScore: review.impactScore,
    feasibilityScore: review.feasibilityScore,
    budgetJustificationScore: review.budgetJustificationScore,
    comments: review.comments,
    status: review.status,
    createdAt: review.createdAt.toISOString(),
    updatedAt: review.updatedAt.toISOString(),
    completedAt: review.completedAt?.toISOString() ?? null,
  };
}

function toReviewApplication(
  application: DatabaseApplication,
): ReviewApplication {
  return {
    id: application.id,
    organizationName: application.organizationName,
    contactEmail: application.contactEmail,
    amountRequested: application.amountRequested.toFixed(2),
    submissionDate: application.submissionDate.toISOString().slice(0, 10),
    status: application.status,
    archivedAt: application.archivedAt?.toISOString() ?? null,
    ownerId: application.ownerId,
    fundingRound: application.fundingRound,
  };
}

function toAssignmentRecord(assignment: DatabaseAssignment): AssignmentRecord {
  return {
    id: assignment.id,
    applicationId: assignment.applicationId,
    reviewerId: assignment.reviewerId,
    dueDate: assignment.dueDate.toISOString().slice(0, 10),
    assignedAt: assignment.assignedAt.toISOString(),
    removedAt: assignment.removedAt?.toISOString() ?? null,
    completedAt: assignment.completedAt?.toISOString() ?? null,
    application: toReviewApplication(assignment.application),
  };
}

function toReviewerAssignment(
  assignment: DatabaseReviewerAssignment,
): ReviewerAssignment {
  const record = toAssignmentRecord(assignment);
  const reviewerReview = assignment.application.reviews[0];
  return projectReviewerAssignment(
    record,
    reviewerReview ? toReviewRecord(reviewerReview) : null,
  );
}

function toNotification(
  notification: DatabaseNotification,
): ProgramOfficerNotification {
  return {
    id: notification.id,
    applicationId: notification.applicationId,
    message: notification.message,
    createdAt: notification.createdAt.toISOString(),
    readAt: notification.readAt?.toISOString() ?? null,
    application: notification.application,
  };
}

function withReviewerReview(reviewerId: string) {
  return {
    ...assignmentSelect,
    application: {
      select: {
        ...applicationSelect,
        reviews: {
          where: { reviewerId },
          take: 1,
          select: reviewSelect,
        },
      },
    },
  };
}

export function createReviewTransaction(
  transaction: Prisma.TransactionClient,
): ReviewTransaction {
  return {
    async lockApplication(applicationId) {
      await createApplicationTransaction(transaction).lockApplication(
        applicationId,
      );
    },
    async lockReviewer(reviewerId) {
      await transaction.$queryRaw(
        Prisma.sql`SELECT "id" FROM "users" WHERE "id" = ${reviewerId}::uuid FOR UPDATE`,
      );
    },
    async hasConflictDeclaration(applicationId, reviewerId) {
      const declaration = await transaction.conflictDeclaration.findUnique({
        where: {
          applicationId_reviewerId: { applicationId, reviewerId },
        },
        select: { id: true },
      });
      return declaration !== null;
    },
    async findActiveAssignment(applicationId, reviewerId) {
      const assignment = await transaction.reviewerAssignmentEpisode.findFirst({
        where: {
          applicationId,
          reviewerId,
          removedAt: null,
          completedAt: null,
        },
        orderBy: [{ assignedAt: "desc" }, { id: "asc" }],
        select: assignmentSelect,
      });
      return assignment ? toAssignmentRecord(assignment) : null;
    },
    async findCompletedAssignment(applicationId, reviewerId) {
      const assignment = await transaction.reviewerAssignmentEpisode.findFirst({
        where: {
          applicationId,
          reviewerId,
          removedAt: null,
          completedAt: { not: null },
        },
        orderBy: [{ completedAt: "desc" }, { id: "asc" }],
        select: assignmentSelect,
      });
      return assignment ? toAssignmentRecord(assignment) : null;
    },
    async findReview(applicationId, reviewerId) {
      const review = await transaction.review.findUnique({
        where: {
          applicationId_reviewerId: { applicationId, reviewerId },
        },
        select: reviewSelect,
      });
      return review ? toReviewRecord(review) : null;
    },
    async createReview(
      applicationId,
      reviewerId,
      data,
      status = ReviewStatus.DRAFT,
      completedAt,
    ) {
      const review = await transaction.review.create({
        data: {
          applicationId,
          reviewerId,
          impactScore: data.impactScore,
          feasibilityScore: data.feasibilityScore,
          budgetJustificationScore: data.budgetJustificationScore,
          comments: data.comments,
          status,
          completedAt: completedAt ? new Date(completedAt) : null,
        },
        select: reviewSelect,
      });
      return toReviewRecord(review);
    },
    async updateDraftReview(reviewId, data) {
      const review = await transaction.review.update({
        where: { id: reviewId },
        data: {
          impactScore: data.impactScore,
          feasibilityScore: data.feasibilityScore,
          budgetJustificationScore: data.budgetJustificationScore,
          comments: data.comments,
        },
        select: reviewSelect,
      });
      return toReviewRecord(review);
    },
    async updateDraftAsCompleted(reviewId, data, completedAt) {
      const review = await transaction.review.update({
        where: { id: reviewId },
        data: {
          impactScore: data.impactScore,
          feasibilityScore: data.feasibilityScore,
          budgetJustificationScore: data.budgetJustificationScore,
          comments: data.comments.trim(),
          status: ReviewStatus.COMPLETED,
          completedAt: new Date(completedAt),
        },
        select: reviewSelect,
      });
      return toReviewRecord(review);
    },
    async completeAssignment(assignmentEpisodeId, completedAt) {
      const result = await transaction.reviewerAssignmentEpisode.updateMany({
        where: {
          id: assignmentEpisodeId,
          removedAt: null,
          completedAt: null,
        },
        data: { completedAt: new Date(completedAt) },
      });
      return result.count === 1;
    },
    async removeActiveAssignment(assignmentEpisodeId, removedAt) {
      const result = await transaction.reviewerAssignmentEpisode.updateMany({
        where: {
          id: assignmentEpisodeId,
          removedAt: null,
          completedAt: null,
        },
        data: { removedAt: new Date(removedAt) },
      });
      return result.count === 1;
    },
    async createConflictDeclaration(data) {
      const declaration = await transaction.conflictDeclaration.create({
        data,
        select: { id: true, createdAt: true },
      });
      return {
        id: declaration.id,
        createdAt: declaration.createdAt.toISOString(),
      };
    },
    async createTimelineEvent(event: TimelineEventInput) {
      await transaction.timelineEvent.create({
        data: {
          applicationId: event.applicationId,
          actorId: event.actorId,
          assignmentEpisodeId: event.assignmentEpisodeId,
          eventType: event.eventType,
          payload: event.payload,
        },
      });
    },
    async createNotification(data) {
      const notification = await transaction.inAppNotification.create({
        data,
        select: notificationSelect,
      });
      return toNotification(notification);
    },
  };
}

// Shared by the repository (global client, one batch transaction) and the
// rollback integration test (transaction client), so the test runs the real queries.
export function buildReviewerAssignmentListQueries(
  client: Prisma.TransactionClient,
  reviewerId: string,
  query: ReviewerAssignmentListQuery,
  allowOrganizationSort = false,
) {
  const where = buildReviewerAssignmentWhere(reviewerId, query);
  return {
    page: client.reviewerAssignmentEpisode.findMany({
      where,
      orderBy: buildReviewerAssignmentOrderBy(query, allowOrganizationSort),
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: withReviewerReview(reviewerId),
    }),
    count: client.reviewerAssignmentEpisode.count({ where }),
    // Filter options come from the reviewer's own eligible assignments only.
    fundingRounds: client.fundingRound.findMany({
      where: {
        applications: {
          some: {
            assignmentEpisodes: {
              some: buildReviewerEligibleAssignmentWhere(reviewerId),
            },
          },
        },
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  };
}

export function toReviewerAssignmentPage(
  assignments: DatabaseReviewerAssignment[],
  total: number,
  fundingRounds: Array<{ id: string; name: string }>,
): ReviewerAssignmentPage {
  return {
    assignments: assignments.map(toReviewerAssignment),
    total,
    fundingRounds,
  };
}

export async function findCompletedReviewsForExport(
  client: Prisma.TransactionClient | typeof prisma,
  programOfficerId: string,
  fundingRoundId: string | undefined,
  limit: number,
): Promise<CompletedReviewExportRow[]> {
  const reviews = await client.review.findMany(
    buildCompletedReviewExportQuery(programOfficerId, fundingRoundId, limit),
  );
  return reviews.map((review) => ({
    applicationId: review.application.id,
    organizationName: review.application.organizationName,
    fundingRoundName: review.application.fundingRound.name,
    reviewerName: review.reviewer.displayName,
    impactScore: review.impactScore,
    feasibilityScore: review.feasibilityScore,
    budgetJustificationScore: review.budgetJustificationScore,
    comments: review.comments,
    completedAt: review.completedAt?.toISOString() ?? null,
  }));
}

export async function isActiveProgramOfficerAccount(
  client: Prisma.TransactionClient | typeof prisma,
  userId: string,
): Promise<boolean> {
  const user = await client.user.findFirst({
    where: { id: userId, role: UserRole.PROGRAM_OFFICER, disabledAt: null },
    select: { id: true },
  });
  return user !== null;
}

export const reviewRepository: ReviewRepository = {
  async listReviewerAssignments(reviewerId, query) {
    return prisma.$transaction(
      async (transaction) => {
        let allowOrganizationSort = false;
        if (query.sort === "organizationName") {
          const where = buildReviewerAssignmentWhere(reviewerId, query);
          const applicationWhere =
            where.application as Prisma.GrantApplicationWhereInput;
          const blindAssignmentCount =
            await transaction.reviewerAssignmentEpisode.count({
              where: {
                ...where,
                application: {
                  ...applicationWhere,
                  fundingRound: { blindReviewEnabled: true },
                },
              },
            });
          allowOrganizationSort = blindAssignmentCount === 0;
        }

        const queries = buildReviewerAssignmentListQueries(
          transaction,
          reviewerId,
          query,
          allowOrganizationSort,
        );
        const [assignments, total, fundingRounds] = await Promise.all([
          queries.page,
          queries.count,
          queries.fundingRounds,
        ]);
        return toReviewerAssignmentPage(assignments, total, fundingRounds);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        maxWait: 10_000,
        timeout: 15_000,
      },
    );
  },

  async getReviewerAssignment(applicationId, reviewerId) {
    const assignment = await prisma.reviewerAssignmentEpisode.findFirst({
      where: buildReviewerAssignmentAccessWhere(applicationId, reviewerId),
      orderBy: [{ assignedAt: "desc" }, { id: "asc" }],
      select: withReviewerReview(reviewerId),
    });
    return assignment ? toReviewerAssignment(assignment) : null;
  },

  async listReviewerCompletedReviews(reviewerId) {
    const reviews = await prisma.review.findMany({
      where: {
        reviewerId,
        status: ReviewStatus.COMPLETED,
        application: {
          conflictDeclarations: { none: { reviewerId } },
        },
      },
      orderBy: [{ completedAt: "desc" }, { id: "asc" }],
      take: 100,
      select: {
        ...reviewSelect,
        application: {
          select: {
            id: true,
            organizationName: true,
            contactEmail: true,
            archivedAt: true,
            fundingRound: {
              select: { id: true, name: true, blindReviewEnabled: true },
            },
          },
        },
      },
    });
    return reviews.map((review) =>
      toReviewerCompletedReview(
        toReviewRecord(review),
        {
          ...review.application,
          archivedAt: review.application.archivedAt?.toISOString() ?? null,
        },
      ),
    );
  },

  async listOwnedApplicationCompletedReviews(applicationId, programOfficerId) {
    const application = await prisma.grantApplication.findFirst({
      where: { id: applicationId, ownerId: programOfficerId },
      select: {
        reviews: {
          where: { status: ReviewStatus.COMPLETED },
          orderBy: [{ completedAt: "desc" }, { id: "asc" }],
          select: {
            ...reviewSelect,
            reviewer: { select: { displayName: true } },
          },
        },
      },
    });
    if (!application) {
      return null;
    }
    return application.reviews.map((review) => ({
      id: review.id,
      impactScore: review.impactScore,
      feasibilityScore: review.feasibilityScore,
      budgetJustificationScore: review.budgetJustificationScore,
      comments: review.comments,
      completedAt: review.completedAt?.toISOString() ?? null,
      reviewerName: review.reviewer.displayName,
    }));
  },

  async listCompletedReviewsForExport(programOfficerId, options) {
    return findCompletedReviewsForExport(
      prisma,
      programOfficerId,
      options.fundingRoundId,
      options.limit,
    );
  },

  async isActiveProgramOfficer(programOfficerId) {
    return isActiveProgramOfficerAccount(prisma, programOfficerId);
  },

  async listProgramOfficerNotifications(programOfficerId) {
    const notifications = await prisma.inAppNotification.findMany({
      where: { programOfficerId },
      orderBy: [{ readAt: "asc" }, { createdAt: "desc" }, { id: "asc" }],
      take: 50,
      select: notificationSelect,
    });
    return notifications.map(toNotification);
  },

  async markProgramOfficerNotificationRead(
    notificationId,
    programOfficerId,
    readAt,
  ) {
    await prisma.inAppNotification.updateMany({
      where: { id: notificationId, programOfficerId, readAt: null },
      data: { readAt: new Date(readAt) },
    });
    const notification = await prisma.inAppNotification.findFirst({
      where: { id: notificationId, programOfficerId },
      select: notificationSelect,
    });
    return notification ? toNotification(notification) : null;
  },

  transaction<T>(work: (transaction: ReviewTransaction) => Promise<T>) {
    return prisma.$transaction((transaction) =>
      work(createReviewTransaction(transaction)),
      { maxWait: 10_000, timeout: 15_000 },
    );
  },
};
