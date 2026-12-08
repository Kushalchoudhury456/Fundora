import assert from "node:assert/strict";
import { test } from "node:test";
import { ApplicationStatus } from "@/generated/prisma/enums";
import {
  buildReviewerAssignmentAccessWhere,
  buildReviewerEligibleAssignmentWhere,
} from "./assignment-list-query";

test("reviewer assignment access remains active-only, status-limited, and conflict-free", () => {
  const reviewerId = "00000000-0000-4000-8000-000000000001";

  assert.deepEqual(buildReviewerEligibleAssignmentWhere(reviewerId), {
    reviewerId,
    removedAt: null,
    completedAt: null,
    application: {
      status: {
        in: [ApplicationStatus.ASSIGNED, ApplicationStatus.UNDER_REVIEW],
      },
      conflictDeclarations: { none: { reviewerId } },
    },
  });
});

test("application-scoped reviewer access adds only the requested application id", () => {
  const reviewerId = "00000000-0000-4000-8000-000000000001";
  const applicationId = "00000000-0000-4000-8000-000000000002";

  assert.deepEqual(
    buildReviewerAssignmentAccessWhere(applicationId, reviewerId),
    {
      ...buildReviewerEligibleAssignmentWhere(reviewerId),
      applicationId,
    },
  );
});
