import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { createApplicationTransaction } from "@/lib/grant-applications/prisma-repository";
import { prisma } from "@/lib/prisma";
import type {
  AssignmentAlertDismissalData,
  AssignmentCreateData,
  AssignmentDueDateTimelineEvent,
  AssignmentDueDateUpdateData,
  AssignmentRemovalData,
  AssignmentRemovalTimelineEvent,
  AssignmentRecord,
  AssignmentTimelineEvent,
  AssignmentTransaction,
  AssignmentUser,
  OverdueAssignmentAlert,
  OwnedAssignmentDueDateRecord,
  ReviewerOption,
} from "./service";
import { ASSIGNABLE_APPLICATION_STATUSES } from "./service";
import { UserRole } from "@/generated/prisma/enums";
import type { BulkAssignmentRepository } from "./bulk-service";

const assignmentSelect = {
  id: true,
  applicationId: true,
  reviewerId: true,
  assignedById: true,
  dueDate: true,
  dueDateRevision: true,
  assignedAt: true,
  removedAt: true,
  completedAt: true,
  reviewer: { select: { displayName: true } },
} satisfies Prisma.ReviewerAssignmentEpisodeSelect;

const userSelect = {
  id: true,
  displayName: true,
  role: true,
  disabledAt: true,
} satisfies Prisma.UserSelect;

type DatabaseAssignment = Prisma.ReviewerAssignmentEpisodeGetPayload<{
  select: typeof assignmentSelect;
}>;
type DatabaseUser = Prisma.UserGetPayload<{ select: typeof userSelect }>;

function toAssignmentRecord(assignment: DatabaseAssignment): AssignmentRecord {
  return {
    id: assignment.id,
    applicationId: assignment.applicationId,
    reviewerId: assignment.reviewerId,
    reviewerName: assignment.reviewer.displayName,
    assignedById: assignment.assignedById,
    dueDate: assignment.dueDate.toISOString().slice(0, 10),
    dueDateRevision: assignment.dueDateRevision,
    assignedAt: assignment.assignedAt.toISOString(),
    removedAt: assignment.removedAt?.toISOString() ?? null,
    completedAt: assignment.completedAt?.toISOString() ?? null,
  };
}

function toAssignmentUser(user: DatabaseUser): AssignmentUser {
  return {
    id: user.id,
    displayName: user.displayName,
    role: user.role,
    disabledAt: user.disabledAt?.toISOString() ?? null,
  };
}

function findUser(
  client: Prisma.TransactionClient,
  id: string,
): Promise<DatabaseUser | null> {
  return client.user.findUnique({
    where: { id },
    select: userSelect,
  });
}

