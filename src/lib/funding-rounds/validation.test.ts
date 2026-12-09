import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FundingRoundValidationError,
  isFundingRoundId,
  parseFundingRoundInput,
} from "./validation";

test("validates and normalizes funding round settings", () => {
  assert.deepEqual(
    parseFundingRoundInput({
      name: "  2027   Community Grants ",
      blindReviewEnabled: true,
    }),
    {
      name: "2027 Community Grants",
      blindReviewEnabled: true,
    },
  );
  assert.deepEqual(
    parseFundingRoundInput({
      name: "Existing round",
      blindReviewEnabled: false,
    }),
    {
      name: "Existing round",
      blindReviewEnabled: false,
    },
  );
});

test("rejects missing settings, invalid names, and unrecognized fields", () => {
  for (const input of [
    { name: "Round" },
    { name: "", blindReviewEnabled: false },
    { name: "Round", blindReviewEnabled: "true" },
    { name: "Round", blindReviewEnabled: false, ownerId: "untrusted" },
    { name: "R".repeat(121), blindReviewEnabled: false },
  ]) {
    assert.throws(
      () => parseFundingRoundInput(input),
      FundingRoundValidationError,
    );
  }
});

test("accepts only canonical UUID funding round ids", () => {
  assert.equal(
    isFundingRoundId("00000000-0000-4000-8000-000000000001"),
    true,
  );
  assert.equal(isFundingRoundId("not-a-round-id"), false);
});
