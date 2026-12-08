import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_BULK_ASSIGNMENT_REVIEWERS,
  parseBulkAssignmentInput,
} from "./bulk-validation";
import { AssignmentInputValidationError } from "./validation";

const fundingRoundId = "00000000-0000-4000-8000-000000000050";
const reviewerIds = [1, 2, 3, 4, 5, 6].map(
  (index) => `00000000-0000-4000-8000-00000000006${index}`,
);
const today = new Date("2026-12-07T20:00:00.000Z");
const valid = {
  fundingRoundId,
  reviewerIds: reviewerIds.slice(0, 2),
  dueDate: "2026-12-08",
};

function fieldErrors(input: unknown): Record<string, string> {
  try {
    parseBulkAssignmentInput(input, today);
  } catch (error) {
    assert.ok(error instanceof AssignmentInputValidationError);
    return error.fieldErrors;
  }
  assert.fail("Expected a validation error.");
}

test("parses a valid bulk assignment request", () => {
  assert.deepEqual(parseBulkAssignmentInput(valid, today), valid);
});

test("trims values and normalizes identifiers to lowercase", () => {
  assert.deepEqual(
    parseBulkAssignmentInput(
      {
        fundingRoundId: ` ${fundingRoundId.toUpperCase()} `,
        reviewerIds: [` ${reviewerIds[0].toUpperCase()} `],
        dueDate: " 2026-12-08 ",
      },
      today,
    ),
    { fundingRoundId, reviewerIds: [reviewerIds[0]], dueDate: "2026-12-08" },
  );
});

test("accepts one reviewer and exactly the maximum number of reviewers", () => {
  assert.equal(MAX_BULK_ASSIGNMENT_REVIEWERS, 5);
  assert.deepEqual(
    parseBulkAssignmentInput({ ...valid, reviewerIds: [reviewerIds[0]] }, today)
      .reviewerIds,
    [reviewerIds[0]],
  );
  assert.deepEqual(
    parseBulkAssignmentInput(
      { ...valid, reviewerIds: reviewerIds.slice(0, 5) },
      today,
    ).reviewerIds,
    reviewerIds.slice(0, 5),
  );
});

test("requires every field", () => {
  assert.deepEqual(Object.keys(fieldErrors({})).sort(), [
    "dueDate",
    "fundingRoundId",
    "reviewerIds",
  ]);
  for (const field of ["fundingRoundId", "reviewerIds", "dueDate"] as const) {
    const rest: Record<string, unknown> = { ...valid };
    delete rest[field];
    assert.equal(fieldErrors(rest)[field], "This field is required.");
  }
});

test("rejects unknown keys, including applicationIds", () => {
  const errors = fieldErrors({
    ...valid,
    applicationIds: [fundingRoundId],
    reviewerId: reviewerIds[0],
  });
  assert.equal(errors.applicationIds, "This field is not accepted.");
  assert.equal(errors.reviewerId, "This field is not accepted.");
  assert.equal(Object.keys(errors).length, 2);
});

test("rejects an own __proto__ property parsed from JSON", () => {
  const input = JSON.parse(
    `{"fundingRoundId":"${fundingRoundId}","reviewerIds":["${reviewerIds[0]}"],"dueDate":"2026-12-08","__proto__":"unexpected"}`,
  ) as Record<string, unknown>;
  assert.ok(Object.keys(input).includes("__proto__"));

  assert.throws(
    () => parseBulkAssignmentInput(input, today),
    (error: unknown) => {
      assert.ok(error instanceof AssignmentInputValidationError);
      assert.equal(
        error.fieldErrors["__proto__"],
        "This field is not accepted.",
      );
      return true;
    },
  );
});

test("rejects invalid funding round and reviewer identifiers", () => {
  assert.ok(fieldErrors({ ...valid, fundingRoundId: "not-a-uuid" }).fundingRoundId);
  assert.ok(fieldErrors({ ...valid, fundingRoundId: "" }).fundingRoundId);
  for (const entry of ["not-a-uuid", "", `${reviewerIds[0]}x`]) {
    assert.ok(
      fieldErrors({ ...valid, reviewerIds: [reviewerIds[1], entry] })
        .reviewerIds,
    );
  }
});

