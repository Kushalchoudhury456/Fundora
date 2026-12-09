import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApplicationStatus,
  UserRole,
} from "@/generated/prisma/enums";
import {
  ForbiddenError,
  UnauthenticatedError,
  type AuthenticatedUser,
} from "@/lib/auth/authorization";
import {
  createApplicationHandlers,
  type ApplicationHandlerService,
} from "./handlers";
import type {
  ApplicationListResult,
  GrantApplicationRecord,
} from "./service";
import {
  ApplicationNotFoundError,
  CompletedReviewThresholdError,
} from "./service";
import type {
  ApplicationInput,
  ApplicationListQuery,
  ApplicationStatusTransitionInput,
} from "./validation";

const user: AuthenticatedUser = {
  id: "00000000-0000-4000-8000-000000000010",
  email: "officer@fundora.test",
  displayName: "Program Officer",
  role: UserRole.PROGRAM_OFFICER,
};
const otherActorId = "00000000-0000-4000-8000-000000000011";
const application: GrantApplicationRecord = {
  id: "00000000-0000-4000-8000-000000000020",
  organizationName: "Green Future Foundation",
  contactEmail: "grants@green.example",
  amountRequested: "125000.40",
  submissionDate: "2026-12-01",
  fundingRoundId: "00000000-0000-4000-8000-000000000001",
  fundingRound: {
    id: "00000000-0000-4000-8000-000000000001",
    name: "2026 Community Grants",
  },
  status: ApplicationStatus.SUBMITTED,
  archivedAt: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  decisionOutcome: null,
  decidedAt: null,
  decisionRationale: null,
};

const validInput: ApplicationInput = {
  organizationName: "Green Future Foundation",
  contactEmail: "grants@green.example",
  amountRequested: "125000.40",
  submissionDate: "2026-12-01",
  fundingRoundId: application.fundingRoundId,
};

const emptyList: ApplicationListResult = {
  applications: [],
  pagination: { page: 1, pageSize: 25, total: 0, totalPages: 0 },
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

function makeHandlers(
  options: {
    user?: AuthenticatedUser;
    authError?: "unauthenticated" | "forbidden";
    serviceOverrides?: Partial<ApplicationHandlerService>;
  } = {},
) {
  const calls: {
    createdBy?: string;
    createdInput?: ApplicationInput;
    listedBy?: string;
    listedQuery?: ApplicationListQuery;
    updatedBy?: string;
    transitionedBy?: string;
    transitionInput?: ApplicationStatusTransitionInput;
  } = {};
  const handlers = createApplicationHandlers({
    async requireProgramOfficer() {
      if (options.authError === "unauthenticated") {
        throw new UnauthenticatedError();
      }
      if (options.authError === "forbidden") {
        throw new ForbiddenError();
      }
      return options.user ?? user;
    },
    service: {
      async listFundingRounds() {
        return [];
      },
      async listApplications(ownerId, query) {
        calls.listedBy = ownerId;
        calls.listedQuery = query;
        return emptyList;
      },
      async getApplication() {
        return application;
      },
      async createApplication(actorId, input) {
        calls.createdBy = actorId;
        calls.createdInput = input;
        return application;
      },
      async updateApplication(actorId) {
        calls.updatedBy = actorId;
        return application;
      },
      async archiveApplication() {
        return { ...application, archivedAt: "2026-12-07T10:00:00.000Z" };
      },
      async restoreApplication() {
        return application;
      },
      async transitionApplicationStatus(actorId, _id, transition) {
        calls.transitionedBy = actorId;
        calls.transitionInput = transition;
        return {
          ...application,
          status: transition.status,
          decisionOutcome:
            transition.status === ApplicationStatus.DECIDED
              ? transition.decisionOutcome
              : null,
        };
      },
      ...options.serviceOverrides,
    },
  });

  return { handlers, calls };
}

const validPayload = JSON.stringify(validInput);

test("requires Program Officer authorization for every API operation", async () => {
  const unauthenticated = makeHandlers({ authError: "unauthenticated" });
  const unauthorizedResponse = await unauthenticated.handlers.list(
    request("/api/applications", "GET"),
  );
  const unauthenticatedTransition =
    await unauthenticated.handlers.transitionStatus(
      request(
        `/api/applications/${application.id}/status`,
        "POST",
        JSON.stringify({ status: ApplicationStatus.UNDER_REVIEW }),
      ),
      { params: Promise.resolve({ applicationId: application.id }) },
    );
  assert.equal(unauthorizedResponse.status, 401);
  assert.equal(unauthenticatedTransition.status, 401);

  const reviewer = makeHandlers({
    authError: "forbidden",
    user: { ...user, role: UserRole.REVIEWER },
  });
  const forbiddenResponse = await reviewer.handlers.create(
    request("/api/applications", "POST", validPayload),
  );
  const forbiddenTransition = await reviewer.handlers.transitionStatus(
    request(
      `/api/applications/${application.id}/status`,
      "POST",
      JSON.stringify({ status: ApplicationStatus.UNDER_REVIEW }),
    ),
    { params: Promise.resolve({ applicationId: application.id }) },
  );
  assert.equal(forbiddenResponse.status, 403);
  assert.equal(forbiddenTransition.status, 403);
});

test("creates with authenticated identity and never accepts a client owner ID", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.create(
    request(
      "/api/applications",
      "POST",
      JSON.stringify({
        ...validInput,
        ownerId: "00000000-0000-4000-8000-000000000099",
      }),
    ),
  );
  const body: unknown = await response.json();

  assert.equal(response.status, 400);
  assert.equal(calls.createdBy, undefined);
  assert.equal(JSON.stringify(body).includes("00000000-0000-4000-8000-000000000099"), false);
});

