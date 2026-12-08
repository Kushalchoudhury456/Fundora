import assert from "node:assert/strict";
import { test } from "node:test";
import { ReviewStatus } from "@/generated/prisma/enums";
import { buildCompletedReviewExportQuery } from "./export-query";

const officerId = "00000000-0000-4000-8000-000000000020";
const roundId = "00000000-0000-4000-8000-0000000000a1";

test("export query is limited to completed reviews of the owner's applications", () => {
  const query = buildCompletedReviewExportQuery(officerId, undefined, 5001);
  assert.deepEqual(query.where, {
    status: ReviewStatus.COMPLETED,
    application: { ownerId: officerId },
  });
  assert.equal(query.take, 5001);
});

test("export query adds the funding round filter only when provided", () => {
  const query = buildCompletedReviewExportQuery(officerId, roundId, 10);
  assert.deepEqual(query.where.application, {
    ownerId: officerId,
    fundingRoundId: roundId,
  });
});

test("export query does not filter on archive state", () => {
  const query = buildCompletedReviewExportQuery(officerId, roundId, 10);
  assert.equal("archivedAt" in query.where.application, false);
});

test("export query orders by application, reviewer name, then review ID", () => {
  const { orderBy } = buildCompletedReviewExportQuery(officerId, undefined, 10);
  assert.deepEqual(orderBy, [
    { applicationId: "asc" },
    { reviewer: { displayName: "asc" } },
    { id: "asc" },
  ]);
});

test("export query selects only the export fields, never emails or COI data", () => {
  const { select } = buildCompletedReviewExportQuery(officerId, undefined, 10);
  assert.deepEqual(Object.keys(select).sort(), [
    "application",
    "budgetJustificationScore",
    "comments",
    "completedAt",
    "feasibilityScore",
    "impactScore",
    "reviewer",
  ]);
  assert.deepEqual(select.reviewer, { select: { displayName: true } });
  assert.deepEqual(Object.keys(select.application.select).sort(), [
    "fundingRound",
    "id",
    "organizationName",
  ]);
});

test("export query rejects a non-positive or fractional limit", () => {
  for (const limit of [0, -1, 1.5, Number.NaN]) {
    assert.throws(
      () => buildCompletedReviewExportQuery(officerId, undefined, limit),
      RangeError,
    );
  }
});