test("rejects empty and oversized reviewer lists", () => {
  assert.equal(
    fieldErrors({ ...valid, reviewerIds: [] }).reviewerIds,
    "Select at least one reviewer.",
  );
  assert.equal(
    fieldErrors({ ...valid, reviewerIds: reviewerIds }).reviewerIds,
    "Select no more than 5 reviewers.",
  );
});

test("rejects duplicate reviewer IDs instead of deduplicating", () => {
  const expected = "Select each reviewer only once.";
  assert.equal(
    fieldErrors({ ...valid, reviewerIds: [reviewerIds[0], reviewerIds[0]] })
      .reviewerIds,
    expected,
  );
  assert.equal(
    fieldErrors({
      ...valid,
      reviewerIds: [reviewerIds[0], reviewerIds[1].toUpperCase(), ` ${reviewerIds[1]} `],
    }).reviewerIds,
    expected,
  );
});

test("rejects wrong input types", () => {
  for (const input of [null, undefined, "text", 5, true, [], [valid]]) {
    assert.ok(fieldErrors(input).form);
  }
  assert.ok(fieldErrors({ ...valid, fundingRoundId: 5 }).fundingRoundId);
  assert.ok(fieldErrors({ ...valid, fundingRoundId: null }).fundingRoundId);
  for (const bad of [reviewerIds[0], null, 5, {}, { 0: reviewerIds[0] }]) {
    assert.equal(
      fieldErrors({ ...valid, reviewerIds: bad }).reviewerIds,
      "Select reviewers as a list.",
    );
  }
  for (const entry of [5, null, {}, [reviewerIds[0]]]) {
    assert.equal(
      fieldErrors({ ...valid, reviewerIds: [entry] }).reviewerIds,
      "Select valid reviewers.",
    );
  }
  for (const dueDate of [20261208, null, ["2026-12-08"], {}]) {
    assert.ok(fieldErrors({ ...valid, dueDate }).dueDate);
  }
});

test("rejects invalid calendar dates and malformed date strings", () => {
  for (const dueDate of [
    "2026-02-30",
    "2026-13-01",
    "2026-00-10",
    "2026-12-32",
    "2027-02-29",
    "2026-12-9",
    "12/09/2026",
    "2026-12-09T00:00:00Z",
    "",
    "   ",
  ]) {
    assert.equal(
      fieldErrors({ ...valid, dueDate }).dueDate,
      "Enter a valid due date.",
      dueDate,
    );
  }
});

test("rejects past and current due dates but accepts the next day and leap days", () => {
  for (const dueDate of ["2026-12-07", "2026-12-06", "2025-01-01"]) {
    assert.equal(
      fieldErrors({ ...valid, dueDate }).dueDate,
      "Choose a due date in the future.",
      dueDate,
    );
  }
  assert.equal(
    parseBulkAssignmentInput({ ...valid, dueDate: "2026-12-08" }, today).dueDate,
    "2026-12-08",
  );
  assert.equal(
    parseBulkAssignmentInput(
      { ...valid, dueDate: "2028-02-29" },
      today,
    ).dueDate,
    "2028-02-29",
  );
});

test("compares the due date with the current UTC date", () => {
  const lateUtc = new Date("2026-12-07T23:59:59.999Z");
  assert.ok(
    (() => {
      try {
        parseBulkAssignmentInput({ ...valid, dueDate: "2026-12-07" }, lateUtc);
      } catch (error) {
        return error instanceof AssignmentInputValidationError;
      }
      return false;
    })(),
  );
  assert.equal(
    parseBulkAssignmentInput(valid, lateUtc).dueDate,
    "2026-12-08",
  );
});

test("reports every invalid field together", () => {
  assert.deepEqual(
    Object.keys(
      fieldErrors({
        fundingRoundId: "bad",
        reviewerIds: [],
        dueDate: "2026-12-07",
        extra: 1,
      }),
    ).sort(),
    ["dueDate", "extra", "fundingRoundId", "reviewerIds"],
  );
});
