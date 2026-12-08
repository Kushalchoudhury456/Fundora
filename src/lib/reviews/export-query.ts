import { ReviewStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

// Kept free of server-only imports so the query shape can be unit tested.
export function buildCompletedReviewExportQuery(
  programOfficerId: string,
  fundingRoundId: string | undefined,
  limit: number,
) {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError("The export limit must be a positive integer.");
  }
  return {
    where: {
      status: ReviewStatus.COMPLETED,
      application: {
        ownerId: programOfficerId,
        ...(fundingRoundId ? { fundingRoundId } : {}),
      },
    },
    orderBy: [
      { applicationId: "asc" },
      { reviewer: { displayName: "asc" } },
      { id: "asc" },
    ],
    take: limit,
    select: {
      impactScore: true,
      feasibilityScore: true,
      budgetJustificationScore: true,
      comments: true,
      completedAt: true,
      reviewer: { select: { displayName: true } },
      application: {
        select: {
          id: true,
          organizationName: true,
          fundingRound: { select: { name: true } },
        },
      },
    },
  } satisfies Prisma.ReviewFindManyArgs;
}
