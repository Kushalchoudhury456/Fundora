import { isApplicationId } from "@/lib/grant-applications/validation";

const SCORE_FIELDS = [
  "impactScore",
  "feasibilityScore",
  "budgetJustificationScore",
] as const;
const REVIEW_FIELDS = [...SCORE_FIELDS, "comments"] as const;
const REVIEW_COMMENT_MAX_LENGTH = 5_000;
const CONFLICT_REASON_MAX_LENGTH = 2_000;
const NOTIFICATION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReviewField = (typeof REVIEW_FIELDS)[number];
export type ReviewDraftInput = {
  impactScore: number | null;
  feasibilityScore: number | null;
  budgetJustificationScore: number | null;
  comments: string | null;
};
export type ReviewCompletionInput = {
  impactScore: number;
  feasibilityScore: number;
  budgetJustificationScore: number;
  comments: string;
};

export class ReviewInputValidationError extends Error {
  constructor(readonly fieldErrors: Record<string, string>) {
    super("The review request is invalid.");
    this.name = "ReviewInputValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseReviewDraftInput(value: unknown): ReviewDraftInput {
  if (!isRecord(value)) {
    throw new ReviewInputValidationError({
      form: "Enter review details.",
    });
  }

  const errors: Record<string, string> = {};
  for (const key of Object.keys(value)) {
    if (!REVIEW_FIELDS.includes(key as ReviewField)) {
      errors[key] = "This field is not accepted.";
    }
  }

  const scores: Pick<ReviewDraftInput, (typeof SCORE_FIELDS)[number]> = {
    impactScore: null,
    feasibilityScore: null,
    budgetJustificationScore: null,
  };
  for (const field of SCORE_FIELDS) {
    const score = value[field];
    if (score === null) {
      scores[field] = null;
    } else if (
      typeof score === "number" &&
      Number.isInteger(score) &&
      score >= 1 &&
      score <= 5
    ) {
      scores[field] = score;
    } else {
      errors[field] = "Choose a whole-number score from 1 to 5.";
    }
  }

  const rawComments = value.comments;
  let comments: string | null = null;
  if (typeof rawComments === "string") {
    const normalized = rawComments.trim();
    if (normalized.length > REVIEW_COMMENT_MAX_LENGTH) {
      errors.comments = `Use ${REVIEW_COMMENT_MAX_LENGTH} characters or fewer.`;
    } else {
      comments = normalized || null;
    }
  } else if (rawComments !== null) {
    errors.comments = "Enter comments as text.";
  }

  for (const field of REVIEW_FIELDS) {
    if (!(field in value)) {
      errors[field] = "This field is required.";
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new ReviewInputValidationError(errors);
  }

  return { ...scores, comments };
}

export function parseReviewCompletionInput(
  value: unknown,
): ReviewCompletionInput {
  const draft = parseReviewDraftInput(value);
  const errors: Record<string, string> = {};

  for (const field of SCORE_FIELDS) {
    if (draft[field] === null) {
      errors[field] = "A score from 1 to 5 is required to complete the review.";
    }
  }
  if (!draft.comments) {
    errors.comments = "Add comments before completing the review.";
  }

  if (Object.keys(errors).length > 0) {
    throw new ReviewInputValidationError(errors);
  }

  const {
    impactScore,
    feasibilityScore,
    budgetJustificationScore,
  } = draft;
  if (
    impactScore === null ||
    feasibilityScore === null ||
    budgetJustificationScore === null ||
    draft.comments === null
  ) {
    throw new ReviewInputValidationError({
      form: "All scores and nonblank comments are required to complete the review.",
    });
  }

  return {
    impactScore,
    feasibilityScore,
    budgetJustificationScore,
    comments: draft.comments,
  };
}

export function parseConflictDeclarationInput(
  value: unknown,
): { reason: string } {
  if (!isRecord(value) || Object.keys(value).some((key) => key !== "reason")) {
    throw new ReviewInputValidationError({
      form: "Enter a conflict-of-interest reason.",
    });
  }

  if (typeof value.reason !== "string") {
    throw new ReviewInputValidationError({
      reason: "Enter a reason for declaring the conflict.",
    });
  }
  const reason = value.reason.trim();
  if (!reason) {
    throw new ReviewInputValidationError({
      reason: "Enter a reason for declaring the conflict.",
    });
  }
  if (reason.length > CONFLICT_REASON_MAX_LENGTH) {
    throw new ReviewInputValidationError({
      reason: `Use ${CONFLICT_REASON_MAX_LENGTH} characters or fewer.`,
    });
  }
  return { reason };
}

export function isReviewApplicationId(value: string): boolean {
  return isApplicationId(value);
}

export function isNotificationId(value: string): boolean {
  return NOTIFICATION_ID_PATTERN.test(value);
}
