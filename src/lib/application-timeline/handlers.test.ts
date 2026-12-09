import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import {
  ApplicationStatus,
  TimelineEventType,
  UserRole,
} from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import {
  ForbiddenError,
  UnauthenticatedError,
  type AuthenticatedUser,
} from "@/lib/auth/authorization";
import {
  createApplicationTimelineRepository,
  type ApplicationTimelinePrismaClient,
} from "./prisma-repository";
import { createApplicationTimelineService } from "./service";
import {
  createApplicationTimelineHandlers,
  type ApplicationTimelineHandlerService,
} from "./handlers";
import type {
  ApplicationTimelineRepository,
  TimelinePage,
  TimelinePrincipal,
} from "./types";
import { encodeTimelineCursor } from "./validation";

const CURSOR_KEY_ENV = "APPLICATION_TIMELINE_CURSOR_ENCRYPTION_KEY";
const ORIGINAL_CURSOR_KEY = process.env[CURSOR_KEY_ENV];

before(() => {
  process.env[CURSOR_KEY_ENV] = randomBytes(32).toString("base64url");
});

after(() => {
  if (ORIGINAL_CURSOR_KEY === undefined) {
    delete process.env[CURSOR_KEY_ENV];
  } else {
    process.env[CURSOR_KEY_ENV] = ORIGINAL_CURSOR_KEY;
  }
});

const APPLICATION_ID = "00000000-0000-4000-8000-000000000020";
const OTHER_APPLICATION_ID = "00000000-0000-4000-8000-000000000021";
const TIMELINE_PATH = `/api/applications/${APPLICATION_ID}/timeline`;

const programOfficer: AuthenticatedUser = {
  id: "00000000-0000-4000-8000-000000000010",
  email: "officer@fundora.test",
  displayName: "Program Officer",
  role: UserRole.PROGRAM_OFFICER,
};

const reviewer: AuthenticatedUser = {
  id: "00000000-0000-4000-8000-000000000030",
  email: "reviewer@fundora.test",
  displayName: "Reviewer",
  role: UserRole.REVIEWER,
};

const page: TimelinePage = {
  events: [
    {
      type: TimelineEventType.APPLICATION_CREATED,
      createdAt: "2026-12-08T16:19:03.123456Z",
    },
  ],
  nextCursor: null,
};

function request(
  path: string,
  method: "GET" | "POST",
  options: {
    body?: string;
    origin?: string | null;
    contentType?: string | null;
  } = {},
): Request {
  const headers = new Headers();
  if (options.origin !== null) {
    headers.set("origin", options.origin ?? "http://fundora.test");
  }
  if (options.body !== undefined && options.contentType !== null) {
    headers.set("content-type", options.contentType ?? "application/json");
  }

  return new Request(`http://fundora.test${path}`, {
    method,
    headers,
    ...(options.body === undefined ? {} : { body: options.body }),
  });
}

function context(applicationId = APPLICATION_ID) {
  return { params: Promise.resolve({ applicationId }) };
}

function makeHandlers(options: {
  user?: AuthenticatedUser;
  authError?: "unauthenticated" | "forbidden";
  repositoryOverrides?: Partial<ApplicationTimelineRepository>;
} = {}) {
  const calls: {
    read?: {
      principal: TimelinePrincipal;
      applicationId: string;
      cursor: Parameters<ApplicationTimelineRepository["listEvents"]>[2];
    };
    write?: {
      principal: TimelinePrincipal;
      applicationId: string;
      comment: string;
    };
  } = {};
  const repository: ApplicationTimelineRepository = {
    async listEvents(principal, applicationId, cursor) {
      calls.read = { principal, applicationId, cursor };
      return options.repositoryOverrides?.listEvents
        ? options.repositoryOverrides.listEvents(
            principal,
            applicationId,
            cursor,
          )
        : page;
    },
    async appendComment(principal, applicationId, comment) {
      calls.write = { principal, applicationId, comment };
      return options.repositoryOverrides?.appendComment
        ? options.repositoryOverrides.appendComment(
            principal,
            applicationId,
            comment,
          )
        : {
            type: TimelineEventType.COMMENT,
            createdAt: "2026-12-08T16:19:03.123Z",
            comment,
            ...(principal.role === UserRole.PROGRAM_OFFICER
              ? { authorDisplayName: principal.displayName }
              : {}),
          };
    },
  };
  const service = createApplicationTimelineService(repository);
  const dependencies: {
    requireUser: () => Promise<AuthenticatedUser>;
    service: ApplicationTimelineHandlerService;
  } = {
    async requireUser() {
      if (options.authError === "unauthenticated") {
        throw new UnauthenticatedError();
      }
      if (options.authError === "forbidden") {
        throw new ForbiddenError();
      }
      return options.user ?? programOfficer;
    },
    service,
  };

  return {
    handlers: createApplicationTimelineHandlers(dependencies),
    calls,
  };
}

