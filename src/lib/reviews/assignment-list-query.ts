import { ApplicationStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import {
  isReviewApplicationId,
  type ReviewerAssignmentListQuery,
} from "./validation";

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
  const search = query.search.trim();
  const applicationId = search.replace(/^APP-/i, "");
  const searchByReference = isReviewApplicationId(applicationId)
    ? applicationId.toLowerCase()
    : undefined;
  return {
    ...base,
    ...(searchByReference && { applicationId: searchByReference }),
    ...(search && !searchByReference && {
      OR: [
        {
          application: {
            fundingRound: { blindReviewEnabled: false },
            OR: [
              {
                organizationName: {
                  contains: search,
                  mode: "insensitive",
                },
              },
              {
                contactEmail: {
                  contains: search,
                  mode: "insensitive",
                },
              },
            ],
          },
        },
      ],
    }),
    application: {
      ...baseApplication,
      ...(query.status && { status: query.status }),
      ...(query.fundingRoundId && { fundingRoundId: query.fundingRoundId }),
    },
  };
}

// The sort field is a member of the validated allowlist. `id` is always the last key.
export function buildReviewerAssignmentOrderBy(
  query: Pick<ReviewerAssignmentListQuery, "sort" | "direction">,
  allowOrganizationSort = false,
): Prisma.ReviewerAssignmentEpisodeOrderByWithRelationInput[] {
  const { sort, direction } = query;
  switch (sort) {
    case "applicationReference":
      return [{ applicationId: direction }, { id: "asc" }];
    case "organizationName":
      return allowOrganizationSort
        ? [{ application: { organizationName: direction } }, { id: "asc" }]
        : [{ applicationId: direction }, { id: "asc" }];
    case "dueDate":
      return [{ dueDate: direction }, { assignedAt: "desc" }, { id: "asc" }];
    case "assignedAt":
      return [{ assignedAt: direction }, { id: "asc" }];
    case "status":
      return [{ application: { status: direction } }, { id: "asc" }];
  }
}
