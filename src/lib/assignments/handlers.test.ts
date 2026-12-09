import assert from "node:assert/strict";
import { test } from "node:test";
import { UserRole } from "@/generated/prisma/enums";
import {
  ForbiddenError,
  UnauthenticatedError,
  type AuthenticatedUser,
} from "@/lib/auth/authorization";
import {
  buildAssignmentDiagnostic,
  createAssignmentHandlers,
  type AssignmentDiagnostic,
  type AssignmentHandlerService,
} from "./handlers";
import {
  ArchivedApplicationAssignmentError,
  AssignmentNotDismissibleError,
  AssignmentNotFoundError,
  AssignmentNotOverdueError,
  AssignmentNotRemovableError,
  AssignmentRemovalConflictError,
  type AssignmentRecord,
  type OverdueAssignmentAlert,
} from "./service";

const programOfficer: AuthenticatedUser = {
  id: "00000000-0000-4000-8000-000000000010",
  email: "officer@fundora.test",
  displayName: "Program Officer",
  role: UserRole.PROGRAM_OFFICER,
};
const applicationId = "00000000-0000-4000-8000-000000000020";
const reviewerId = "00000000-0000-4000-8000-000000000030";
const assignmentEpisodeId = "00000000-0000-4000-8000-000000000040";
const assignmentsPath = `/api/applications/${applicationId}/assignments`;
const episodePath = `${assignmentsPath}/${assignmentEpisodeId}`;
const overdueAlertsPath = "/api/program-officer/overdue-alerts";
const dismissalPath = `${overdueAlertsPath}/${assignmentEpisodeId}/dismiss`;
const assignment: AssignmentRecord = {
  id: assignmentEpisodeId,
  applicationId,
  reviewerId,
  reviewerName: "Reviewer One",
  assignedById: programOfficer.id,
  dueDate: "2026-12-10",
  dueDateRevision: 1,
  assignedAt: "2026-12-01T10:00:00.000Z",
  removedAt: null,
  completedAt: null,
};
const overdueAlert: OverdueAssignmentAlert = {
  assignmentEpisodeId,
  applicationId,
  organizationName: "Evergreen Foundation",
  reviewerName: "Reviewer One",
  dueDate: "2026-12-01",
  dueDateRevision: 1,
};