test("creates a valid application with the authenticated actor and private response headers", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.create(
    request("/api/applications", "POST", validPayload),
  );
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(calls.createdBy, user.id);
  assert.equal(calls.createdInput?.amountRequested, "125000.40");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(
    typeof body === "object" &&
      body !== null &&
      "application" in body &&
      typeof body.application === "object" &&
      body.application !== null &&
      "ownerId" in body.application,
    false,
  );
});

test("rejects cross-origin, malformed JSON, unsupported content type, and oversized bodies", async () => {
  const { handlers } = makeHandlers();
  const crossOrigin = await handlers.create(
    request(
      "/api/applications",
      "POST",
      validPayload,
      "https://attacker.example",
    ),
  );
  const malformed = await handlers.create(
    request("/api/applications", "POST", "{"),
  );
  const oversized = await handlers.create(
    request("/api/applications", "POST", "x".repeat(9 * 1024)),
  );
  const nonJson = await handlers.create(
    new Request("http://fundora.test/api/applications", {
      method: "POST",
      headers: { origin: "http://fundora.test", "content-type": "text/plain" },
      body: validPayload,
    }),
  );

  assert.equal(crossOrigin.status, 403);
  assert.equal(malformed.status, 400);
  assert.equal(oversized.status, 413);
  assert.equal(nonJson.status, 415);
});

test("lists with server-validated filters and rejects invalid pagination", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.list(
    request(
      `/api/applications?page=2&pageSize=10&view=archived&search=green&status=SUBMITTED&sort=amountRequested&direction=asc&programOfficerId=${otherActorId}&overdue=true`,
      "GET",
    ),
  );
  const invalid = await handlers.list(
    request("/api/applications?page=0&pageSize=1000", "GET"),
  );
  const invalidSort = await handlers.list(
    request("/api/applications?sort=ownerId&direction=sideways", "GET"),
  );
  const invalidOverdue = await handlers.list(
    request("/api/applications?overdue=maybe", "GET"),
  );

  assert.equal(response.status, 200);
  assert.equal(calls.listedBy, user.id);
  assert.deepEqual(calls.listedQuery, {
    page: 2,
    pageSize: 10,
    search: "green",
    fundingRoundId: undefined,
    status: ApplicationStatus.SUBMITTED,
    programOfficerId: otherActorId,
    overdue: true,
    view: "archived",
    sort: "amountRequested",
    direction: "asc",
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalidSort.status, 400);
  assert.equal(invalidOverdue.status, 400);
});

test("returns 404 for inaccessible applications and rejects malformed IDs", async () => {
  const { handlers } = makeHandlers({
    serviceOverrides: {
      async getApplication() {
        return null;
      },
    },
  });
  const context = {
    params: Promise.resolve({
      applicationId: "00000000-0000-4000-8000-000000000020",
    }),
  };
  const inaccessible = await handlers.get(
    request("/api/applications/id", "GET"),
    context,
  );
  const malformed = await handlers.get(
    request("/api/applications/id", "GET"),
    { params: Promise.resolve({ applicationId: "not-an-id" }) },
  );

  assert.equal(inaccessible.status, 404);
  assert.equal(malformed.status, 400);
});

test("requires origin checks and bounded JSON bodies for archive and restore", async () => {
  const { handlers } = makeHandlers();
  const context = {
    params: Promise.resolve({
      applicationId: application.id,
    }),
  };
  const missingJson = await handlers.archive(
    new Request(`http://fundora.test/api/applications/${application.id}/archive`, {
      method: "POST",
      headers: {
        origin: "http://fundora.test",
        "content-type": "application/json",
      },
    }),
    context,
  );
  const oversized = await handlers.restore(
    request(
      `/api/applications/${application.id}/restore`,
      "POST",
      JSON.stringify({ value: "x".repeat(9 * 1024) }),
    ),
    context,
  );

  assert.equal(missingJson.status, 400);
  assert.equal(oversized.status, 413);
});

