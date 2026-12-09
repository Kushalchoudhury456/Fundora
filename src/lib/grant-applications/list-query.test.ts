import assert from "node:assert/strict";
import { test } from "node:test";
import { ApplicationStatus } from "@/generated/prisma/enums";
import { buildApplicationListWhere } from "./list-query";
import { parseApplicationListQuery } from "./validation";

const authenticatedOwnerId = "00000000-0000-4000-8000-000000000010";
const otherOwnerId = "00000000-0000-4000-8000-000000000011";
const fundingRoundId = "00000000-0000-4000-8000-000000000020";

test("owner filtering intersects with the authenticated owner and cannot widen access", () => {
  const query = parseApplicationListQuery(
    new URLSearchParams({ programOfficerId: otherOwnerId }),
  );

  assert.deepEqual(
    buildApplicationListWhere(authenticatedOwnerId, query, "2026-12-09"),
    {
      AND: [
        { ownerId: authenticatedOwnerId },
        { archivedAt: null },
        { ownerId: otherOwnerId },
      ],
    },
  );
});

test("overdue filtering requires an incomplete, unremoved assignment past the UTC date boundary", () => {
  const query = parseApplicationListQuery(
    new URLSearchParams({
      overdue: "true",
      view: "archived",
      status: ApplicationStatus.UNDER_REVIEW,
      fundingRoundId,
      search: "green",
    }),
  );

  assert.deepEqual(
    buildApplicationListWhere(authenticatedOwnerId, query, "2026-12-09"),
    {
      AND: [
        { ownerId: authenticatedOwnerId },
        { archivedAt: { not: null } },
        { status: ApplicationStatus.UNDER_REVIEW },
        { fundingRoundId },
        {
          OR: [
            {
              organizationName: {
                contains: "green",
                mode: "insensitive",
              },
            },
            {
              contactEmail: {
                contains: "green",
                mode: "insensitive",
              },
            },
          ],
        },
        {
          assignmentEpisodes: {
            some: {
              removedAt: null,
              completedAt: null,
              dueDate: { lt: new Date("2026-12-09T00:00:00.000Z") },
            },
          },
        },
      ],
    },
  );
});
