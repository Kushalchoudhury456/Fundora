import assert from "node:assert/strict";
import { test } from "node:test";
import { UserRole } from "@/generated/prisma/enums";
import {
  ForbiddenError,
  UnauthenticatedError,
  type AuthenticatedUser,
} from "@/lib/auth/authorization";
import {
  createBulkAssignmentHandlers,
  type BulkAssignmentHandlerService,
} from "./bulk-handlers";
import {
  BulkAssignmentTooLargeError,
  createBulkAssignmentService,
  type BulkAssignmentRepository,
  type BulkAssignmentResult,
} from "./bulk-service";
import { ProgramOfficerRequiredError } from "./service";
import type { AssignmentDiagnostic } from "./handlers";

const programOfficer: AuthenticatedUser = {
  id: "00000000-0000-4000-8000-000000000010",
  email: "officer@fundora.test",
  displayName: "Program Officer",
  role: UserRole.PROGRAM_OFFICER,
};
const fundingRoundId = "00000000-0000-4000-8000-000000000050";
const reviewerA = "00000000-0000-4000-8000-000000000031";
const reviewerB = "00000000-0000-4000-8000-000000000032";
const appOne = "00000000-0000-4000-8000-000000000021";
const path = "/api/applications/bulk-assignments";
const validBody = {
  fundingRoundId,
  reviewerIds: [reviewerA, reviewerB],
  dueDate: "2099-12-31",
};

const mixedResult: BulkAssignmentResult = {
  fundingRoundId,
  applicationCount: 2,
  results: [
    {
      applicationId: appOne,
      reviewerId: reviewerA,
      outcome: "assigned",
      assignmentId: "00000000-0000-4000-8000-000000000060",
    },
    {
      applicationId: appOne,
      reviewerId: reviewerB,
      outcome: "refused",
      reason: "conflict",
    },
  ],
  summary: { assigned: 1, refused: 1 },
};

function request(
  body?: unknown,
  options: { origin?: string; contentType?: string; raw?: string } = {},
): Request {
  const headers = new Headers({
    origin: options.origin ?? "http://fundora.test",
  });
  const payload = options.raw ?? (body === undefined ? undefined : JSON.stringify(body));
  if (payload !== undefined) {
    headers.set("content-type", options.contentType ?? "application/json");
  }
  return new Request(`http://fundora.test${path}`, {
    method: "POST",
    headers,
    ...(payload === undefined ? {} : { body: payload }),
  });
}

function makeFakeHandlers(
  options: {
    authError?: "unauthenticated" | "forbidden";
    bulkAssign?: BulkAssignmentHandlerService["bulkAssign"];
    log?: (diagnostic: AssignmentDiagnostic) => void;
  } = {},
) {
  const calls: { programOfficerId: string; input: unknown }[] = [];
  const handlers = createBulkAssignmentHandlers({
    requireProgramOfficer: async () => {
      if (options.authError === "unauthenticated") {
        throw new UnauthenticatedError();
      }
      if (options.authError === "forbidden") {
        throw new ForbiddenError();
      }
      return programOfficer;
    },
    service: {
      bulkAssign:
        options.bulkAssign ??
        (async (programOfficerId, input) => {
          calls.push({ programOfficerId, input });
          return mixedResult;
        }),
    },
    logUnexpectedError: options.log ?? (() => undefined),
  });
  return { handlers, calls };
}

