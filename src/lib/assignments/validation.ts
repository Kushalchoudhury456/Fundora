import { isApplicationId } from "@/lib/grant-applications/validation";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ASSIGNMENT_FIELDS = ["reviewerId", "dueDate"] as const;
const DUE_DATE_FIELDS = ["dueDate"] as const;

export type CreateAssignmentInput = {
  reviewerId: string;
  dueDate: string;
};

export type UpdateAssignmentDueDateInput = {
  dueDate: string;
};

export class AssignmentInputValidationError extends Error {
  constructor(readonly fieldErrors: Record<string, string>) {
    super("The assignment request is invalid.");
    this.name = "AssignmentInputValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDueDate(value: unknown): string | null {
  const dueDate = typeof value === "string" ? value.trim() : "";
  if (!DATE_PATTERN.test(dueDate)) {
    return null;
  }

  const parsedDate = new Date(`${dueDate}T00:00:00.000Z`);
  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== dueDate
  ) {
    return null;
  }
  return dueDate;
}

function futureDueDateError(value: unknown, now: Date): string | null {
  const dueDate = parseDueDate(value);
  if (dueDate === null) {
    return "Enter a valid due date.";
  }
  if (dueDate <= now.toISOString().slice(0, 10)) {
    return "Choose a due date in the future.";
  }
  return null;
}

export function assertAssignmentIdentifier(
  value: string,
  field: string,
): void {
  if (!isApplicationId(value)) {
    throw new AssignmentInputValidationError({
      [field]: "Enter a valid identifier.",
    });
  }
}

export function parseCreateAssignmentInput(
  value: unknown,
  now: Date = new Date(),
): CreateAssignmentInput {
  if (!isRecord(value)) {
    throw new AssignmentInputValidationError({
      form: "Enter assignment details.",
    });
  }

  const errors: Record<string, string> = {};
  for (const key of Object.keys(value)) {
    if (!ASSIGNMENT_FIELDS.includes(key as (typeof ASSIGNMENT_FIELDS)[number])) {
      errors[key] = "This field is not accepted.";
    }
  }

  const rawReviewerId = value.reviewerId;
  const reviewerId =
    typeof rawReviewerId === "string" ? rawReviewerId.trim() : "";
  if (!UUID_PATTERN.test(reviewerId)) {
    errors.reviewerId = "Select a valid reviewer.";
  }

  const rawDueDate = value.dueDate;
  const dueDate = typeof rawDueDate === "string" ? rawDueDate.trim() : "";
  const dueDateError = futureDueDateError(rawDueDate, now);
  if (dueDateError) {
    errors.dueDate = dueDateError;
  }

  for (const field of ASSIGNMENT_FIELDS) {
    if (!(field in value)) {
      errors[field] = "This field is required.";
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new AssignmentInputValidationError(errors);
  }

  return { reviewerId, dueDate };
}

export function parseUpdateAssignmentDueDateInput(
  value: unknown,
): UpdateAssignmentDueDateInput {
  if (!isRecord(value)) {
    throw new AssignmentInputValidationError({
      form: "Enter a due date.",
    });
  }

  const errors: Record<string, string> = {};
  for (const key of Object.keys(value)) {
    if (!DUE_DATE_FIELDS.includes(key as (typeof DUE_DATE_FIELDS)[number])) {
      errors[key] = "This field is not accepted.";
    }
  }

  const rawDueDate = value.dueDate;
  const dueDate = parseDueDate(rawDueDate);
  if (dueDate === null) {
    errors.dueDate = "Enter a valid due date.";
  }
  if (!("dueDate" in value)) {
    errors.dueDate = "This field is required.";
  }

  if (dueDate === null || Object.keys(errors).length > 0) {
    throw new AssignmentInputValidationError(errors);
  }

  return { dueDate };
}