async function responseBody(response: Response): Promise<unknown> {
  return response.json();
}

function assertPrivateNoStore(response: Response): void {
  assert.equal(response.headers.get("cache-control"), "private, no-store");
}

test("GET returns the owner timeline using identity from the authenticated session", async () => {
  const { handlers, calls } = makeHandlers();
  const response = await handlers.getTimeline(
    request(TIMELINE_PATH, "GET"),
    context(),
  );

  assert.equal(response.status, 200);
  assertPrivateNoStore(response);
  assert.deepEqual(await responseBody(response), page);
  assert.deepEqual(calls.read, {
    principal: {
      id: programOfficer.id,
      displayName: programOfficer.displayName,
      email: programOfficer.email,
      role: UserRole.PROGRAM_OFFICER,
    },
    applicationId: APPLICATION_ID,
    cursor: null,
  });
});

test("GET permits a Reviewer session and parses its opaque cursor", async () => {
  const cursor = {
    createdAt: "2026-12-08T16:19:03.123456Z",
    id: "00000000-0000-4000-8000-000000000040",
  };
  const { handlers, calls } = makeHandlers({ user: reviewer });
  const response = await handlers.getTimeline(
    request(
      `${TIMELINE_PATH}?cursor=${encodeURIComponent(
        encodeTimelineCursor(cursor, APPLICATION_ID),
      )}`,
      "GET",
    ),
    context(),
  );

  assert.equal(response.status, 200);
  assertPrivateNoStore(response);
  assert.equal(calls.read?.principal.id, reviewer.id);
  assert.equal(calls.read?.principal.role, UserRole.REVIEWER);
  assert.deepEqual(calls.read?.cursor, cursor);
});

test("reviewer timeline API keeps comments anonymous and identity-masked", async () => {
  const reviewerPage: TimelinePage = {
    events: [
      {
        type: TimelineEventType.COMMENT,
        createdAt: "2026-12-08T16:19:03.123456Z",
        comment: "[redacted] from [redacted].",
      },
    ],
    nextCursor: null,
  };
  const { handlers } = makeHandlers({
    user: reviewer,
    repositoryOverrides: {
      async listEvents() {
        return reviewerPage;
      },
    },
  });

  const response = await handlers.getTimeline(
    request(TIMELINE_PATH, "GET"),
    context(),
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body, reviewerPage);
  assert.doesNotMatch(
    JSON.stringify(body),
    /Program Officer|Reviewer Name|officer@fundora\.test|reviewer@fundora\.test|authorDisplayName|actorId|reviewerId/,
  );
});

test("GET returns a non-disclosing not-found response for unauthorized applications", async () => {
  const { handlers } = makeHandlers({
    user: reviewer,
    repositoryOverrides: {
      async listEvents() {
        return null;
      },
    },
  });
  const response = await handlers.getTimeline(
    request(TIMELINE_PATH, "GET"),
    context(),
  );

  assert.equal(response.status, 404);
  assertPrivateNoStore(response);
  assert.deepEqual(await responseBody(response), {
    error: "Application timeline not found.",
  });
});