// Real service over a repository that records every call.
function makeRealHandlers(eligibleCount: number) {
  const counters = { transactions: 0, listed: 0, findUser: 0 };
  const repository = {
    async findUser() {
      counters.findUser += 1;
      return {
        id: programOfficer.id,
        displayName: "Program Officer",
        role: "PROGRAM_OFFICER",
        disabledAt: null,
      };
    },
    async listEligibleRoundApplicationIds(
      _programOfficerId: string,
      _roundId: string,
      limit: number,
    ) {
      counters.listed += 1;
      return Array.from({ length: eligibleCount }, (_, index) =>
        `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      ).slice(0, limit);
    },
    async transaction() {
      counters.transactions += 1;
      throw new Error("no transaction may run in these tests");
    },
  } as unknown as BulkAssignmentRepository;
  const handlers = createBulkAssignmentHandlers({
    requireProgramOfficer: async () => programOfficer,
    service: createBulkAssignmentService(repository, {
      reportUnexpectedError: () => undefined,
    }),
  });
  return { handlers, counters };
}

test("bulk assignment requires authentication and the Program Officer role", async () => {
  const unauthenticated = makeFakeHandlers({ authError: "unauthenticated" });
  assert.equal(
    (await unauthenticated.handlers.bulkAssign(request(validBody))).status,
    401,
  );
  const forbidden = makeFakeHandlers({ authError: "forbidden" });
  assert.equal(
    (await forbidden.handlers.bulkAssign(request(validBody))).status,
    403,
  );
  assert.equal(unauthenticated.calls.length + forbidden.calls.length, 0);
});

test("bulk assignment rejects cross-origin requests and wrong content types", async () => {
  const { handlers, calls } = makeFakeHandlers();
  const crossOrigin = await handlers.bulkAssign(
    request(validBody, { origin: "http://evil.test" }),
  );
  assert.equal(crossOrigin.status, 403);
  const wrongType = await handlers.bulkAssign(
    request(validBody, { contentType: "text/plain" }),
  );
  assert.equal(wrongType.status, 415);
  const noBody = await handlers.bulkAssign(request());
  assert.equal(noBody.status, 415);
  assert.equal(calls.length, 0);
});

test("bulk assignment enforces the 8KB body limit and rejects malformed JSON", async () => {
  const { handlers, calls } = makeFakeHandlers();
  const tooLarge = await handlers.bulkAssign(
    request(undefined, {
      raw: JSON.stringify({ ...validBody, padding: "x".repeat(9 * 1024) }),
    }),
  );
  assert.equal(tooLarge.status, 413);
  const malformed = await handlers.bulkAssign(request(undefined, { raw: "{" }));
  assert.equal(malformed.status, 400);
  assert.equal(calls.length, 0);
});

test("bulk assignment uses only the session Program Officer and returns structured mixed results", async () => {
  const { handlers, calls } = makeFakeHandlers();
  const response = await handlers.bulkAssign(request(validBody));

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { result: mixedResult });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].programOfficerId, programOfficer.id);
});

test("bulk assignment rejects client-supplied application and Program Officer identifiers before any repository call", async () => {
  for (const extra of [
    { applicationIds: [appOne] },
    { applicationId: appOne },
    { programOfficerId: "00000000-0000-4000-8000-000000000099" },
    { assignedById: "00000000-0000-4000-8000-000000000099" },
  ]) {
    const { handlers, counters } = makeRealHandlers(2);
    const response = await handlers.bulkAssign(
      request({ ...validBody, ...extra }),
    );
    assert.equal(response.status, 400);
    assert.equal(counters.findUser + counters.listed + counters.transactions, 0);
  }
});

test("bulk assignment rejects invalid fields, UUIDs, dates and reviewer counts", async () => {
  const invalidBodies: unknown[] = [
    {},
    [],
    { ...validBody, fundingRoundId: "not-a-uuid" },
    { ...validBody, reviewerIds: [] },
    { ...validBody, reviewerIds: ["not-a-uuid"] },
    { ...validBody, reviewerIds: [reviewerA, reviewerA] },
    {
      ...validBody,
      reviewerIds: Array.from(
        { length: 6 },
        (_, index) => `00000000-0000-4000-8000-00000000010${index}`,
      ),
    },
    { ...validBody, dueDate: "2020-01-01" },
    { ...validBody, dueDate: "2099-02-30" },
    { ...validBody, dueDate: "31/12/2099" },
    { ...validBody, dueDate: 20991231 },
  ];
  for (const body of invalidBodies) {
    const { handlers, counters } = makeRealHandlers(2);
    const response = await handlers.bulkAssign(request(body));
    assert.equal(response.status, 400, JSON.stringify(body));
    const payload = await response.json();
    assert.equal(payload.error, "Review the highlighted fields.");
    assert.equal(counters.findUser + counters.listed + counters.transactions, 0);
  }
});

test("an oversized batch is rejected with zero assignment transactions", async () => {
  const { handlers, counters } = makeRealHandlers(51);
  const response = await handlers.bulkAssign(request(validBody));

  assert.equal(response.status, 422);
  const text = JSON.stringify(await response.json());
  assert.match(text, /No assignments were made/);
  assert.equal(counters.listed, 1);
  assert.equal(counters.transactions, 0);
});

test("a batch of exactly 50 applications is processed, one transaction per pair", async () => {
  const { handlers, counters } = makeRealHandlers(50);
  const response = await handlers.bulkAssign(request(validBody));

  // The stub transaction fails every pair, which the service reports as a
  // sanitized refusal rather than an HTTP error.
  assert.equal(response.status, 200);
  const { result } = await response.json();
  assert.equal(result.applicationCount, 50);
  assert.equal(result.summary.refused, 100);
  assert.equal(counters.transactions, 100);
  assert.ok(
    result.results.every(
      (pair: { reason?: string }) => pair.reason === "unexpected_error",
    ),
  );
  assert.ok(!JSON.stringify(result).includes("no transaction may run"));
});

test("an inactive Program Officer maps to 403", async () => {
  const { handlers } = makeFakeHandlers({
    bulkAssign: async () => {
      throw new ProgramOfficerRequiredError();
    },
  });
  assert.equal((await handlers.bulkAssign(request(validBody))).status, 403);
});

test("an oversized-batch error from the service maps to 422", async () => {
  const { handlers } = makeFakeHandlers({
    bulkAssign: async () => {
      throw new BulkAssignmentTooLargeError();
    },
  });
  assert.equal((await handlers.bulkAssign(request(validBody))).status, 422);
});

test("unexpected bulk errors return a generic 500 and are logged without leaking details", async () => {
  const diagnostics: AssignmentDiagnostic[] = [];
  const { handlers } = makeFakeHandlers({
    bulkAssign: async () => {
      throw new Error("secret postgres://user:pass@host/db failure");
    },
    log: (diagnostic) => diagnostics.push(diagnostic),
  });
  const response = await handlers.bulkAssign(request(validBody));

  assert.equal(response.status, 500);
  const text = JSON.stringify(await response.json());
  assert.equal(
    text,
    JSON.stringify({ error: "The assignment request could not be completed." }),
  );
  assert.ok(!text.includes("secret"));
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].operation, "bulkAssign");
  assert.ok(!JSON.stringify(diagnostics[0]).includes("postgres://"));
});
