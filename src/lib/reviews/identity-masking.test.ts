import assert from "node:assert/strict";
import { test } from "node:test";
import { redactReviewerVisibleText } from "./identity-masking";

const applicant = {
  organizationName: "Evergreen Foundation",
  contactEmail: "grants@example.test",
};

test("blind mode redacts known identities case-insensitively and email-shaped text", () => {
  assert.equal(
    redactReviewerVisibleText(
      "EVERGREEN FOUNDATION GRANTS@EXAMPLE.TEST other.person@example.org",
      applicant,
      {},
      true,
    ),
    "[redacted] [redacted] [redacted]",
  );
});

test("non-blind mode preserves applicant details while masking known comment authors", () => {
  assert.equal(
    redactReviewerVisibleText(
      "Evergreen Foundation grants@example.test Reviewer Name reviewer@fundora.test",
      applicant,
      {
        displayName: "Reviewer Name",
        email: "reviewer@fundora.test",
      },
      false,
    ),
    "Evergreen Foundation grants@example.test [redacted] [redacted]",
  );
});
