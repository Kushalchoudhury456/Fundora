import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import {
  ApplicationTimelineInputValidationError,
  encodeTimelineCursor,
  MAX_TIMELINE_COMMENT_LENGTH,
  parseTimelineComment,
  parseTimelineCursor,
  parseTimelineCursorSearchParams,
} from "./validation";

const CURSOR_KEY_ENV = "APPLICATION_TIMELINE_CURSOR_ENCRYPTION_KEY";
const ORIGINAL_CURSOR_KEY = process.env[CURSOR_KEY_ENV];
const APPLICATION_ID = "00000000-0000-4000-8000-000000000020";
const OTHER_APPLICATION_ID = "00000000-0000-4000-8000-000000000021";

before(() => {
  process.env[CURSOR_KEY_ENV] = randomBytes(32).toString("base64url");
});

after(() => {
  if (ORIGINAL_CURSOR_KEY === undefined) {
    delete process.env[CURSOR_KEY_ENV];
  } else {
    process.env[CURSOR_KEY_ENV] = ORIGINAL_CURSOR_KEY;
  }
});

function fieldErrors(action: () => unknown): Record<string, string> {
  try {
    action();
  } catch (error) {
    if (error instanceof ApplicationTimelineInputValidationError) {
      return error.fieldErrors;
    }
    throw error;
  }
  assert.fail("Expected validation to fail.");
}

test("trims and accepts a nonblank comment within the shared 5000-character limit", () => {
  assert.equal(MAX_TIMELINE_COMMENT_LENGTH, 5_000);
  assert.equal(parseTimelineComment({ comment: "  Shared update  " }), "Shared update");
  assert.equal(
    parseTimelineComment({ comment: "x".repeat(5_000) }).length,
    5_000,
  );
});

test("rejects empty and oversized comments", () => {
  assert.equal(
    fieldErrors(() => parseTimelineComment({ comment: " \n\t " })).comment,
    "Enter a comment.");
  assert.match(
    fieldErrors(() =>
      parseTimelineComment({ comment: "x".repeat(5_001) }),
    ).comment,
    /5000 characters or fewer/,
  );
});

test("rejects non-string, missing, and extra comment fields", () => {
  assert.equal(
    fieldErrors(() => parseTimelineComment({ comment: 123 })).comment,
    "Enter a comment as text.");
  assert.equal(
    fieldErrors(() => parseTimelineComment({})).comment,
    "Enter a comment as text.");
  assert.equal(
    fieldErrors(() =>
      parseTimelineComment({ comment: "Valid text", actorId: "spoofed" }),
    ).actorId,
    "This field is not accepted.",
  );
  assert.equal(
    fieldErrors(() =>
      parseTimelineComment(JSON.parse('{"comment":"Valid text","__proto__":"extra"}')),
    )["__proto__"],
    "This field is not accepted.",
  );
  assert.equal(
    fieldErrors(() => parseTimelineComment(null)).form,
    "Enter a comment.",
  );
});

test("encrypts opaque cursors, round-trips, and rejects malformed values", () => {
  const cursor = {
    createdAt: "2026-12-08T16:19:03.123456Z",
    id: "00000000-0000-4000-8000-000000000001",
  };
  const encoded = encodeTimelineCursor(cursor, APPLICATION_ID);

  assert.ok(!encoded.includes(cursor.id));
  assert.ok(!encoded.includes(cursor.createdAt));
  assert.deepEqual(parseTimelineCursor(encoded, APPLICATION_ID), cursor);
  assert.equal(parseTimelineCursor(null, APPLICATION_ID), null);
  assert.equal(
    fieldErrors(() => parseTimelineCursor(encoded, OTHER_APPLICATION_ID)).cursor,
    "The timeline cursor is invalid.",
  );
  assert.equal(
    fieldErrors(() =>
      parseTimelineCursor("not-a-cursor", APPLICATION_ID),
    ).cursor,
    "The timeline cursor is invalid.",
  );

  const tamperedParts = encoded.split(".");
  tamperedParts[2] =
    `${tamperedParts[2][0] === "A" ? "B" : "A"}${tamperedParts[2].slice(1)}`;
  assert.equal(
    fieldErrors(() =>
      parseTimelineCursor(tamperedParts.join("."), APPLICATION_ID),
    ).cursor,
    "The timeline cursor is invalid.",
  );

  const unsupportedParts = encoded.split(".");
  unsupportedParts[0] = "v2";
  assert.equal(
    fieldErrors(() =>
      parseTimelineCursor(unsupportedParts.join("."), APPLICATION_ID),
    ).cursor,
    "The timeline cursor is invalid.",
  );

  assert.equal(
    fieldErrors(() =>
      parseTimelineCursor(
        encodeTimelineCursor(
          {
            createdAt: "2026-02-30T16:19:03.123456Z",
            id: cursor.id,
          },
          APPLICATION_ID,
        ),
        APPLICATION_ID,
      ),
    ).cursor,
    "The timeline cursor is invalid.",
  );
});

test("rejects unknown and repeated timeline query parameters", () => {
  assert.equal(
    fieldErrors(() =>
      parseTimelineCursorSearchParams(
        new URLSearchParams("cursor=a&cursor=b"),
        APPLICATION_ID,
      ),
    ).cursor,
    "The timeline cursor is invalid.",
  );
  assert.equal(
    fieldErrors(() =>
      parseTimelineCursorSearchParams(
        new URLSearchParams("page=2"),
        APPLICATION_ID,
      ),
    ).cursor,
    "The timeline cursor is invalid.",
  );
});