export function createAssignmentTransaction(
  transaction: Prisma.TransactionClient,
): AssignmentTransaction {
  return {
    ...createApplicationTransaction(transaction),
    async lockReviewer(reviewerId) {
      await transaction.$queryRaw(
        Prisma.sql`SELECT "id" FROM "users" WHERE "id" = ${reviewerId}::uuid FOR UPDATE`,
      );
    },
    async findUser(id) {
      const user = await findUser(transaction, id);
      return user ? toAssignmentUser(user) : null;
    },
    async findOwnedAssignmentForDismissal(
      assignmentEpisodeId,
      programOfficerId,
    ): Promise<OwnedAssignmentDueDateRecord | null> {
      const assignment = await transaction.reviewerAssignmentEpisode.findFirst({
        where: {
          id: assignmentEpisodeId,
          application: { ownerId: programOfficerId },
        },
        select: {
          ...assignmentSelect,
          application: { select: { archivedAt: true } },
        },
      });
      return assignment
        ? {
            ...toAssignmentRecord(assignment),
            applicationArchivedAt:
              assignment.application.archivedAt?.toISOString() ?? null,
          }
        : null;
    },
    async findOwnedAssignment(
      applicationId,
      assignmentEpisodeId,
      programOfficerId,
    ): Promise<OwnedAssignmentDueDateRecord | null> {
      const assignment = await transaction.reviewerAssignmentEpisode.findFirst({
        where: {
          id: assignmentEpisodeId,
          applicationId,
          application: { ownerId: programOfficerId },
        },
        select: {
          ...assignmentSelect,
          application: { select: { archivedAt: true } },
        },
      });
      return assignment
        ? {
            ...toAssignmentRecord(assignment),
            applicationArchivedAt:
              assignment.application.archivedAt?.toISOString() ?? null,
          }
        : null;
    },
    async hasConflictDeclaration(applicationId, reviewerId) {
      const conflict = await transaction.conflictDeclaration.findUnique({
        where: {
          applicationId_reviewerId: { applicationId, reviewerId },
        },
        select: { id: true },
      });
      return conflict !== null;
    },
    async hasActiveAssignment(applicationId, reviewerId) {
      const assignment = await transaction.reviewerAssignmentEpisode.findFirst({
        where: {
          applicationId,
          reviewerId,
          removedAt: null,
          completedAt: null,
        },
        select: { id: true },
      });
      return assignment !== null;
    },
    async hasCompletedReview(applicationId, reviewerId) {
      const review = await transaction.review.findFirst({
        where: { applicationId, reviewerId, status: "COMPLETED" },
        select: { id: true },
      });
      return review !== null;
    },
    async countActiveAssignments(reviewerId) {
      return transaction.reviewerAssignmentEpisode.count({
        where: {
          reviewerId,
          removedAt: null,
          completedAt: null,
        },
      });
    },
    async createAssignment(data: AssignmentCreateData) {
      const assignment = await transaction.reviewerAssignmentEpisode.create({
        data: {
          applicationId: data.applicationId,
          reviewerId: data.reviewerId,
          assignedById: data.assignedById,
          dueDate: new Date(`${data.dueDate}T00:00:00.000Z`),
        },
        select: assignmentSelect,
      });
      return toAssignmentRecord(assignment);
    },
    async updateAssignmentDueDate(data: AssignmentDueDateUpdateData) {
      const result = await transaction.reviewerAssignmentEpisode.updateMany({
        where: {
          id: data.assignmentEpisodeId,
          applicationId: data.applicationId,
          dueDateRevision: data.expectedRevision,
          removedAt: null,
          completedAt: null,
        },
        data: {
          dueDate: new Date(`${data.dueDate}T00:00:00.000Z`),
          dueDateRevision: { increment: 1 },
        },
      });
      if (result.count !== 1) {
        return null;
      }

      const assignment =
        await transaction.reviewerAssignmentEpisode.findUnique({
          where: { id: data.assignmentEpisodeId },
          select: assignmentSelect,
        });
      return assignment ? toAssignmentRecord(assignment) : null;
    },
    async removeActiveAssignment(data: AssignmentRemovalData) {
      const result = await transaction.reviewerAssignmentEpisode.updateMany({
        where: {
          id: data.assignmentEpisodeId,
          applicationId: data.applicationId,
          removedAt: null,
          completedAt: null,
        },
        data: { removedAt: new Date(data.removedAt) },
      });
      if (result.count !== 1) {
        return null;
      }

      const assignment =
        await transaction.reviewerAssignmentEpisode.findUnique({
          where: { id: data.assignmentEpisodeId },
          select: assignmentSelect,
        });
      return assignment ? toAssignmentRecord(assignment) : null;
    },
    async createAssignmentTimelineEvent(event: AssignmentTimelineEvent) {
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
    async createAssignmentDueDateTimelineEvent(
      event: AssignmentDueDateTimelineEvent,
    ) {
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
    async createAssignmentRemovalTimelineEvent(
      event: AssignmentRemovalTimelineEvent,
    ) {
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
    async createAlertDismissal(data: AssignmentAlertDismissalData) {
      await transaction.alertDismissal.createMany({
        data,
        skipDuplicates: true,
      });
    },
  };
}

export async function listEligibleRoundApplicationIds(
  client: Prisma.TransactionClient | typeof prisma,
  programOfficerId: string,
  fundingRoundId: string,
  limit: number,
): Promise<string[]> {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError("limit must be a positive integer.");
  }
  const applications = await client.grantApplication.findMany({
    where: {
      ownerId: programOfficerId,
      fundingRoundId,
      archivedAt: null,
      status: { in: [...ASSIGNABLE_APPLICATION_STATUSES] },
    },
    select: { id: true },
    orderBy: { id: "asc" },
    take: limit,
  });
  return applications.map((application) => application.id);
}

export async function listActiveReviewerOptions(
  client: Prisma.TransactionClient | typeof prisma,
): Promise<ReviewerOption[]> {
  // One query: the active-episode count is a filtered relation aggregate.
  const reviewers = await client.user.findMany({
    where: { role: UserRole.REVIEWER, disabledAt: null },
    select: {
      id: true,
      displayName: true,
      _count: {
        select: {
          assignedEpisodes: { where: { removedAt: null, completedAt: null } },
        },
      },
    },
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
  });
  return reviewers.map((reviewer) => ({
    id: reviewer.id,
    displayName: reviewer.displayName,
    activeAssignmentCount: reviewer._count.assignedEpisodes,
  }));
}

export async function listOverdueAssignmentAlerts(
  client: Prisma.TransactionClient | typeof prisma,
  programOfficerId: string,
  currentUtcDate: string,
): Promise<OverdueAssignmentAlert[]> {
  const assignments = await client.reviewerAssignmentEpisode.findMany({
    where: {
      dueDate: { lt: new Date(`${currentUtcDate}T00:00:00.000Z`) },
      removedAt: null,
      completedAt: null,
      application: {
        ownerId: programOfficerId,
        archivedAt: null,
      },
    },
    select: {
      id: true,
      applicationId: true,
      dueDate: true,
      dueDateRevision: true,
      application: {
        select: { organizationName: true },
      },
      reviewer: { select: { displayName: true } },
      dismissals: {
        where: { programOfficerId },
        select: { dismissedRevision: true },
      },
    },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
  });

  return assignments
    .filter(
      (assignment) =>
        !assignment.dismissals.some(
          (dismissal) =>
            dismissal.dismissedRevision === assignment.dueDateRevision,
        ),
    )
    .map((assignment) => ({
      assignmentEpisodeId: assignment.id,
      applicationId: assignment.applicationId,
      organizationName: assignment.application.organizationName,
      reviewerName: assignment.reviewer.displayName,
      dueDate: assignment.dueDate.toISOString().slice(0, 10),
      dueDateRevision: assignment.dueDateRevision,
    }));
}

export const assignmentRepository: BulkAssignmentRepository = {
  listActiveReviewerOptions() {
    return listActiveReviewerOptions(prisma);
  },

  listEligibleRoundApplicationIds(programOfficerId, fundingRoundId, limit) {
    return listEligibleRoundApplicationIds(
      prisma,
      programOfficerId,
      fundingRoundId,
      limit,
    );
  },

  async findUser(id) {
    const user = await prisma.user.findUnique({
      where: { id },
      select: userSelect,
    });
    return user ? toAssignmentUser(user) : null;
  },

  async listOwnedApplicationAssignments(applicationId, programOfficerId) {
    const ownedApplication = await prisma.grantApplication.findFirst({
      where: { id: applicationId, ownerId: programOfficerId },
      select: { id: true },
    });
    if (!ownedApplication) {
      return null;
    }

    const assignments = await prisma.reviewerAssignmentEpisode.findMany({
      where: {
        applicationId,
        application: { ownerId: programOfficerId },
      },
      orderBy: [{ assignedAt: "asc" }, { id: "asc" }],
      select: assignmentSelect,
    });
    return assignments.map(toAssignmentRecord);
  },

  listOverdueAssignmentAlerts(programOfficerId, currentUtcDate) {
    return listOverdueAssignmentAlerts(
      prisma,
      programOfficerId,
      currentUtcDate,
    );
  },

  transaction<T>(
    work: (transaction: AssignmentTransaction) => Promise<T>,
  ): Promise<T> {
    return prisma.$transaction(
      (transaction) => work(createAssignmentTransaction(transaction)),
      { maxWait: 10_000, timeout: 15_000 },
    );
  },
};