function request(
  path: string,
  method: string,
  body?: string,
  origin = "http://fundora.test",
  contentType = "application/json",
): Request {
  const headers = new Headers({ origin });
  if (body !== undefined) {
    headers.set("content-type", contentType);
  }
  return new Request(`http://fundora.test${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body }),
  });
}

function applicationContext(id = applicationId) {
  return { params: Promise.resolve({ applicationId: id }) };
}

function assignmentContext(
  appId = applicationId,
  episodeId = assignmentEpisodeId,
) {
  return {
    params: Promise.resolve({
      applicationId: appId,
      assignmentEpisodeId: episodeId,
    }),
  };
}

function alertDismissalContext(episodeId = assignmentEpisodeId) {
  return {
    params: Promise.resolve({ assignmentEpisodeId: episodeId }),
  };
}

function makeHandlers(options: {
  authError?: "unauthenticated" | "forbidden" | "inactive";
  user?: AuthenticatedUser;
  serviceOverrides?: Partial<AssignmentHandlerService>;
  logUnexpectedError?: (diagnostic: AssignmentDiagnostic) => void;
} = {}) {
  const calls: {
    created?: {
      programOfficerId: string;
      applicationId: string;
      input: unknown;
    };
    listed?: { programOfficerId: string; applicationId: string };
    updated?: {
      programOfficerId: string;
      applicationId: string;
      assignmentEpisodeId: string;
      input: unknown;
    };
    removed?: {
      programOfficerId: string;
      applicationId: string;
      assignmentEpisodeId: string;
    };
    overdueAlertsListed?: { programOfficerId: string };
    dismissed?: {
      programOfficerId: string;
      assignmentEpisodeId: string;
    };
  } = {};
  const service: AssignmentHandlerService = {
    async createAssignment(actorId, appId, input) {
      calls.created = { programOfficerId: actorId, applicationId: appId, input };
      return assignment;
    },
    async listApplicationAssignments(actorId, appId) {
      calls.listed = { programOfficerId: actorId, applicationId: appId };
      return [assignment];
    },
    async listOverdueAssignmentAlerts(actorId) {
      calls.overdueAlertsListed = { programOfficerId: actorId };
      return [overdueAlert];
    },
    async updateAssignmentDueDate(actorId, appId, episodeId, input) {
      calls.updated = {
        programOfficerId: actorId,
        applicationId: appId,
        assignmentEpisodeId: episodeId,
        input,
      };
      return { ...assignment, dueDate: "2026-12-12", dueDateRevision: 2 };
    },
    async removeAssignment(actorId, appId, episodeId) {
      calls.removed = {
        programOfficerId: actorId,
        applicationId: appId,
        assignmentEpisodeId: episodeId,
      };
      return { ...assignment, removedAt: "2026-12-07T10:00:00.000Z" };
    },
    async dismissOverdueAssignmentAlert(actorId, episodeId) {
      calls.dismissed = {
        programOfficerId: actorId,
        assignmentEpisodeId: episodeId,
      };
    },
    ...options.serviceOverrides,
  };
  const handlers = createAssignmentHandlers({
    async requireProgramOfficer() {
      if (
        options.authError === "unauthenticated" ||
        options.authError === "inactive"
      ) {
        throw new UnauthenticatedError();
      }
      if (options.authError === "forbidden") {
        throw new ForbiddenError();
      }
      const user = options.user ?? programOfficer;
      if (user.role !== UserRole.PROGRAM_OFFICER) {
        throw new ForbiddenError();
      }
      return user;
    },
    service,
    logUnexpectedError: options.logUnexpectedError,
  });
  return { handlers, calls };
}

async function callAllOperations(
  handlers: ReturnType<typeof createAssignmentHandlers>,
) {
  return Promise.all([
    handlers.listApplicationAssignments(
      request(assignmentsPath, "GET"),
      applicationContext(),
    ),
    handlers.createAssignment(
      request(assignmentsPath, "POST", JSON.stringify({
        reviewerId,
        dueDate: "2026-12-10",
      })),
      applicationContext(),
    ),
    handlers.updateAssignmentDueDate(
      request(episodePath, "PATCH", JSON.stringify({ dueDate: "2026-12-12" })),
      assignmentContext(),
    ),
    handlers.removeAssignment(
      request(episodePath, "DELETE"),
      assignmentContext(),
    ),
    handlers.listOverdueAssignmentAlerts(),
    handlers.dismissOverdueAssignmentAlert(
      request(dismissalPath, "POST"),
      alertDismissalContext(),
    ),
  ]);
}

test("requires authentication and Program Officer authorization on every operation", async () => {
  const unauthenticated = makeHandlers({ authError: "unauthenticated" });
  const unauthenticatedResponses = await callAllOperations(
    unauthenticated.handlers,
  );
  assert.deepEqual(
    unauthenticatedResponses.map((response) => response.status),
    [401, 401, 401, 401, 401, 401],
  );

  const forbidden = makeHandlers({ authError: "forbidden" });
  const forbiddenResponses = await callAllOperations(forbidden.handlers);
  assert.deepEqual(
    forbiddenResponses.map((response) => response.status),
    [403, 403, 403, 403, 403, 403],
  );

  const nonProgramOfficer = makeHandlers({
    user: { ...programOfficer, role: UserRole.REVIEWER },
  });
  const nonProgramOfficerResponses = await callAllOperations(
    nonProgramOfficer.handlers,
  );
  assert.deepEqual(
    nonProgramOfficerResponses.map((response) => response.status),
    [403, 403, 403, 403, 403, 403],
  );

  const inactive = makeHandlers({ authError: "inactive" });
  const inactiveResponses = await callAllOperations(inactive.handlers);
  assert.deepEqual(
    inactiveResponses.map((response) => response.status),
    [401, 401, 401, 401, 401, 401],
  );
});

test("creates with authenticated identity and returns a private assignment response", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.createAssignment(
    request(
      assignmentsPath,
      "POST",
      JSON.stringify({ reviewerId, dueDate: "2026-12-10" }),
    ),
    applicationContext(),
  );

  assert.equal(response.status, 201);
  assert.deepEqual(calls.created, {
    programOfficerId: programOfficer.id,
    applicationId,
    input: { reviewerId, dueDate: "2026-12-10" },
  });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { assignment });
});

test("rejects client-supplied actor fields and invalid create inputs", async () => {
  const { handlers, calls } = makeHandlers();
  const injectedActor = await handlers.createAssignment(
    request(
      assignmentsPath,
      "POST",
      JSON.stringify({
        reviewerId,
        dueDate: "2026-12-10",
        programOfficerId: "00000000-0000-4000-8000-000000000099",
      }),
    ),
    applicationContext(),
  );
  const invalidDate = await handlers.createAssignment(
    request(
      assignmentsPath,
      "POST",
      JSON.stringify({ reviewerId, dueDate: "not-a-date" }),
    ),
    applicationContext(),
  );

  assert.equal(injectedActor.status, 400);
  assert.equal(invalidDate.status, 400);
  assert.equal(calls.created, undefined);
});

test("lists owner-scoped assignment history in a UI-ready response", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.listApplicationAssignments(
    request(assignmentsPath, "GET"),
    applicationContext(),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(calls.listed, {
    programOfficerId: programOfficer.id,
    applicationId,
  });
  assert.deepEqual(await response.json(), { assignments: [assignment] });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("lists overdue alerts for the authenticated Program Officer", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.listOverdueAssignmentAlerts();

  assert.equal(response.status, 200);
  assert.deepEqual(calls.overdueAlertsListed, {
    programOfficerId: programOfficer.id,
  });
  assert.deepEqual(await response.json(), { alerts: [overdueAlert] });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("dismisses an alert with the authenticated actor and private success response", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.dismissOverdueAssignmentAlert(
    request(dismissalPath, "POST"),
    alertDismissalContext(),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(calls.dismissed, {
    programOfficerId: programOfficer.id,
    assignmentEpisodeId,
  });
  assert.deepEqual(await response.json(), { success: true });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("protects alert dismissal with same-origin checks and validates the episode ID", async () => {
  const { handlers, calls } = makeHandlers();
  const crossOrigin = await handlers.dismissOverdueAssignmentAlert(
    request(dismissalPath, "POST", undefined, "https://attacker.example"),
    alertDismissalContext(),
  );
  const invalidId = await handlers.dismissOverdueAssignmentAlert(
    request(`${overdueAlertsPath}/not-an-id/dismiss`, "POST"),
    alertDismissalContext("not-an-id"),
  );

  assert.equal(crossOrigin.status, 403);
  assert.deepEqual(await crossOrigin.json(), {
    error: "Invalid request origin.",
  });
  assert.equal(invalidId.status, 400);
  assert.equal(calls.dismissed, undefined);
});

test("maps dismissal eligibility and ownership errors to safe statuses", async () => {
  const cases = [
    { error: new AssignmentNotFoundError(), expectedStatus: 404 },
    { error: new AssignmentNotDismissibleError(), expectedStatus: 409 },
    { error: new AssignmentNotOverdueError(), expectedStatus: 409 },
  ];

  for (const testCase of cases) {
    const { handlers } = makeHandlers({
      serviceOverrides: {
        async dismissOverdueAssignmentAlert() {
          throw testCase.error;
        },
      },
    });
    const response = await handlers.dismissOverdueAssignmentAlert(
      request(dismissalPath, "POST"),
      alertDismissalContext(),
    );

    assert.equal(response.status, testCase.expectedStatus);
    assert.equal(
      (await response.text()).includes(testCase.error.message),
      false,
    );
  }
});

test("sanitizes and logs unexpected overdue-alert service failures", async () => {
  const diagnostics: AssignmentDiagnostic[] = [];
  const { handlers } = makeHandlers({
    serviceOverrides: {
      async listOverdueAssignmentAlerts() {
        throw new Error("internal retrieval detail");
      },
      async dismissOverdueAssignmentAlert() {
        throw new Error("internal dismissal detail");
      },
    },
    logUnexpectedError: (diagnostic) => diagnostics.push(diagnostic),
  });
  const retrieval = await handlers.listOverdueAssignmentAlerts();
  const dismissal = await handlers.dismissOverdueAssignmentAlert(
    request(dismissalPath, "POST"),
    alertDismissalContext(),
  );
  const bodies = await Promise.all([retrieval.text(), dismissal.text()]);

  assert.deepEqual([retrieval.status, dismissal.status], [500, 500]);
  assert.ok(
    bodies.every(
      (body) =>
        JSON.parse(body).error ===
        "The assignment request could not be completed.",
    ),
  );
  assert.equal(
    bodies.some((body) => body.includes("internal")),
    false,
  );
  assert.deepEqual(
    diagnostics.map((diagnostic) => diagnostic.operation).sort(),
    ["dismissOverdueAssignmentAlert", "listOverdueAssignmentAlerts"].sort(),
  );
});

test("hides another owner's application and validates route identifiers", async () => {
  const { handlers } = makeHandlers({
    serviceOverrides: {
      async listApplicationAssignments() {
        return null;
      },
    },
  });
  const inaccessible = await handlers.listApplicationAssignments(
    request(assignmentsPath, "GET"),
    applicationContext(),
  );
  const malformedApplication = await handlers.listApplicationAssignments(
    request("/api/applications/not-an-id/assignments", "GET"),
    applicationContext("not-an-id"),
  );
  const malformedEpisode = await handlers.removeAssignment(
    request(`${assignmentsPath}/not-an-id`, "DELETE"),
    assignmentContext(applicationId, "not-an-id"),
  );

  assert.equal(inaccessible.status, 404);
  assert.equal(malformedApplication.status, 400);
  assert.equal(malformedEpisode.status, 400);
});

test("updates the due date using strict input and the authenticated actor", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.updateAssignmentDueDate(
    request(episodePath, "PATCH", JSON.stringify({ dueDate: "2026-12-12" })),
    assignmentContext(),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(calls.updated, {
    programOfficerId: programOfficer.id,
    applicationId,
    assignmentEpisodeId,
    input: { dueDate: "2026-12-12" },
  });
  assert.deepEqual(await response.json(), {
    assignment: { ...assignment, dueDate: "2026-12-12", dueDateRevision: 2 },
  });
});

test("rejects cross-origin, malformed, non-JSON, and oversized mutations", async () => {
  const { handlers } = makeHandlers();
  const crossOrigin = await handlers.createAssignment(
    request(
      assignmentsPath,
      "POST",
      JSON.stringify({ reviewerId, dueDate: "2026-12-10" }),
      "https://attacker.example",
    ),
    applicationContext(),
  );
  const malformed = await handlers.createAssignment(
    request(assignmentsPath, "POST", "{"),
    applicationContext(),
  );
  const nonJson = await handlers.updateAssignmentDueDate(
    request(episodePath, "PATCH", "dueDate=tomorrow", "http://fundora.test", "text/plain"),
    assignmentContext(),
  );
  const oversized = await handlers.updateAssignmentDueDate(
    request(episodePath, "PATCH", "x".repeat(9 * 1024)),
    assignmentContext(),
  );
  const invalidDeleteBody = await handlers.removeAssignment(
    request(episodePath, "DELETE", JSON.stringify({ reason: "override" })),
    assignmentContext(),
  );

  assert.equal(crossOrigin.status, 403);
  assert.equal(malformed.status, 400);
  assert.equal(nonJson.status, 415);
  assert.equal(oversized.status, 413);
  assert.equal(invalidDeleteBody.status, 400);
});

test("accepts an explicit empty JSON object for removal and rejects any fields or non-JSON bodies", async () => {
  const { handlers, calls } = makeHandlers();
  const emptyObject = await handlers.removeAssignment(
    request(episodePath, "DELETE", "{}"),
    assignmentContext(),
  );
  assert.equal(emptyObject.status, 200);
  assert.deepEqual(calls.removed, {
    programOfficerId: programOfficer.id,
    applicationId,
    assignmentEpisodeId,
  });

  const rejected = makeHandlers();
  const withFields = await rejected.handlers.removeAssignment(
    request(
      episodePath,
      "DELETE",
      JSON.stringify({ reviewerId: "x", dueDate: "2027-01-01" }),
    ),
    assignmentContext(),
  );
  const nonJson = await rejected.handlers.removeAssignment(
    request(episodePath, "DELETE", "{}", "http://fundora.test", "text/plain"),
    assignmentContext(),
  );
  const missingContentType = await rejected.handlers.removeAssignment(
    new Request(`http://fundora.test${episodePath}`, {
      method: "DELETE",
      headers: { origin: "http://fundora.test" },
      body: "{}",
    }),
    assignmentContext(),
  );

  assert.equal(withFields.status, 400);
  assert.equal(nonJson.status, 415);
  assert.equal(missingContentType.status, 415);
  assert.equal(rejected.calls.removed, undefined);
});

