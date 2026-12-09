import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ReviewStatus,
  UserRole,
} from "@/generated/prisma/enums";
import {
  ForbiddenError,
  UnauthenticatedError,
  type AuthenticatedUser,
} from "@/lib/auth/authorization";
import {
  createReviewHandlers,
  type ReviewHandlerService,
} from "./handlers";
import {
  ReviewAlreadyCompletedError,
  ReviewExportProgramOfficerRequiredError,
  ReviewExportTooLargeError,
  DuplicateConflictDeclarationError,
  type CompletedReviewExportRow,
  type CompletedReviewForReviewer,
  type ProgramOfficerNotification,
  type ReviewRecord,
  type ReviewerReview,
} from "./service";
import type {
  ReviewDraftInput,
  ReviewerAssignmentListQuery,
} from "./validation";

const reviewer: AuthenticatedUser = {
  id: "00000000-0000-4000-8000-000000000010",
  email: "reviewer@fundora.test",
  displayName: "Reviewer One",
  role: UserRole.REVIEWER,
};
const officer: AuthenticatedUser = {
  id: "00000000-0000-4000-8000-000000000020",
  email: "officer@fundora.test",
  displayName: "Program Officer",
  role: UserRole.PROGRAM_OFFICER,
};
const applicationId = "00000000-0000-4000-8000-000000000030";
const notificationId = "00000000-0000-4000-8000-000000000040";

const review: ReviewRecord = {
  id: "00000000-0000-4000-8000-000000000050",
  applicationId,
  reviewerId: reviewer.id,
  impactScore: null,
  feasibilityScore: null,
  budgetJustificationScore: null,
  comments: null,
  status: ReviewStatus.DRAFT,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  completedAt: null,
};
const reviewerReview: ReviewerReview = {
  id: review.id,
  applicationId: review.applicationId,
  impactScore: review.impactScore,
  feasibilityScore: review.feasibilityScore,
  budgetJustificationScore: review.budgetJustificationScore,
  comments: review.comments,
  status: review.status,
  createdAt: review.createdAt,
  updatedAt: review.updatedAt,
  completedAt: review.completedAt,
};

const notification: ProgramOfficerNotification = {
  id: notificationId,
  applicationId,
  message: "A reviewer declared a conflict of interest for this application.",
  createdAt: "2026-12-07T10:00:00.000Z",
  readAt: null,
  application: { organizationName: "Evergreen Foundation" },
};

