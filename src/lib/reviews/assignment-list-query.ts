import { ApplicationStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import type { ReviewerAssignmentListQuery } from "./validation";

// Base eligibility for a reviewer's active list. `reviewerId` comes from the session,
// never from the query, and conflicted applications are always excluded.
export function buildReviewerEligibleAssignmentWhere(
  reviewerId: string,
): Prisma.ReviewerAssignmentEpisodeWhereInput {
  return {
    reviewerId,
    removedAt: null,
    completedAt: null,
    application: {
      status: {
        in: [ApplicationStatus.ASSIGNED, ApplicationStatus.UNDER_REVIEW],
      },
      conflictDeclarations: { none: { reviewerId } },
    },
  };
}

export function buildReviewerAssignmentAccessWhere(
  applicationId: string,
  reviewerId: string,
): Prisma.ReviewerAssignmentEpisodeWhereInput {
  return {
    ...buildReviewerEligibleAssignmentWhere(reviewerId),
    applicationId,
  };
}

export function buildReviewerAssignmentWhere(
  reviewerId: string,
  query: Pick<ReviewerAssignmentListQuery, "search" | "fundingRoundId" | "status">,
): Prisma.ReviewerAssignmentEpisodeWhereInput {
  const base = buildReviewerEligibleAssignmentWhere(reviewerId);
  const baseApplication = base.application as Prisma.GrantApplicationWhereInput;
  return {
    ...base,
    application: {
      ...baseApplication,
      ...(query.status && { status: query.status }),
      ...(query.fundingRoundId && { fundingRoundId: query.fundingRoundId }),
      ...(query.search && {
        organizationName: { contains: query.search, mode: "insensitive" },
      }),
    },
  };
}

// The sort field is a member of the validated allowlist. `id` is always the last key.
export function buildReviewerAssignmentOrderBy(
  query: Pick<ReviewerAssignmentListQuery, "sort" | "direction">,
): Prisma.ReviewerAssignmentEpisodeOrderByWithRelationInput[] {
  const { sort, direction } = query;
  switch (sort) {
    case "dueDate":
      return [{ dueDate: direction }, { assignedAt: "desc" }, { id: "asc" }];
    case "assignedAt":
      return [{ assignedAt: direction }, { id: "asc" }];
    case "organizationName":
      return [{ application: { organizationName: direction } }, { id: "asc" }];
    case "status":
      return [{ application: { status: direction } }, { id: "asc" }];
  }
}