test("removes an assignment episode and returns its updated lifecycle state", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.removeAssignment(
    request(episodePath, "DELETE"),
    assignmentContext(),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(calls.removed, {
    programOfficerId: programOfficer.id,
    applicationId,
    assignmentEpisodeId,
  });
  assert.deepEqual(await response.json(), {
    assignment: { ...assignment, removedAt: "2026-12-07T10:00:00.000Z" },
  });
});

test("maps ownership, archive, and assignment lifecycle errors safely", async () => {
  const missing = makeHandlers({
    serviceOverrides: {
      async updateAssignmentDueDate() {
        throw new AssignmentNotFoundError();
      },
    },
  });
  const archived = makeHandlers({
    serviceOverrides: {
      async createAssignment() {
        throw new ArchivedApplicationAssignmentError();
      },
    },
  });
  const completed = makeHandlers({
    serviceOverrides: {
      async removeAssignment() {
        throw new AssignmentNotRemovableError();
      },
    },
  });
  const race = makeHandlers({
    serviceOverrides: {
      async removeAssignment() {
        throw new AssignmentRemovalConflictError();
      },
    },
  });

  const missingResponse = await missing.handlers.updateAssignmentDueDate(
    request(episodePath, "PATCH", JSON.stringify({ dueDate: "2026-12-12" })),
    assignmentContext(),
  );
  const archivedResponse = await archived.handlers.createAssignment(
    request(
      assignmentsPath,
      "POST",
      JSON.stringify({ reviewerId, dueDate: "2026-12-10" }),
    ),
    applicationContext(),
  );
  const completedResponse = await completed.handlers.removeAssignment(
    request(episodePath, "DELETE"),
    assignmentContext(),
  );
  const raceResponse = await race.handlers.removeAssignment(
    request(episodePath, "DELETE"),
    assignmentContext(),
  );

  assert.equal(missingResponse.status, 404);
  assert.equal(archivedResponse.status, 409);
  assert.equal(completedResponse.status, 409);
  assert.equal(raceResponse.status, 409);
  assert.equal(
    JSON.stringify(await archivedResponse.json()).includes(
      "archived applications",
    ),
    false,
  );
});

