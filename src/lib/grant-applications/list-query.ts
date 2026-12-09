import type { Prisma } from "@/generated/prisma/client";
import type { ApplicationListQuery } from "./validation";

export function buildApplicationListWhere(
  authenticatedOwnerId: string,
  query: ApplicationListQuery,
  currentUtcDate: string,
): Prisma.GrantApplicationWhereInput {
  const conditions: Prisma.GrantApplicationWhereInput[] = [
    { ownerId: authenticatedOwnerId },
    { archivedAt: query.view === "active" ? null : { not: null } },
  ];

  if (query.programOfficerId) {
    conditions.push({ ownerId: query.programOfficerId });
  }
  if (query.status) {
    conditions.push({ status: query.status });
  }
  if (query.fundingRoundId) {
    conditions.push({ fundingRoundId: query.fundingRoundId });
  }
  if (query.search) {
    conditions.push({
      OR: [
        {
          organizationName: {
            contains: query.search,
            mode: "insensitive",
          },
        },
        {
          contactEmail: {
            contains: query.search,
            mode: "insensitive",
          },
        },
      ],
    });
  }
  if (query.overdue) {
    conditions.push({
      assignmentEpisodes: {
        some: {
          removedAt: null,
          completedAt: null,
          dueDate: {
            lt: new Date(`${currentUtcDate}T00:00:00.000Z`),
          },
        },
      },
    });
  }

  return { AND: conditions };
}