test("GET rejects unauthenticated users and malformed application IDs or cursors", async () => {
  const unauthenticated = makeHandlers({ authError: "unauthenticated" });
  const unauthenticatedResponse = await unauthenticated.handlers.getTimeline(
    request(TIMELINE_PATH, "GET"),
    context(),
  );
  assert.equal(unauthenticatedResponse.status, 401);
  assertPrivateNoStore(unauthenticatedResponse);
  assert.equal(unauthenticated.calls.read, undefined);

  const { handlers, calls } = makeHandlers();
  const invalidId = await handlers.getTimeline(
    request(TIMELINE_PATH, "GET"),
    context("not-a-uuid"),
  );
  assert.equal(invalidId.status, 400);
  assert.equal(calls.read, undefined);

  const invalidCursor = await handlers.getTimeline(
    request(`${TIMELINE_PATH}?cursor=not-valid`, "GET"),
    context(),
  );
  assert.equal(invalidCursor.status, 400);
  assert.equal(calls.read, undefined);
});

test("POST appends a comment with the session actor and trimmed comment", async () => {
  const { handlers, calls } = makeHandlers({ user: reviewer });
  const response = await handlers.addComment(
    request(TIMELINE_PATH, "POST", {
      body: JSON.stringify({ comment: "  Shared update  " }),
    }),
    context(),
  );

  assert.equal(response.status, 201);
  assertPrivateNoStore(response);
  assert.deepEqual(calls.write, {
    principal: {
      id: reviewer.id,
      displayName: reviewer.displayName,
      email: reviewer.email,
      role: UserRole.REVIEWER,
    },
    applicationId: APPLICATION_ID,
    comment: "Shared update",
  });
  assert.deepEqual(await responseBody(response), {
    event: {
      type: TimelineEventType.COMMENT,
      createdAt: "2026-12-08T16:19:03.123Z",
      comment: "Shared update",
    },
  });
});

test("POST returns 401 when unauthenticated and 404 when the repository denies access", async () => {
  const unauthenticated = makeHandlers({ authError: "unauthenticated" });
  const unauthenticatedResponse = await unauthenticated.handlers.addComment(
    request(TIMELINE_PATH, "POST", { body: '{"comment":"Update"}' }),
    context(),
  );
  assert.equal(unauthenticatedResponse.status, 401);
  assertPrivateNoStore(unauthenticatedResponse);
  assert.equal(unauthenticated.calls.write, undefined);

  const unauthorized = makeHandlers({
    user: reviewer,
    repositoryOverrides: {
      async appendComment() {
        return null;
      },
    },
  });
  const unauthorizedResponse = await unauthorized.handlers.addComment(
    request(TIMELINE_PATH, "POST", { body: '{"comment":"Update"}' }),
    context(),
  );
  assert.equal(unauthorizedResponse.status, 404);
  assertPrivateNoStore(unauthorizedResponse);
  assert.deepEqual(await responseBody(unauthorizedResponse), {
    error: "Application timeline not found.",
  });
});

test("GET and POST deny removed, completed, and conflicted Reviewer assignments", async () => {
  const calls: {
    where?: Prisma.ReviewerAssignmentEpisodeWhereInput;
    lockedTables: string[];
    eventCreates: number;
  } = {
    lockedTables: [],
    eventCreates: 0,
  };
  let reviewerLookups = 0;
  const client: ApplicationTimelinePrismaClient = {
    grantApplication: {
      async findFirst() {
        return null;
      },
    },
    reviewerAssignmentEpisode: {
      async findFirst({ where }) {
        reviewerLookups += 1;
        calls.where = where;
        return null;
      },
    },
    timelineEvent: {
      async create() {
        calls.eventCreates += 1;
        return {
          createdAt: new Date("2026-12-08T16:19:03.123Z"),
          actor: { displayName: reviewer.displayName, email: reviewer.email },
        };
      },
    },
    async $queryRaw<T>(query: Prisma.Sql): Promise<T> {
      if (query.sql.includes('"grant_applications"')) {
        calls.lockedTables.push("grant_applications");
      } else if (query.sql.includes('"users"')) {
        calls.lockedTables.push("users");
      }
      return [] as T;
    },
    async $transaction<T>(
      work: (transaction: ApplicationTimelinePrismaClient) => Promise<T>,
    ): Promise<T> {
      return work(client);
    },
  };
  const service = createApplicationTimelineService(
    createApplicationTimelineRepository(client),
  );
  const handlers = createApplicationTimelineHandlers({
    async requireUser() {
      return reviewer;
    },
    service,
  });

  const readResponse = await handlers.getTimeline(
    request(TIMELINE_PATH, "GET"),
    context(),
  );
  const writeResponse = await handlers.addComment(
    request(TIMELINE_PATH, "POST", { body: '{"comment":"Update"}' }),
    context(),
  );

  assert.equal(readResponse.status, 404);
  assert.equal(writeResponse.status, 404);
  assertPrivateNoStore(readResponse);
  assertPrivateNoStore(writeResponse);
  assert.equal(reviewerLookups, 2);
  assert.deepEqual(calls.lockedTables, ["grant_applications", "users"]);
  assert.equal(calls.eventCreates, 0);
  assert.deepEqual(calls.where, {
    reviewerId: reviewer.id,
    removedAt: null,
    completedAt: null,
    application: {
      status: {
        in: [ApplicationStatus.ASSIGNED, ApplicationStatus.UNDER_REVIEW],
      },
      conflictDeclarations: { none: { reviewerId: reviewer.id } },
    },
    applicationId: APPLICATION_ID,
  });
});