test("logs unexpected due-date update failures without exposing details", async () => {
  const diagnostics: AssignmentDiagnostic[] = [];
  const secret = "postgresql://synthetic-user:synthetic-password@db.example.invalid:5432/fundora?sslmode=require";
  const failure = Object.assign(new Error(`connection failed: ${secret}`), {
    name: "PrismaClientKnownRequestError",
    code: "P2010",
    meta: { modelName: "TimelineEvent", query: secret },
  });
  const { handlers } = makeHandlers({
    serviceOverrides: {
      async updateAssignmentDueDate() {
        throw failure;
      },
    },
    logUnexpectedError: (diagnostic) => diagnostics.push(diagnostic),
  });

  const response = await handlers.updateAssignmentDueDate(
    request(episodePath, "PATCH", JSON.stringify({ dueDate: "2026-12-12" })),
    assignmentContext(),
  );
  const text = await response.text();

  assert.equal(response.status, 500);
  assert.deepEqual(JSON.parse(text), {
    error: "The assignment request could not be completed.",
  });
  assert.equal(text.includes("P2010"), false);
  assert.equal(text.includes("internal-host"), false);
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].operation, "updateAssignmentDueDate");
  assert.equal(diagnostics[0].errorName, "PrismaClientKnownRequestError");
  assert.equal(diagnostics[0].code, "P2010");
  assert.deepEqual(diagnostics[0].meta, { modelName: "TimelineEvent" });
  assert.equal(JSON.stringify(diagnostics[0]).includes("internal-host"), false);
});

