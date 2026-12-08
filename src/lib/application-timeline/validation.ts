import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";
import { REVIEW_COMMENT_MAX_LENGTH } from "@/lib/reviews/validation";

const APPLICATION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMELINE_CURSOR_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const TIMELINE_CURSOR_MAX_LENGTH = 256;
const TIMELINE_CURSOR_VERSION = "v1";
const TIMELINE_CURSOR_KEY_ENV = "APPLICATION_TIMELINE_CURSOR_ENCRYPTION_KEY";
const TIMELINE_CURSOR_NONCE_BYTES = 12;
const TIMELINE_CURSOR_TAG_BYTES = 16;

export const MAX_TIMELINE_COMMENT_LENGTH = REVIEW_COMMENT_MAX_LENGTH;

export type TimelineCursor = {
  createdAt: string;
  id: string;
};

export class ApplicationTimelineInputValidationError extends Error {
  constructor(readonly fieldErrors: Record<string, string>) {
    super("The application timeline request is invalid.");
    this.name = "ApplicationTimelineInputValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getTimelineCursorKey(): Buffer {
  const encodedKey = process.env[TIMELINE_CURSOR_KEY_ENV];
  if (!encodedKey || !/^[A-Za-z0-9_-]{43}$/.test(encodedKey)) {
    throw new Error(
      `${TIMELINE_CURSOR_KEY_ENV} must be a base64url-encoded 32-byte key.`,
    );
  }

  const key = Buffer.from(encodedKey, "base64url");
  if (key.length !== 32 || key.toString("base64url") !== encodedKey) {
    throw new Error(
      `${TIMELINE_CURSOR_KEY_ENV} must be a base64url-encoded 32-byte key.`,
    );
  }

  return key;
}

function cursorAdditionalData(applicationId: string): Buffer {
  return Buffer.from(
    `${TIMELINE_CURSOR_VERSION}:application-timeline:${applicationId}:createdAt-desc:id-desc`,
    "utf8",
  );
}

function decodeBase64UrlSegment(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }

  const decoded = Buffer.from(value, "base64url");
  return decoded.toString("base64url") === value ? decoded : null;
}

function invalidCursor(): never {
  throw new ApplicationTimelineInputValidationError({
    cursor: "The timeline cursor is invalid.",
  });
}

function isValidCursorPayload(value: unknown): value is TimelineCursor {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 2 ||
    typeof value.createdAt !== "string" ||
    typeof value.id !== "string" ||
    !TIMELINE_CURSOR_TIMESTAMP_PATTERN.test(value.createdAt) ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    new Date(value.createdAt).toISOString().slice(0, 19) !==
      value.createdAt.slice(0, 19) ||
    !APPLICATION_ID_PATTERN.test(value.id)
  ) {
    return false;
  }

  return true;
}

export function parseTimelineComment(value: unknown): string {
  if (!isRecord(value)) {
    throw new ApplicationTimelineInputValidationError({
      form: "Enter a comment.",
    });
  }

  const errors = Object.create(null) as Record<string, string>;
  for (const key of Object.keys(value)) {
    if (key !== "comment") {
      errors[key] = "This field is not accepted.";
    }
  }

  let comment = "";
  if (typeof value.comment !== "string") {
    errors.comment = "Enter a comment as text.";
  } else {
    comment = value.comment.trim();
    if (!comment) {
      errors.comment = "Enter a comment.";
    } else if (comment.length > MAX_TIMELINE_COMMENT_LENGTH) {
      errors.comment = `Use ${MAX_TIMELINE_COMMENT_LENGTH} characters or fewer.`;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new ApplicationTimelineInputValidationError(errors);
  }

  return comment;
}

export function encodeTimelineCursor(
  cursor: TimelineCursor,
  applicationId: string,
): string {
  const nonce = randomBytes(TIMELINE_CURSOR_NONCE_BYTES);
  const cipher = createCipheriv(
    "aes-256-gcm",
    getTimelineCursorKey(),
    nonce,
  );
  cipher.setAAD(cursorAdditionalData(applicationId));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(cursor), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    TIMELINE_CURSOR_VERSION,
    nonce.toString("base64url"),
    ciphertext.toString("base64url"),
    tag.toString("base64url"),
  ].join(".");
}

export function parseTimelineCursor(
  value: string | null,
  applicationId: string,
): TimelineCursor | null {
  if (value === null) {
    return null;
  }

  if (!value || value.length > TIMELINE_CURSOR_MAX_LENGTH) {
    invalidCursor();
  }

  const [version, encodedNonce, encodedCiphertext, encodedTag, ...extra] =
    value.split(".");
  if (
    version !== TIMELINE_CURSOR_VERSION ||
    !encodedNonce ||
    !encodedCiphertext ||
    !encodedTag ||
    extra.length > 0
  ) {
    invalidCursor();
  }

  const nonce = decodeBase64UrlSegment(encodedNonce);
  const ciphertext = decodeBase64UrlSegment(encodedCiphertext);
  const tag = decodeBase64UrlSegment(encodedTag);
  if (
    !nonce ||
    nonce.length !== TIMELINE_CURSOR_NONCE_BYTES ||
    !ciphertext ||
    !tag ||
    tag.length !== TIMELINE_CURSOR_TAG_BYTES
  ) {
    invalidCursor();
  }

  const key = getTimelineCursorKey();
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAAD(cursorAdditionalData(applicationId));
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    const parsed: unknown = JSON.parse(plaintext.toString("utf8"));
    if (!isValidCursorPayload(parsed)) {
      invalidCursor();
    }

    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    invalidCursor();
  }
}

export function parseTimelineCursorSearchParams(
  searchParams: URLSearchParams,
  applicationId: string,
): TimelineCursor | null {
  const keys = Array.from(searchParams.keys());
  const cursors = searchParams.getAll("cursor");
  if (keys.some((key) => key !== "cursor") || cursors.length > 1) {
    throw new ApplicationTimelineInputValidationError({
      cursor: "The timeline cursor is invalid.",
    });
  }

  return parseTimelineCursor(cursors[0] ?? null, applicationId);
}
