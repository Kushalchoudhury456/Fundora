import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AssignmentInputValidationError,
  assertAssignmentIdentifier,
  parseCreateAssignmentInput,
  parseUpdateAssignmentDueDateInput,
} from "./validation";

const reviewerId = "00000000-0000-4000-8000-000000000020";
const today = new Date("2026-12-07T20:00:00.000Z");

test("validates and normalizes a future assignment due date", () => {
  assert.deepEqual(
    parseCreateAssignmentInput(
      { reviewerId: ` ${reviewerId} `, dueDate: "2026-12-08" },
      today,
    ),
    { reviewerId, dueDate: "2026-12-08" },
  );
});

test("rejects invalid identifiers, dates, and unknown assignment fields", () => {
  assert.throws(
    () =>
      parseCreateAssignmentInput(
        {
          reviewerId: "not-a-uuid",
          dueDate: "2026-02-30",
          reviewerEmail: "reviewer@example.test",
        },
        today,
      ),
    (error: unknown) =>
      error instanceof AssignmentInputValidationError &&
      "reviewerId" in error.fieldErrors &&
      "dueDate" in error.fieldErrors &&
      "reviewerEmail" in error.fieldErrors,
  );
  assert.throws(
    () => assertAssignmentIdentifier("not-a-uuid", "applicationId"),
    AssignmentInputValidationError,
  );
});

test("requires every assignment field and rejects non-future dates", () => {
  for (const dueDate of ["2026-12-06", "2026-12-07"]) {
    assert.throws(
      () => parseCreateAssignmentInput({ reviewerId, dueDate }, today),
      (error: unknown) =>
        error instanceof AssignmentInputValidationError &&
        error.fieldErrors.dueDate === "Choose a due date in the future.",
    );
  }
  assert.throws(
    () => parseCreateAssignmentInput({ reviewerId }, today),
    (error: unknown) =>
      error instanceof AssignmentInputValidationError &&
      "dueDate" in error.fieldErrors,
  );
});

test("accepts valid past due-date updates and rejects invalid dates", () => {
  assert.deepEqual(
    parseUpdateAssignmentDueDateInput({ dueDate: " 2026-12-06 " }),
    { dueDate: "2026-12-06" },
  );
  assert.deepEqual(
    parseUpdateAssignmentDueDateInput({ dueDate: "2026-12-07" }),
    { dueDate: "2026-12-07" },
  );
  assert.deepEqual(
    parseUpdateAssignmentDueDateInput({ dueDate: "2026-12-09" }),
    { dueDate: "2026-12-09" },
  );
  for (const dueDate of [
    "2026-02-30",
    "2026-12-09T00:00:00Z",
    "not-a-date",
    "",
  ]) {
    assert.throws(
      () => parseUpdateAssignmentDueDateInput({ dueDate }),
      AssignmentInputValidationError,
    );
  }
  assert.throws(
    () =>
      parseUpdateAssignmentDueDateInput(
        { dueDate: "2026-12-09", reviewerId },
      ),
    (error: unknown) =>
      error instanceof AssignmentInputValidationError &&
      "reviewerId" in error.fieldErrors,
  );
  assert.throws(
    () => parseUpdateAssignmentDueDateInput({}),
    (error: unknown) =>
      error instanceof AssignmentInputValidationError &&
      error.fieldErrors.dueDate === "This field is required.",
  );
});
