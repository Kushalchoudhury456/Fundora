import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isNotificationId,
  isReviewApplicationId,
  parseConflictDeclarationInput,
  parseReviewCompletionInput,
  parseReviewDraftInput,
  ReviewInputValidationError,
} from "./validation";

test("accepts incomplete drafts and normalizes blank comments", () => {
  assert.deepEqual(
    parseReviewDraftInput({
      impactScore: 4,
      feasibilityScore: null,
      budgetJustificationScore: null,
      comments: " \n ",
    }),
    {
      impactScore: 4,
      feasibilityScore: null,
      budgetJustificationScore: null,
      comments: null,
    },
  );
});

test("rejects fractional, out-of-range, missing, and unknown draft fields", () => {
  assert.throws(
    () =>
      parseReviewDraftInput({
        impactScore: 2.5,
        feasibilityScore: 6,
        budgetJustificationScore: null,
        comments: "",
        reviewerId: "untrusted",
      }),
    (error: unknown) => {
      assert.ok(error instanceof ReviewInputValidationError);
      assert.deepEqual(Object.keys(error.fieldErrors).sort(), [
        "feasibilityScore",
        "impactScore",
        "reviewerId",
      ]);
      return true;
    },
  );
});

test("requires complete scores and nonblank comments at submission", () => {
  assert.throws(
    () =>
      parseReviewCompletionInput({
        impactScore: 4,
        feasibilityScore: null,
        budgetJustificationScore: 2,
        comments: " ",
      }),
    (error: unknown) => {
      assert.ok(error instanceof ReviewInputValidationError);
      assert.ok(error.fieldErrors.feasibilityScore);
      assert.ok(error.fieldErrors.comments);
      return true;
    },
  );

  assert.deepEqual(
    parseReviewCompletionInput({
      impactScore: 4,
      feasibilityScore: 3,
      budgetJustificationScore: 5,
      comments: "  Strong evidence.  ",
    }),
    {
      impactScore: 4,
      feasibilityScore: 3,
      budgetJustificationScore: 5,
      comments: "Strong evidence.",
    },
  );
});

test("validates and normalizes conflict reasons", () => {
  assert.deepEqual(parseConflictDeclarationInput({ reason: "  Prior work  " }), {
    reason: "Prior work",
  });
  assert.throws(
    () => parseConflictDeclarationInput({ reason: "   " }),
    ReviewInputValidationError,
  );
  assert.throws(
    () => parseConflictDeclarationInput({ reason: "Prior work", extra: true }),
    ReviewInputValidationError,
  );
});

test("validates route identifiers", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  assert.equal(isReviewApplicationId(id), true);
  assert.equal(isReviewApplicationId("not-an-id"), false);
  assert.equal(isNotificationId(id), true);
  assert.equal(isNotificationId("not-an-id"), false);
});
