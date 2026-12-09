import {
  ApplicationStatus,
  DecisionOutcome,
} from "@/generated/prisma/enums";

const APPLICATION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const MONEY_PATTERN = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const DECISION_RATIONALE_MAX_LENGTH = 2000;
const APPLICATION_FIELDS = [
  "organizationName",
  "contactEmail",
  "amountRequested",
  "submissionDate",
  "fundingRoundId",
] as const;
const LIST_QUERY_FIELDS = new Set([
  "page",
  "pageSize",
  "search",
  "fundingRoundId",
  "status",
  "programOfficerId",
  "overdue",
  "view",
  "sort",
  "direction",
]);
export const APPLICATION_SORT_FIELDS = [
  "createdAt",
  "submissionDate",
  "amountRequested",
  "organizationName",
  "status",
] as const;
export const SORT_DIRECTIONS = ["asc", "desc"] as const;
export type ApplicationSortField = (typeof APPLICATION_SORT_FIELDS)[number];
export type SortDirection = (typeof SORT_DIRECTIONS)[number];
export const DEFAULT_APPLICATION_SORT: ApplicationSortField = "createdAt";
// Used when `sort` is chosen without `direction`; createdAt keeps the original newest-first order.
export const DEFAULT_SORT_DIRECTIONS: Record<ApplicationSortField, SortDirection> = {
  createdAt: "desc",
  submissionDate: "desc",
  amountRequested: "desc",
  organizationName: "asc",
  status: "asc",
};

export type ApplicationField =
  (typeof APPLICATION_FIELDS)[number];

export type ApplicationInput = {
  organizationName: string;
  contactEmail: string;
  amountRequested: string;
  submissionDate: string;
  fundingRoundId: string;
};

export type ApplicationPatch = Partial<ApplicationInput>;

export type ApplicationStatusTransitionInput =
  | { status: typeof ApplicationStatus.UNDER_REVIEW }
  | {
      status: typeof ApplicationStatus.DECIDED;
      decisionOutcome: DecisionOutcome;
      decisionRationale: string | null;
    };

export type ApplicationListQuery = {
  page: number;
  pageSize: number;
  search: string;
  fundingRoundId?: string;
  status?: ApplicationStatus;
  programOfficerId?: string;
  overdue: boolean;
  view: "active" | "archived";
  sort: ApplicationSortField;
  direction: SortDirection;
};