test("POST requires a same-origin JSON request", async () => {
  const { handlers, calls } = makeHandlers();
  const crossOrigin = await handlers.addComment(
    request(TIMELINE_PATH, "POST", {
      body: '{"comment":"Update"}',
      origin: "http://attacker.test",
    }),
    context(),
  );
  assert.equal(crossOrigin.status, 403);
  assertPrivateNoStore(crossOrigin);

  const noOrigin = await handlers.addComment(
    request(TIMELINE_PATH, "POST", {
      body: '{"comment":"Update"}',
      origin: null,
    }),
    context(),
  );
  assert.equal(noOrigin.status, 403);

  const notJson = await handlers.addComment(
    request(TIMELINE_PATH, "POST", {
      body: '{"comment":"Update"}',
      contentType: "text/plain",
    }),
    context(),
  );
  assert.equal(notJson.status, 415);
  assertPrivateNoStore(notJson);

  const missingContentType = await handlers.addComment(
    request(TIMELINE_PATH, "POST", {
      body: '{"comment":"Update"}',
      contentType: null,
    }),
    context(),
  );
  assert.equal(missingContentType.status, 415);
  assertPrivateNoStore(missingContentType);
  assert.equal(calls.write, undefined);
});

test("POST returns bounded safe errors for malformed JSON and oversized bodies", async () => {
  const { handlers, calls } = makeHandlers();
  const invalidJson = await handlers.addComment(
    request(TIMELINE_PATH, "POST", { body: "{" }),
    context(),
  );
  assert.equal(invalidJson.status, 400);
  assertPrivateNoStore(invalidJson);

  const oversized = await handlers.addComment(
    request(TIMELINE_PATH, "POST", {
      body: "x".repeat(32 * 1024 + 1),
    }),
    context(),
  );
  assert.equal(oversized.status, 413);
  assertPrivateNoStore(oversized);
  assert.equal(calls.write, undefined);
});

test("POST rejects invalid comments and request-supplied actor IDs", async () => {
  const { handlers, calls } = makeHandlers();
  for (const body of [
    JSON.stringify({ comment: " \t " }),
    JSON.stringify({ comment: "x".repeat(5_001) }),
    JSON.stringify({ comment: 123 }),
    JSON.stringify({ comment: "Update", actorId: programOfficer.id }),
    JSON.stringify({ comment: "Update", ownerId: programOfficer.id }),
    JSON.stringify({ comment: "Update", reviewerId: reviewer.id }),
  ]) {
    const response = await handlers.addComment(
      request(TIMELINE_PATH, "POST", { body }),
      context(),
    );
    assert.equal(response.status, 400);
    assertPrivateNoStore(response);
  }
  assert.equal(calls.write, undefined);
});

test("unexpected errors are sanitized and every response is private", async () => {
  const secretError = "database URL and Prisma details must remain private";
  const { handlers } = makeHandlers({
    repositoryOverrides: {
      async listEvents() {
        throw new Error(secretError);
      },
    },
  });
  const response = await handlers.getTimeline(
    request(TIMELINE_PATH, "GET"),
    context(OTHER_APPLICATION_ID),
  );
  const body = JSON.stringify(await responseBody(response));

  assert.equal(response.status, 500);
  assertPrivateNoStore(response);
  assert.doesNotMatch(body, /database URL|Prisma details/);
});
