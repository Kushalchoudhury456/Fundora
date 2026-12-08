import { AssignmentInputValidationError } from "./validation";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const BULK_ASSIGNMENT_FIELDS = [
  "fundingRoundId",
  "reviewerIds",
  "dueDate",
] as const;

export const MAX_BULK_ASSIGNMENT_REVIEWERS = 5;

export interface BulkAssignmentInput {
  fundingRoundId: string;
  reviewerIds: string[];
  dueDate: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Mirrors the single-assignment convention: a UTC calendar date strictly after today.
function futureDueDateError(value: unknown, now: Date): string | null {
  const dueDate = typeof value === "string" ? value.trim() : "";
  if (!DATE_PATTERN.test(dueDate)) {
    return "Enter a valid due date.";
  }

  const parsedDate = new Date(`${dueDate}T00:00:00.000Z`);
  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== dueDate
  ) {
    return "Enter a valid due date.";
  }
  if (dueDate <= now.toISOString().slice(0, 10)) {
    return "Choose a due date in the future.";
  }
  return null;
}

function reviewerIdsResult(value: unknown): {
  reviewerIds: string[];
  error: string | null;
} {
  if (!Array.isArray(value)) {
    return { reviewerIds: [], error: "Select reviewers as a list." };
  }
  if (value.length === 0) {
    return { reviewerIds: [], error: "Select at least one reviewer." };
  }
  if (value.length > MAX_BULK_ASSIGNMENT_REVIEWERS) {
    return {
      reviewerIds: [],
      error: `Select no more than ${MAX_BULK_ASSIGNMENT_REVIEWERS} reviewers.`,
    };
  }

  const reviewerIds: string[] = [];
  for (const entry of value) {
    const reviewerId = typeof entry === "string" ? entry.trim() : "";
    if (!UUID_PATTERN.test(reviewerId)) {
      return { reviewerIds: [], error: "Select valid reviewers." };
    }
    reviewerIds.push(reviewerId.toLowerCase());
  }
  if (new Set(reviewerIds).size !== reviewerIds.length) {
    return { reviewerIds: [], error: "Select each reviewer only once." };
  }
  return { reviewerIds, error: null };
}

export function parseBulkAssignmentInput(
  value: unknown,
  now: Date = new Date(),
): BulkAssignmentInput {
  if (!isRecord(value)) {
    throw new AssignmentInputValidationError({
      form: "Enter bulk assignment details.",
    });
  }

  const errors = Object.create(null) as Record<string, string>;
  for (const key of Object.keys(value)) {
    if (
      !BULK_ASSIGNMENT_FIELDS.includes(
        key as (typeof BULK_ASSIGNMENT_FIELDS)[number],
      )
    ) {
      errors[key] = "This field is not accepted.";
    }
  }

  const rawFundingRoundId = value.fundingRoundId;
  const fundingRoundId =
    typeof rawFundingRoundId === "string" ? rawFundingRoundId.trim() : "";
  if (!UUID_PATTERN.test(fundingRoundId)) {
    errors.fundingRoundId = "Select a valid funding round.";
  }

  const reviewers = reviewerIdsResult(value.reviewerIds);
  if (reviewers.error) {
    errors.reviewerIds = reviewers.error;
  }

  const rawDueDate = value.dueDate;
  const dueDateError = futureDueDateError(rawDueDate, now);
  if (dueDateError) {
    errors.dueDate = dueDateError;
  }

  for (const field of BULK_ASSIGNMENT_FIELDS) {
    if (!(field in value)) {
      errors[field] = "This field is required.";
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new AssignmentInputValidationError(errors);
  }

  return {
    fundingRoundId: fundingRoundId.toLowerCase(),
    reviewerIds: reviewers.reviewerIds,
    dueDate: (rawDueDate as string).trim(),
  };
}