test("builds safe diagnostics for non-Error values and controls stack output", () => {
  assert.deepEqual(buildAssignmentDiagnostic("op", "secret string"), {
    operation: "op",
    errorName: "NonError(string)",
  });
  assert.equal(
    buildAssignmentDiagnostic("op", new Error("x"), false).stack,
    undefined,
  );
  assert.equal(
    typeof buildAssignmentDiagnostic("op", new Error("x"), true).stack,
    "string",
  );
});

test("captures only bounded safe adapter fields in diagnostics", () => {
  const secret = "postgresql://synthetic-user:synthetic-password@db.example.invalid:5432/fundora?sslmode=require";
  const error = Object.assign(new Error("failed"), {
    code: "P2010",
    meta: {
      modelName: "TimelineEvent",
      target: "x".repeat(200),
      query: secret,
      driverAdapterError: {
        cause: {
          kind: "postgres",
          code: "22P02",
          originalMessage: secret,
          detail: secret,
          column: "payload",
          table: secret,
        },
      },
    },
  });

  const diagnostic = buildAssignmentDiagnostic("op", error, false);

  assert.deepEqual(diagnostic.meta, { modelName: "TimelineEvent" });
  assert.deepEqual(diagnostic.adapter, {
    kind: "postgres",
    code: "22P02",
    column: "payload",
  });
  assert.equal(JSON.stringify(diagnostic).includes("internal-host"), false);
});

test("a throwing diagnostic logger does not change the 500 response", async () => {
  const { handlers } = makeHandlers({
    serviceOverrides: {
      async updateAssignmentDueDate() {
        throw new Error("boom");
      },
    },
    logUnexpectedError: () => {
      throw new Error("logger failed");
    },
  });
  const response = await handlers.updateAssignmentDueDate(
    request(episodePath, "PATCH", JSON.stringify({ dueDate: "2026-12-12" })),
    assignmentContext(),
  );
  assert.equal(response.status, 500);
});