export class InputValidationError extends Error {
  constructor(
    readonly fieldErrors: Record<string, string>,
  ) {
    super("The application request is invalid.");
    this.name = "InputValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateFields(
  value: unknown,
  partial: boolean,
): ApplicationInput | ApplicationPatch {
  const errors: Record<string, string> = {};
  if (!isRecord(value)) {
    throw new InputValidationError({ form: "Enter application details." });
  }

  for (const key of Object.keys(value)) {
    if (!APPLICATION_FIELDS.includes(key as ApplicationField)) {
      errors[key] = "This field is not accepted.";
    }
  }

  const result: ApplicationPatch = {};
  const required = (field: ApplicationField): boolean => {
    if (value[field] === undefined && partial) {
      return false;
    }
    if (typeof value[field] !== "string") {
      errors[field] = "This field is required.";
      return false;
    }
    return true;
  };

  if (required("organizationName")) {
    const organizationName = (value.organizationName as string)
      .trim()
      .replace(/\s+/g, " ");
    if (!organizationName) {
      errors.organizationName = "Enter an organization name.";
    } else if (organizationName.length > 200) {
      errors.organizationName = "Use 200 characters or fewer.";
    } else {
      result.organizationName = organizationName;
    }
  }

  if (required("contactEmail")) {
    const contactEmail = (value.contactEmail as string).trim().toLowerCase();
    if (
      contactEmail.length > 320 ||
      !EMAIL_PATTERN.test(contactEmail)
    ) {
      errors.contactEmail = "Enter a valid contact email address.";
    } else {
      result.contactEmail = contactEmail;
    }
  }

  if (required("amountRequested")) {
    const amountRequested = (value.amountRequested as string).trim();
    if (!MONEY_PATTERN.test(amountRequested)) {
      errors.amountRequested =
        "Enter an amount with up to 10 whole digits and 2 decimal places.";
    } else if (/^0(?:\.0{1,2})?$/.test(amountRequested)) {
      errors.amountRequested = "Requested funding must be greater than zero.";
    } else {
      result.amountRequested = amountRequested;
    }
  }

  if (required("submissionDate")) {
    const submissionDate = (value.submissionDate as string).trim();
    if (!DATE_PATTERN.test(submissionDate)) {
      errors.submissionDate = "Enter a valid submission date.";
    } else {
      const parsed = new Date(`${submissionDate}T00:00:00.000Z`);
      if (
        Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== submissionDate
      ) {
        errors.submissionDate = "Enter a valid submission date.";
      } else {
        result.submissionDate = submissionDate;
      }
    }
  }

  if (required("fundingRoundId")) {
    const fundingRoundId = (value.fundingRoundId as string).trim();
    if (!APPLICATION_ID_PATTERN.test(fundingRoundId)) {
      errors.fundingRoundId = "Select a valid funding round.";
    } else {
      result.fundingRoundId = fundingRoundId;
    }
  }

  if (partial && Object.keys(value).length === 0) {
    errors.form = "Change at least one application field.";
  }
  if (Object.keys(errors).length > 0) {
    throw new InputValidationError(errors);
  }

  return result;
}

export function parseCreateApplicationInput(value: unknown): ApplicationInput {
  return validateFields(value, false) as ApplicationInput;
}

export function parseApplicationPatch(value: unknown): ApplicationPatch {
  return validateFields(value, true);
}

export function parseApplicationStatusTransition(
  value: unknown,
): ApplicationStatusTransitionInput {
  const errors: Record<string, string> = {};
  if (!isRecord(value)) {
    throw new InputValidationError({ form: "Enter a valid status transition." });
  }

  const allowedFields =
    value.status === ApplicationStatus.DECIDED
      ? new Set(["status", "decisionOutcome", "decisionRationale"])
      : new Set(["status"]);
  for (const key of Object.keys(value)) {
    if (!allowedFields.has(key)) {
      errors[key] = "This field is not accepted.";
    }
  }

  if (value.status === ApplicationStatus.UNDER_REVIEW) {
    if (Object.keys(errors).length > 0) {
      throw new InputValidationError(errors);
    }
    return { status: ApplicationStatus.UNDER_REVIEW };
  }

  if (value.status !== ApplicationStatus.DECIDED) {
    errors.status = "Select the next valid application status.";
  }

  const outcome = value.decisionOutcome;
  if (
    outcome !== DecisionOutcome.FUNDED &&
    outcome !== DecisionOutcome.REJECTED
  ) {
    errors.decisionOutcome = "Choose Funded or Rejected.";
  }

  let decisionRationale: string | null = null;
  if (value.decisionRationale !== undefined) {
    if (typeof value.decisionRationale !== "string") {
      errors.decisionRationale = "Enter a valid decision rationale.";
    } else {
      const rationale = value.decisionRationale.trim();
      if (rationale.length > DECISION_RATIONALE_MAX_LENGTH) {
        errors.decisionRationale = `Use ${DECISION_RATIONALE_MAX_LENGTH} characters or fewer.`;
      } else {
        decisionRationale = rationale || null;
      }
    }
  }

  if (
    Object.keys(errors).length > 0 ||
    (outcome !== DecisionOutcome.FUNDED &&
      outcome !== DecisionOutcome.REJECTED)
  ) {
    throw new InputValidationError(errors);
  }

  return {
    status: ApplicationStatus.DECIDED,
    decisionOutcome: outcome,
    decisionRationale,
  };
}

export function parseInteger(
  raw: string | null,
  fallback: number,
  field: string,
  minimum: number,
  maximum: number,
  errors: Record<string, string>,
): number {
  if (raw === null) {
    return fallback;
  }
  if (!/^[1-9]\d*$/.test(raw)) {
    errors[field] = "Enter a valid positive whole number.";
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    errors[field] = `Enter a number from ${minimum} to ${maximum}.`;
    return fallback;
  }
  return parsed;
}

export function parseApplicationListQuery(
  searchParams: URLSearchParams,
): ApplicationListQuery {
  const errors: Record<string, string> = {};
  for (const key of searchParams.keys()) {
    if (!LIST_QUERY_FIELDS.has(key)) {
      errors[key] = "This query parameter is not supported.";
    }
    if (searchParams.getAll(key).length > 1) {
      errors[key] = "Provide this query parameter only once.";
    }
  }

  const page = parseInteger(
    searchParams.get("page"),
    1,
    "page",
    1,
    1_000_000,
    errors,
  );
  const pageSize = parseInteger(
    searchParams.get("pageSize"),
    25,
    "pageSize",
    1,
    100,
    errors,
  );
  const search = (searchParams.get("search") ?? "").trim();
  if (search.length > 100) {
    errors.search = "Search must be 100 characters or fewer.";
  }

  const fundingRoundId = searchParams.get("fundingRoundId") || undefined;
  if (
    fundingRoundId !== undefined &&
    !APPLICATION_ID_PATTERN.test(fundingRoundId)
  ) {
    errors.fundingRoundId = "Select a valid funding round.";
  }

  const rawStatus = searchParams.get("status");
  const status = rawStatus
    ? Object.values(ApplicationStatus).find((candidate) => candidate === rawStatus)
    : undefined;
  if (rawStatus && !status) {
    errors.status = "Select a valid application status.";
  }

  const rawProgramOfficerId = searchParams.get("programOfficerId");
  const programOfficerId = rawProgramOfficerId || undefined;
  if (
    programOfficerId !== undefined &&
    !APPLICATION_ID_PATTERN.test(programOfficerId)
  ) {
    errors.programOfficerId = "Select a valid Program Officer.";
  }

  const rawOverdue = searchParams.get("overdue");
  const overdue = rawOverdue === "true";
  if (
    rawOverdue !== null &&
    rawOverdue !== "" &&
    rawOverdue !== "true" &&
    rawOverdue !== "false"
  ) {
    errors.overdue = "Select whether to show overdue reviews.";
  }

  const rawView = searchParams.get("view") ?? "active";
  if (rawView !== "active" && rawView !== "archived") {
    errors.view = "Select active or archived applications.";
  }

  const rawSort = searchParams.get("sort");
  const sort =
    rawSort === null
      ? DEFAULT_APPLICATION_SORT
      : APPLICATION_SORT_FIELDS.find((candidate) => candidate === rawSort);
  if (!sort) {
    errors.sort = "Select a valid sort field.";
  }

  const rawDirection = searchParams.get("direction");
  const direction =
    rawDirection === null
      ? undefined
      : SORT_DIRECTIONS.find((candidate) => candidate === rawDirection);
  if (rawDirection !== null && !direction) {
    errors.direction = "Select ascending or descending order.";
  }

  if (Object.keys(errors).length > 0) {
    throw new InputValidationError(errors);
  }

  const view: ApplicationListQuery["view"] =
    rawView === "archived" ? "archived" : "active";
  const resolvedSort = sort as ApplicationSortField;

  return {
    page,
    pageSize,
    search,
    fundingRoundId,
    status,
    programOfficerId,
    overdue,
    view,
    sort: resolvedSort,
    direction: direction ?? DEFAULT_SORT_DIRECTIONS[resolvedSort],
  };
}

export function isApplicationId(value: string): boolean {
  return APPLICATION_ID_PATTERN.test(value);
}