function request(
  path: string,
  method: string,
  body?: string,
  origin = "http://fundora.test",
): Request {
  const headers = new Headers({ origin });
  if (body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new Request(`http://fundora.test${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body }),
  });
}

function makeHandlers(options: {
  reviewerAuthError?: "unauthenticated" | "forbidden";
  officerAuthError?: "unauthenticated" | "forbidden";
  user?: AuthenticatedUser;
  serviceOverrides?: Partial<ReviewHandlerService>;
} = {}) {
  const calls: {
    listReviewerId?: string;
    listQuery?: ReviewerAssignmentListQuery;
    saveReviewerId?: string;
    saveApplicationId?: string;
    saveInput?: ReviewDraftInput;
    completeReviewerId?: string;
    conflictReviewerId?: string;
    conflictApplicationId?: string;
    notificationOwnerId?: string;
    markedNotificationId?: string;
    exportCalls: Array<{ officerId: string; fundingRoundId?: string }>;
  } = { exportCalls: [] };
  const service: ReviewHandlerService = {
    async listReviewerAssignments(id, query) {
      calls.listReviewerId = id;
      calls.listQuery = query;
      return { assignments: [], total: 0, fundingRounds: [] };
    },
    async getReviewerAssignment() {
      return null;
    },
    async listReviewerCompletedReviews() {
      return [];
    },
    async saveDraft(id, idApplication, input) {
      calls.saveReviewerId = id;
      calls.saveApplicationId = idApplication;
      calls.saveInput = input;
      return { ...reviewerReview, applicationId: idApplication };
    },
    async completeReview(id, idApplication) {
      calls.completeReviewerId = id;
      return {
        ...reviewerReview,
        applicationId: idApplication,
        status: ReviewStatus.COMPLETED,
        impactScore: 4,
        feasibilityScore: 3,
        budgetJustificationScore: 5,
        comments: "Completed.",
        completedAt: "2026-12-07T10:00:00.000Z",
      };
    },
    async declareConflict(id, idApplication) {
      calls.conflictReviewerId = id;
      calls.conflictApplicationId = idApplication;
      return {
        conflictDeclarationId: "conflict-1",
        assignmentRemoved: true,
      };
    },
    async listOwnedApplicationCompletedReviews() {
      return [];
    },
    async listProgramOfficerNotifications(id) {
      calls.notificationOwnerId = id;
      return [notification];
    },
    async markProgramOfficerNotificationRead(id) {
      calls.markedNotificationId = id;
      return id === notificationId ? notification : null;
    },
    async exportCompletedReviews(id, fundingRoundId) {
      calls.exportCalls.push({ officerId: id, fundingRoundId });
      return [];
    },
    ...options.serviceOverrides,
  };
  const handlers = createReviewHandlers({
    async requireReviewer() {
      if (options.reviewerAuthError === "unauthenticated") {
        throw new UnauthenticatedError();
      }
      if (options.reviewerAuthError === "forbidden") {
        throw new ForbiddenError();
      }
      return options.user ?? reviewer;
    },
    async requireProgramOfficer() {
      if (options.officerAuthError === "unauthenticated") {
        throw new UnauthenticatedError();
      }
      if (options.officerAuthError === "forbidden") {
        throw new ForbiddenError();
      }
      return options.user ?? officer;
    },
    service,
    now: () => new Date("2026-12-08T23:59:59.000Z"),
  });
  return { handlers, calls };
}

const validDraft = JSON.stringify({
  impactScore: 4,
  feasibilityScore: null,
  budgetJustificationScore: null,
  comments: "Partial notes.",
});
const validCompletion = JSON.stringify({
  impactScore: 4,
  feasibilityScore: 3,
  budgetJustificationScore: 5,
  comments: "A complete evaluation.",
});

test("assignment list uses the session reviewer, parsed query, and pagination body", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.listAssignments(
    request(
      "/api/reviewer/assignments?search=APP-00000000-0000-4000-8000-000000000030&sort=applicationReference&direction=desc&page=2&pageSize=10",
      "GET",
    ),
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(calls.listReviewerId, reviewer.id);
  assert.equal(calls.listQuery?.search, applicationId);
  assert.equal(calls.listQuery?.sort, "applicationReference");
  assert.equal(calls.listQuery?.direction, "desc");
  assert.doesNotMatch(JSON.stringify(body), /organizationName|contactEmail|ownerId|reviewerId/);
  assert.deepEqual(body.pagination, {
    page: 2,
    pageSize: 10,
    total: 0,
    totalPages: 1,
  });
});

test("reviewer search accepts identity terms for the server to scope by round mode", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.listAssignments(
    request("/api/reviewer/assignments?search=Evergreen+Foundation", "GET"),
  );
  const body = JSON.stringify(await response.json());

  assert.equal(response.status, 200);
  assert.equal(calls.listQuery?.search, "Evergreen Foundation");
  assert.doesNotMatch(body, /Evergreen Foundation|grants@example\.test/);
});

test("assignment list accepts empty filter values submitted by the GET form", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.listAssignments(
    request("/api/reviewer/assignments?search=&fundingRoundId=&status=&sort=dueDate&direction=asc", "GET"),
  );

  assert.equal(response.status, 200);
  assert.equal(calls.listReviewerId, reviewer.id);
  assert.equal(calls.listQuery?.fundingRoundId, undefined);
  assert.equal(calls.listQuery?.status, undefined);
});

test("assignment list rejects client reviewer ids, repeated and invalid parameters", async () => {
  for (const query of [
    `reviewerId=${reviewer.id}`,
    "sort=dueDate&sort=status",
    "sort=bogus",
    "status=SUBMITTED",
    "pageSize=1000",
  ]) {
    const { handlers, calls } = makeHandlers();
    const response = await handlers.listAssignments(
      request(`/api/reviewer/assignments?${query}`, "GET"),
    );
    assert.equal(response.status, 400, query);
    assert.equal(calls.listReviewerId, undefined, query);
  }
});

test("completed-review API returns only the reviewer's identity-masked DTO", async () => {
  const completedReview: CompletedReviewForReviewer = {
    ...reviewerReview,
    status: ReviewStatus.COMPLETED,
    impactScore: 4,
    feasibilityScore: 3,
    budgetJustificationScore: 5,
    comments: "[redacted] can be reached at [redacted].",
    completedAt: "2026-12-07T10:00:00.000Z",
    application: {
      id: applicationId,
      reference: `APP-${applicationId.toUpperCase()}`,
      archivedAt: null,
      fundingRound: {
        id: "00000000-0000-4000-8000-000000000060",
        name: "Spring Round",
      },
    },
  };
  const { handlers } = makeHandlers({
    serviceOverrides: {
      async listReviewerCompletedReviews() {
        return [completedReview];
      },
    },
  });

  const response = await handlers.listCompletedReviews();
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body, { reviews: [completedReview] });
  assert.doesNotMatch(
    JSON.stringify(body),
    /Evergreen Foundation|grants@example\.test|reviewerId|reviewer@fundora\.test|ownerId|authorDisplayName/,
  );
});

test("requires authentication and reviewer role on review endpoints", async () => {
  const unauthenticated = makeHandlers({ reviewerAuthError: "unauthenticated" });
  const unauthenticatedResponse = await unauthenticated.handlers.listAssignments(
    request("/api/reviewer/assignments", "GET"),
  );
  const wrongRole = makeHandlers({ reviewerAuthError: "forbidden" });
  const forbiddenResponse = await wrongRole.handlers.listAssignments(
    request("/api/reviewer/assignments", "GET"),
  );

  assert.equal(unauthenticatedResponse.status, 401);
  assert.equal(forbiddenResponse.status, 403);
});

test("requires Program Officer role for notification access", async () => {
  const unauthenticated = makeHandlers({ officerAuthError: "unauthenticated" });
  const wrongRole = makeHandlers({ officerAuthError: "forbidden" });

  assert.equal(
    (await unauthenticated.handlers.listNotifications()).status,
    401,
  );
  assert.equal((await wrongRole.handlers.listNotifications()).status, 403);
});

test("returns 404 for an unassigned application and malformed route identifiers", async () => {
  const { handlers } = makeHandlers();
  const context = {
    params: Promise.resolve({ applicationId }),
  };
  const unassigned = await handlers.getAssignment(
    request(`/api/reviewer/assignments/${applicationId}`, "GET"),
    context,
  );
  const malformed = await handlers.getAssignment(
    request("/api/reviewer/assignments/not-an-id", "GET"),
    { params: Promise.resolve({ applicationId: "not-an-id" }) },
  );

  assert.equal(unassigned.status, 404);
  assert.equal(malformed.status, 400);
});

test("saves a draft using the session reviewer and rejects client reviewer IDs", async () => {
  const { handlers, calls } = makeHandlers();
  const context = { params: Promise.resolve({ applicationId }) };
  const saved = await handlers.saveDraft(
    request(`/api/reviewer/assignments/${applicationId}/review`, "PUT", validDraft),
    context,
  );
  const invalid = await handlers.saveDraft(
    request(
      `/api/reviewer/assignments/${applicationId}/review`,
      "PUT",
      JSON.stringify({
        impactScore: null,
        feasibilityScore: null,
        budgetJustificationScore: null,
        comments: null,
        reviewerId: "attacker-controlled",
      }),
    ),
    context,
  );

  assert.equal(saved.status, 200);
  assert.equal(calls.saveReviewerId, reviewer.id);
  assert.equal(calls.saveApplicationId, applicationId);
  assert.equal(calls.saveInput?.impactScore, 4);
  const body = JSON.stringify(await saved.json());
  assert.doesNotMatch(body, /reviewerId|reviewer@fundora\.test|organizationName|contactEmail|ownerId/);
  assert.equal(invalid.status, 400);
});

test("rejects cross-origin, malformed, and oversized review mutations", async () => {
  const { handlers } = makeHandlers();
  const context = { params: Promise.resolve({ applicationId }) };
  const path = `/api/reviewer/assignments/${applicationId}/review`;
  const crossOrigin = await handlers.saveDraft(
    request(path, "PUT", validDraft, "https://attacker.example"),
    context,
  );
  const malformed = await handlers.saveDraft(
    request(path, "PUT", "{"),
    context,
  );
  const oversized = await handlers.saveDraft(
    request(path, "PUT", "x".repeat(25 * 1024)),
    context,
  );

  assert.equal(crossOrigin.status, 403);
  assert.equal(malformed.status, 400);
  assert.equal(oversized.status, 413);
});

test("validates completion and maps completed-review attempts to conflict", async () => {
  const { handlers } = makeHandlers({
    serviceOverrides: {
      async completeReview() {
        throw new ReviewAlreadyCompletedError();
      },
    },
  });
  const context = { params: Promise.resolve({ applicationId }) };
  const invalid = await handlers.completeReview(
    request(
      `/api/reviewer/assignments/${applicationId}/review/complete`,
      "POST",
      JSON.stringify({
        impactScore: 4,
        feasibilityScore: null,
        budgetJustificationScore: 3,
        comments: " ",
      }),
    ),
    context,
  );
  const completed = await handlers.completeReview(
    request(
      `/api/reviewer/assignments/${applicationId}/review/complete`,
      "POST",
      validCompletion,
    ),
    context,
  );

  assert.equal(invalid.status, 400);
  assert.equal(completed.status, 409);
});

test("rejects duplicate conflicts and returns a sanitized success response", async () => {
  const duplicate = makeHandlers({
    serviceOverrides: {
      async declareConflict() {
        throw new DuplicateConflictDeclarationError();
      },
    },
  });
  const success = makeHandlers();
  const context = { params: Promise.resolve({ applicationId }) };
  const path = `/api/reviewer/assignments/${applicationId}/conflict`;
  const duplicateResponse = await duplicate.handlers.declareConflict(
    request(path, "POST", JSON.stringify({ reason: "Prior relationship." })),
    context,
  );
  const response = await success.handlers.declareConflict(
    request(path, "POST", JSON.stringify({ reason: "Prior relationship." })),
    context,
  );
  const body = await response.text();

  assert.equal(duplicateResponse.status, 409);
  assert.equal(response.status, 201);
  assert.equal(success.calls.conflictReviewerId, reviewer.id);
  assert.equal(success.calls.conflictApplicationId, applicationId);
  assert.doesNotMatch(body, /Prior relationship/);
});

test("scopes notification reads and updates to the authenticated Program Officer", async () => {
  const { handlers, calls } = makeHandlers();
  const listResponse = await handlers.listNotifications();
  const path = `/api/program-officer/notifications/${notificationId}`;
  const foreign = await handlers.markNotificationRead(
    request(path, "PATCH", JSON.stringify({ read: true })),
    {
      params: Promise.resolve({
        notificationId: "00000000-0000-4000-8000-000000000099",
      }),
    },
  );
  const readResponse = await handlers.markNotificationRead(
    request(path, "PATCH", JSON.stringify({ read: true })),
    { params: Promise.resolve({ notificationId }) },
  );
  const readBody = await readResponse.json();

  assert.equal(listResponse.status, 200);
  assert.equal(calls.notificationOwnerId, officer.id);
  assert.equal(readResponse.status, 200);
  assert.equal(foreign.status, 404);
  assert.equal(calls.markedNotificationId, notificationId);
  assert.equal(
    typeof readBody === "object" &&
      readBody !== null &&
      "notification" in readBody,
    true,
  );
});

const exportRow: CompletedReviewExportRow = {
  applicationId,
  organizationName: "Evergreen, \"Foundation\"",
  fundingRoundName: "2026-Q4-Education",
  reviewerName: "Ethan Chen",
  impactScore: 4,
  feasibilityScore: 3,
  budgetJustificationScore: 5,
  comments: "=HYPERLINK(\"x\")\nSecond line",
  completedAt: "2026-12-07T16:00:00+05:30",
};
const exportPath = "/api/program-officer/completed-reviews/export";
const exportServiceWith = (rows: CompletedReviewExportRow[]) => ({
  async exportCompletedReviews() {
    return rows;
  },
});

test("export rejects unauthenticated, wrong-role and inactive Program Officers", async () => {
  const anonymous = makeHandlers({ officerAuthError: "unauthenticated" });
  assert.equal(
    (await anonymous.handlers.exportCompletedReviews(request(exportPath, "GET"))).status,
    401,
  );
  const wrongRole = makeHandlers({ officerAuthError: "forbidden" });
  assert.equal(
    (await wrongRole.handlers.exportCompletedReviews(request(exportPath, "GET"))).status,
    403,
  );
  const inactive = makeHandlers({
    serviceOverrides: {
      async exportCompletedReviews() {
        throw new ReviewExportProgramOfficerRequiredError();
      },
    },
  });
  assert.equal(
    (await inactive.handlers.exportCompletedReviews(request(exportPath, "GET"))).status,
    403,
  );
  assert.equal(anonymous.calls.exportCalls.length, 0);
  assert.equal(wrongRole.calls.exportCalls.length, 0);
});

test("export returns a CSV download with exact headers, filename and security headers", async () => {
  const { handlers } = makeHandlers({
    serviceOverrides: exportServiceWith([exportRow]),
  });
  const response = await handlers.exportCompletedReviews(
    request(exportPath, "GET"),
  );
  const bytes = new Uint8Array(await response.clone().arrayBuffer());
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
  assert.equal(response.headers.get("content-type"), "text/csv; charset=utf-8");
  assert.equal(
    response.headers.get("content-disposition"),
    'attachment; filename="completed-reviews-2026-12-08.csv"',
  );
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");

  assert.equal(text.split("\uFEFF").length - 1, 1);
  assert.ok(text.startsWith("\uFEFF"));
  const [header] = text.slice(1).split("\r\n");
  assert.equal(
    header,
    '"Funding Round","Application ID","Organization","Reviewer","Impact Score","Feasibility Score","Budget Justification Score","Comments","Completed At"',
  );
});

test("export serializes numeric scores, ISO UTC timestamps and escaped text", async () => {
  const { handlers } = makeHandlers({
    serviceOverrides: exportServiceWith([exportRow]),
  });
  const text = await (
    await handlers.exportCompletedReviews(request(exportPath, "GET"))
  ).text();

  assert.ok(text.includes(',"4","3","5",'));
  assert.ok(text.includes("2026-12-07T10:30:00.000Z"));
  assert.ok(text.includes('"Evergreen, ""Foundation"""'));
  assert.ok(text.includes("\"'=HYPERLINK"));
});

test("export forwards the session officer and a valid funding round only", async () => {
  const { handlers, calls } = makeHandlers();
  const roundId = "00000000-0000-4000-8000-0000000000a1";
  await handlers.exportCompletedReviews(
    request(
      `${exportPath}?fundingRoundId=${roundId}&programOfficerId=${reviewer.id}&ownerId=${reviewer.id}`,
      "GET",
    ),
  );
  await handlers.exportCompletedReviews(request(exportPath, "GET"));

  assert.deepEqual(calls.exportCalls, [
    { officerId: officer.id, fundingRoundId: roundId },
    { officerId: officer.id, fundingRoundId: undefined },
  ]);
});

test("export rejects malformed or repeated funding rounds before calling the service", async () => {
  const { handlers, calls } = makeHandlers();
  const valid = "00000000-0000-4000-8000-0000000000a1";
  for (const query of [
    "fundingRoundId=not-a-uuid",
    "fundingRoundId=",
    `fundingRoundId=${valid}&fundingRoundId=${valid}`,
  ]) {
    const response = await handlers.exportCompletedReviews(
      request(`${exportPath}?${query}`, "GET"),
    );
    assert.equal(response.status, 400, query);
  }
  assert.equal(calls.exportCalls.length, 0);
});

test("export overflow returns 422 with a safe message", async () => {
  const { handlers } = makeHandlers({
    serviceOverrides: {
      async exportCompletedReviews() {
        throw new ReviewExportTooLargeError();
      },
    },
  });
  const response = await handlers.exportCompletedReviews(
    request(exportPath, "GET"),
  );
  const body = await response.json();

  assert.equal(response.status, 422);
  assert.match(body.error, /5000/);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("export hides unexpected service errors behind a generic 500", async () => {
  const { handlers } = makeHandlers({
    serviceOverrides: {
      async exportCompletedReviews() {
        throw new Error("database internal connection string");
      },
    },
  });
  const response = await handlers.exportCompletedReviews(
    request(exportPath, "GET"),
  );
  const body = await response.text();

  assert.equal(response.status, 500);
  assert.doesNotMatch(body, /database|connection string/);
});

test("keeps authenticated API responses private and avoids database error leakage", async () => {
  const { handlers } = makeHandlers({
    serviceOverrides: {
      async listReviewerAssignments() {
        throw new Error("database internal connection string");
      },
    },
  });
  const response = await handlers.listAssignments(
    request("/api/reviewer/assignments", "GET"),
  );
  const body = await response.text();

  assert.equal(response.status, 500);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.doesNotMatch(body, /database|connection string/);
});
