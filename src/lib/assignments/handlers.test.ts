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
  AssignmentNotFoundError,
  AssignmentNotRemovableError,
  AssignmentRemovalConflictError,
  type AssignmentRecord,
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

function makeHandlers(options: {
  authError?: "unauthenticated" | "forbidden";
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
    ...options.serviceOverrides,
  };
  const handlers = createAssignmentHandlers({
    async requireProgramOfficer() {
      if (options.authError === "unauthenticated") {
        throw new UnauthenticatedError();
      }
      if (options.authError === "forbidden") {
        throw new ForbiddenError();
      }
      return options.user ?? programOfficer;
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
  ]);
}

test("requires authentication and Program Officer authorization on every operation", async () => {
  const unauthenticated = makeHandlers({ authError: "unauthenticated" });
  const unauthenticatedResponses = await callAllOperations(
    unauthenticated.handlers,
  );
  assert.deepEqual(
    unauthenticatedResponses.map((response) => response.status),
    [401, 401, 401, 401],
  );

  const forbidden = makeHandlers({ authError: "forbidden" });
  const forbiddenResponses = await callAllOperations(forbidden.handlers);
  assert.deepEqual(
    forbiddenResponses.map((response) => response.status),
    [403, 403, 403, 403],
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
  const secret = "postgres://user:password@internal-host/db";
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
  const secret = "postgres://user:password@internal-host/db";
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