test("validates status transitions, scopes the actor, and uses private responses", async () => {
  const { handlers, calls } = makeHandlers();
  const context = {
    params: Promise.resolve({ applicationId: application.id }),
  };
  const path = `/api/applications/${application.id}/status`;
  const transitionRequest = (body: string, origin?: string) =>
    request(path, "POST", body, origin);

  const success = await handlers.transitionStatus(
    transitionRequest(
      JSON.stringify({ status: ApplicationStatus.UNDER_REVIEW }),
    ),
    context,
  );
  const crossOrigin = await handlers.transitionStatus(
    transitionRequest(
      JSON.stringify({ status: ApplicationStatus.UNDER_REVIEW }),
      "https://attacker.example",
    ),
    context,
  );
  const malformedJson = await handlers.transitionStatus(
    transitionRequest("{"),
    context,
  );
  const unknownField = await handlers.transitionStatus(
    transitionRequest(
      JSON.stringify({
        status: ApplicationStatus.UNDER_REVIEW,
        ownerId: "00000000-0000-4000-8000-000000000099",
      }),
    ),
    context,
  );
  const missingOutcome = await handlers.transitionStatus(
    transitionRequest(JSON.stringify({ status: ApplicationStatus.DECIDED })),
    context,
  );
  const clientMetadata = await handlers.transitionStatus(
    transitionRequest(
      JSON.stringify({
        status: ApplicationStatus.DECIDED,
        decisionOutcome: "FUNDED",
        decidedById: "00000000-0000-4000-8000-000000000099",
        decidedAt: "2026-12-07T12:00:00.000Z",
      }),
    ),
    context,
  );
  const malformedId = await handlers.transitionStatus(
    transitionRequest(
      JSON.stringify({ status: ApplicationStatus.UNDER_REVIEW }),
    ),
    { params: Promise.resolve({ applicationId: "not-an-id" }) },
  );

  assert.equal(success.status, 200);
  assert.equal(success.headers.get("cache-control"), "private, no-store");
  assert.equal(calls.transitionedBy, user.id);
  assert.deepEqual(calls.transitionInput, {
    status: ApplicationStatus.UNDER_REVIEW,
  });
  assert.equal(crossOrigin.status, 403);
  assert.equal(malformedJson.status, 400);
  assert.equal(unknownField.status, 400);
  assert.equal(missingOutcome.status, 400);
  assert.equal(clientMetadata.status, 400);
  assert.equal(malformedId.status, 400);
});

test("maps missing applications, decision conflicts, and unexpected errors safely", async () => {
  const context = {
    params: Promise.resolve({ applicationId: application.id }),
  };
  const path = `/api/applications/${application.id}/status`;
  const transitionRequest = () =>
    request(
      path,
      "POST",
      JSON.stringify({ status: ApplicationStatus.UNDER_REVIEW }),
    );
  const missing = makeHandlers({
    serviceOverrides: {
      async transitionApplicationStatus() {
        throw new ApplicationNotFoundError();
      },
    },
  });
  const conflict = makeHandlers({
    serviceOverrides: {
      async transitionApplicationStatus() {
        throw new CompletedReviewThresholdError();
      },
    },
  });
  const unexpected = makeHandlers({
    serviceOverrides: {
      async transitionApplicationStatus() {
        throw new Error("database details must stay private");
      },
    },
  });

  assert.equal(
    (
      await missing.handlers.transitionStatus(transitionRequest(), context)
    ).status,
    404,
  );
  const conflictResponse = await conflict.handlers.transitionStatus(
    transitionRequest(),
    context,
  );
  assert.equal(conflictResponse.status, 409);
  const unexpectedResponse = await unexpected.handlers.transitionStatus(
    transitionRequest(),
    context,
  );
  assert.equal(unexpectedResponse.status, 500);
  assert.doesNotMatch(await unexpectedResponse.text(), /database details/);
});

test("hides unexpected database errors from API responses", async () => {
  const { handlers } = makeHandlers({
    serviceOverrides: {
      async createApplication() {
        throw new Error("database contactEmail and tokenHash details");
      },
    },
  });
  const response = await handlers.create(
    request("/api/applications", "POST", validPayload),
  );
  const body = await response.text();

  assert.equal(response.status, 500);
  assert.equal(
    body,
    '{"error":"The application request could not be completed."}',
  );
  assert.doesNotMatch(body, /database|contactEmail|tokenHash/);
});
