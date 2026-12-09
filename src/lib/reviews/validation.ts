import { ApplicationStatus } from "@/generated/prisma/enums";
import {
  isApplicationId,
  parseInteger,
} from "@/lib/grant-applications/validation";

const SCORE_FIELDS = [
  "impactScore",
  "feasibilityScore",
  "budgetJustificationScore",
] as const;
const REVIEW_FIELDS = [...SCORE_FIELDS, "comments"] as const;
export const REVIEW_COMMENT_MAX_LENGTH = 5_000;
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

const ASSIGNMENT_LIST_QUERY_FIELDS = new Set([
  "page",
  "pageSize",
  "search",
  "fundingRoundId",
  "status",
  "sort",
  "direction",
]);
export const ASSIGNMENT_SORT_FIELDS = [
  "applicationReference",
  "organizationName",
  "dueDate",
  "assignedAt",
  "status",
] as const;
export const ASSIGNMENT_SORT_DIRECTIONS = ["asc", "desc"] as const;
// Only statuses an active assignment can have; the list never shows other applications.
export const ASSIGNMENT_STATUS_FILTERS = [
  ApplicationStatus.ASSIGNED,
  ApplicationStatus.UNDER_REVIEW,
] as const;
export type AssignmentSortField = (typeof ASSIGNMENT_SORT_FIELDS)[number];
export type AssignmentSortDirection = (typeof ASSIGNMENT_SORT_DIRECTIONS)[number];
export type AssignmentStatusFilter = (typeof ASSIGNMENT_STATUS_FILTERS)[number];
// Default order matches the pre-R6 list: soonest due date first.
export const DEFAULT_ASSIGNMENT_SORT_DIRECTIONS: Record<
  AssignmentSortField,
  AssignmentSortDirection
> = {
  dueDate: "asc",
  assignedAt: "desc",
  applicationReference: "asc",
  organizationName: "asc",
  status: "asc",
};

// The reviewer is never part of the query; it always comes from the session.
export type ReviewerAssignmentListQuery = {
  page: number;
  pageSize: number;
  search: string;
  fundingRoundId?: string;
  status?: AssignmentStatusFilter;
  sort: AssignmentSortField;
  direction: AssignmentSortDirection;
};

export function parseReviewerAssignmentListQuery(
  searchParams: URLSearchParams,
): ReviewerAssignmentListQuery {
  const errors: Record<string, string> = {};
  for (const key of searchParams.keys()) {
    if (!ASSIGNMENT_LIST_QUERY_FIELDS.has(key)) {
      errors[key] = "This query parameter is not supported.";
    }
    if (searchParams.getAll(key).length > 1) {
      errors[key] = "Provide this query parameter only once.";
    }
  }

  const page = parseInteger(searchParams.get("page"), 1, "page", 1, 1_000_000, errors);
  const pageSize = parseInteger(searchParams.get("pageSize"), 25, "pageSize", 1, 100, errors);
  const rawSearch = (searchParams.get("search") ?? "").trim();
  let search = rawSearch;
  if (rawSearch.length > 100) {
    errors.search = "Search must be 100 characters or fewer.";
  } else if (rawSearch) {
    const applicationId = rawSearch.replace(/^APP-/i, "");
    if (isReviewApplicationId(applicationId)) {
      search = applicationId.toLowerCase();
    }
  }

  // The GET form submits an empty value for "All"; that means no filter.
  const fundingRoundId = searchParams.get("fundingRoundId") || undefined;
  if (fundingRoundId !== undefined && !isApplicationId(fundingRoundId)) {
    errors.fundingRoundId = "Select a valid funding round.";
  }

  const rawStatus = searchParams.get("status");
  const status =
    rawStatus === null || rawStatus === ""
      ? undefined
      : ASSIGNMENT_STATUS_FILTERS.find((candidate) => candidate === rawStatus);
  if (rawStatus !== null && rawStatus !== "" && !status) {
    errors.status = "Select a valid application status.";
  }

  const rawSort = searchParams.get("sort");
  const sort =
    rawSort === null
      ? ("dueDate" as const)
      : ASSIGNMENT_SORT_FIELDS.find((candidate) => candidate === rawSort);
  if (!sort) {
    errors.sort = "Select a valid sort field.";
  }

  const rawDirection = searchParams.get("direction");
  const direction =
    rawDirection === null
      ? undefined
      : ASSIGNMENT_SORT_DIRECTIONS.find((candidate) => candidate === rawDirection);
  if (rawDirection !== null && !direction) {
    errors.direction = "Select ascending or descending order.";
  }

  if (Object.keys(errors).length > 0 || !sort) {
    throw new ReviewInputValidationError(errors);
  }

  return {
    page,
    pageSize,
    search,
    fundingRoundId,
    status,
    sort,
    direction: direction ?? DEFAULT_ASSIGNMENT_SORT_DIRECTIONS[sort],
  };
}

export function isReviewApplicationId(value: string): boolean {
  return isApplicationId(value);
}

export function isNotificationId(value: string): boolean {
  return NOTIFICATION_ID_PATTERN.test(value);
}
