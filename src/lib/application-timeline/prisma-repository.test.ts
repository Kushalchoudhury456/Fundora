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
  createApplicationTimelineRepository,
  type ApplicationTimelinePrismaClient,
} from "./prisma-repository";
import type { TimelinePrincipal } from "./types";
import { parseTimelineCursor } from "./validation";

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

type MockRow = {
  id: string;
  eventType: string;
  payload: Prisma.JsonValue | null;
  createdAt: string;
  actorDisplayName: string;
  actorEmail?: string | null;
  organizationName?: string | null;
  contactEmail?: string | null;
  blindReviewEnabled?: boolean | null;
};

function eventId(value: number): string {
  return `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
}

function createMockClient(options: {
  ownsApplication?: boolean;
  reviewerHasAccess?: boolean;
  blindReviewEnabled?: boolean;
  rows?: MockRow[][];
  createdAt?: Date;
} = {}) {
  const calls: {
    ownerWhere?: Prisma.GrantApplicationWhereInput;
    reviewerWhere?: Prisma.ReviewerAssignmentEpisodeWhereInput;
    queries: Prisma.Sql[];
    transactionOptions: Array<{ isolationLevel?: Prisma.TransactionIsolationLevel } | undefined>;
    createData?: {
      applicationId: string;
      actorId: string;
      eventType: typeof TimelineEventType.COMMENT;
      payload: Prisma.InputJsonValue;
    };
    operations: string[];
  } = {
    queries: [],
    transactionOptions: [],
    operations: [],
  };
  const rowBatches = [...(options.rows ?? [[]])];

  const client: ApplicationTimelinePrismaClient = {
    grantApplication: {
      async findFirst({ where }) {
        calls.ownerWhere = where;
        calls.operations.push("owner-lookup");
        return options.ownsApplication === false
          ? null
          : {
              id: "application-1",
              organizationName: "Evergreen Foundation",
              contactEmail: "grants@example.test",
              fundingRound: {
                blindReviewEnabled: options.blindReviewEnabled ?? false,
              },
            };
      },
    },
    reviewerAssignmentEpisode: {
      async findFirst({ where }) {
        calls.reviewerWhere = where;
        calls.operations.push("reviewer-lookup");
        return options.reviewerHasAccess === false
          ? null
          : { id: "assignment-1" };
      },
    },
    timelineEvent: {
      async create({ data }) {
        calls.createData = data;
        calls.operations.push("event-create");
        return {
          createdAt: options.createdAt ?? new Date("2026-12-08T16:19:03.123Z"),
          actor: {
            displayName: "Database Display Name",
            email: "commenter@example.test",
          },
        };
      },
    },
    async $queryRaw<T>(query: Prisma.Sql): Promise<T> {
      calls.queries.push(query);
      calls.operations.push("raw-query");
      return (rowBatches.shift() ?? []) as T;
    },
    async $transaction<T>(
      work: (transaction: ApplicationTimelinePrismaClient) => Promise<T>,
      transactionOptions?: {
        isolationLevel?: Prisma.TransactionIsolationLevel;
      },
    ): Promise<T> {
      calls.transactionOptions.push(transactionOptions);
      return work(client);
    },
  };

  return { client, calls };
}

const owner: TimelinePrincipal = {
  id: "00000000-0000-4000-8000-000000000010",
  displayName: "Owner",
  email: "owner@fundora.test",
  role: UserRole.PROGRAM_OFFICER,
};

const reviewer: TimelinePrincipal = {
  id: "00000000-0000-4000-8000-000000000020",
  displayName: "Reviewer",
  email: "reviewer@fundora.test",
  role: UserRole.REVIEWER,
};

test("owner-scopes reads without excluding archived applications", async () => {
  const { client, calls } = createMockClient();
  const repository = createApplicationTimelineRepository(client);

  const page = await repository.listEvents(owner, "application-1", null);

  assert.deepEqual(calls.ownerWhere, {
    id: "application-1",
    ownerId: owner.id,
  });
  assert.deepEqual(page, { events: [], nextCursor: null });
  assert.equal(
    calls.transactionOptions[0]?.isolationLevel,
    Prisma.TransactionIsolationLevel.RepeatableRead,
  );
});

test("reviewer reads use the shared active-assignment and COI eligibility predicate", async () => {
  const { client, calls } = createMockClient();
  const repository = createApplicationTimelineRepository(client);

  await repository.listEvents(reviewer, "application-1", null);

  assert.deepEqual(calls.reviewerWhere, {
    reviewerId: reviewer.id,
    removedAt: null,
    completedAt: null,
    application: {
      status: { in: [ApplicationStatus.ASSIGNED, ApplicationStatus.UNDER_REVIEW] },
      conflictDeclarations: { none: { reviewerId: reviewer.id } },
    },
    applicationId: "application-1",
  });
});

test("returns no timeline for removed, completed, conflicted, or otherwise ineligible assignments", async () => {
  for (const reason of ["removed", "completed", "conflicted", "wrong-status"]) {
    const { client, calls } = createMockClient({ reviewerHasAccess: false });
    const repository = createApplicationTimelineRepository(client);

    assert.equal(
      await repository.listEvents(reviewer, `application-${reason}`, null),
      null,
    );
    assert.equal(calls.queries.length, 0);
    assert.equal(calls.reviewerWhere?.removedAt, null);
    assert.equal(calls.reviewerWhere?.completedAt, null);
    assert.deepEqual(
      calls.reviewerWhere?.application?.conflictDeclarations,
      { none: { reviewerId: reviewer.id } },
    );
  }
});

test("projects only approved fields and does not expose ids, payloads, emails, or COI details", async () => {
  const rows: MockRow[] = [
    {
      id: eventId(5),
      eventType: TimelineEventType.APPLICATION_CREATED,
      payload: { contactEmail: "private@example.test" },
      createdAt: "2026-12-08T16:19:03.123456Z",
      actorDisplayName: "Owner",
    },
    {
      id: eventId(4),
      eventType: TimelineEventType.STATUS_CHANGED,
      payload: {
        from: ApplicationStatus.SUBMITTED,
        to: ApplicationStatus.ASSIGNED,
        decisionOutcome: "REJECTED",
        email: "private@example.test",
      },
      createdAt: "2026-12-08T16:19:03.123456Z",
      actorDisplayName: "Owner",
    },
    {
      id: eventId(3),
      eventType: TimelineEventType.REVIEWER_ASSIGNED,
      payload: {
        reviewerId: "internal-reviewer-id",
        email: "private@example.test",
        coiReason: "private reason",
      },
      createdAt: "2026-12-08T16:19:03.123456Z",
      actorDisplayName: "Owner",
    },
    {
      id: eventId(2),
      eventType: TimelineEventType.REVIEWER_REMOVED,
      payload: { reviewerId: "internal-reviewer-id", reason: "program_officer" },
      createdAt: "2026-12-08T16:19:03.123456Z",
      actorDisplayName: "Owner",
    },
    {
      id: eventId(1),
      eventType: TimelineEventType.COMMENT,
      payload: {
        comment: "Shared progress",
        email: "private@example.test",
        reviewerId: "internal-reviewer-id",
      },
      createdAt: "2026-12-08T16:19:03.123456Z",
      actorDisplayName: "Reviewer Name",
    },
  ];
  const { client, calls } = createMockClient({ rows: [rows] });
  const repository = createApplicationTimelineRepository(client);

  const page = await repository.listEvents(owner, "application-1", null);

  assert.deepEqual(
    page?.events.map((event) => event.type),
    [
      TimelineEventType.APPLICATION_CREATED,
      TimelineEventType.STATUS_CHANGED,
      TimelineEventType.REVIEWER_ASSIGNED,
      TimelineEventType.REVIEWER_REMOVED,
      TimelineEventType.COMMENT,
    ],
  );
  assert.deepEqual(page?.events[1], {
    type: TimelineEventType.STATUS_CHANGED,
    createdAt: "2026-12-08T16:19:03.123456Z",
    from: ApplicationStatus.SUBMITTED,
    to: ApplicationStatus.ASSIGNED,
  });
  assert.deepEqual(page?.events[2], {
    type: TimelineEventType.REVIEWER_ASSIGNED,
    createdAt: "2026-12-08T16:19:03.123456Z",
  });
  assert.deepEqual(page?.events[3], {
    type: TimelineEventType.REVIEWER_REMOVED,
    createdAt: "2026-12-08T16:19:03.123456Z",
  });
  assert.deepEqual(page?.events[4], {
    type: TimelineEventType.COMMENT,
    createdAt: "2026-12-08T16:19:03.123456Z",
    comment: "Shared progress",
    authorDisplayName: "Reviewer Name",
  });
  assert.doesNotMatch(JSON.stringify(page), /private@example|coiReason|internal-reviewer-id/);
  assert.ok(page?.events.every((event) => !("id" in event) && !("payload" in event)));

  const query = calls.queries[0];
  assert.ok(query);
  assert.match(query.sql, /"eventType"::text IN/);
  assert.match(query.sql, /ORDER BY event\."createdAt" DESC, event\."id" DESC/);
  const queryValues = new Set(query.values);
  const approvedEventTypes = [
    TimelineEventType.APPLICATION_CREATED,
    TimelineEventType.STATUS_CHANGED,
    TimelineEventType.REVIEWER_ASSIGNED,
    TimelineEventType.REVIEWER_REMOVED,
    TimelineEventType.COMMENT,
  ];
  for (const eventType of approvedEventTypes) {
    assert.ok(queryValues.has(eventType));
  }
  for (const eventType of Object.values(TimelineEventType)) {
    if (!approvedEventTypes.includes(eventType as (typeof approvedEventTypes)[number])) {
      assert.equal(queryValues.has(eventType), false);
    }
  }
});

test("reviewer timelines redact applicant and commenter identities without exposing authorship", async () => {
  const rows: MockRow[] = [
    {
      id: eventId(2),
      eventType: TimelineEventType.COMMENT,
      payload: {
        comment:
          "Evergreen Foundation, GRANTS@EXAMPLE.TEST, and Review Author (review-author@fundora.test, external@example.org).",
      },
      createdAt: "2026-12-08T16:19:04.123456Z",
      actorDisplayName: "Review Author",
      actorEmail: "review-author@fundora.test",
      organizationName: "Evergreen Foundation",
      contactEmail: "grants@example.test",
      blindReviewEnabled: true,
    },
    {
      id: eventId(1),
      eventType: TimelineEventType.COMMENT,
      payload: {
        comment:
          "Program Officer noted Evergreen Foundation; grants@example.test.",
      },
      createdAt: "2026-12-08T16:19:03.123456Z",
      actorDisplayName: "Program Officer",
      actorEmail: "officer@fundora.test",
      organizationName: "Evergreen Foundation",
      contactEmail: "grants@example.test",
      blindReviewEnabled: true,
    },
  ];
  const originalHistory = structuredClone(rows);
  const { client } = createMockClient({
    rows: [
      rows.map((row) => ({ ...row, blindReviewEnabled: true })),
    ],
    blindReviewEnabled: true,
  });
  const repository = createApplicationTimelineRepository(client);

  const page = await repository.listEvents(reviewer, "application-1", null);
  const serialized = JSON.stringify(page);

  assert.deepEqual(
    page?.events.map((event) =>
      event.type === TimelineEventType.COMMENT ? event.comment : "",
    ),
    [
      "[redacted], [redacted], and [redacted] ([redacted], [redacted]).",
      "[redacted] noted [redacted]; [redacted].",
    ],
  );
  assert.doesNotMatch(
    serialized,
    /Evergreen Foundation|grants@example\.test|Review Author|review-author@fundora\.test|Program Officer|officer@fundora\.test|authorDisplayName|actorId|reviewerId/,
  );
  assert.deepEqual(rows, originalHistory);
});

test("non-blind reviewer timeline preserves applicant identity but masks commenter identity", async () => {
  const rows: MockRow[] = [
    {
      id: eventId(1),
      eventType: TimelineEventType.COMMENT,
      payload: {
        comment:
          "Evergreen Foundation grants@example.test Reviewer Name reviewer@fundora.test external@example.org",
      },
      createdAt: "2026-12-08T16:19:03.123456Z",
      actorDisplayName: "Reviewer Name",
      actorEmail: "reviewer@fundora.test",
      organizationName: "Evergreen Foundation",
      contactEmail: "grants@example.test",
      blindReviewEnabled: false,
    },
  ];
  const { client } = createMockClient({
    rows: [rows],
    blindReviewEnabled: false,
  });
  const repository = createApplicationTimelineRepository(client);

  const page = await repository.listEvents(reviewer, "application-1", null);

  assert.deepEqual(page?.events, [
    {
      type: TimelineEventType.COMMENT,
      createdAt: "2026-12-08T16:19:03.123456Z",
      comment:
        "Evergreen Foundation grants@example.test [redacted] [redacted] external@example.org",
    },
  ]);
});

test("fails explicitly when an approved event has a malformed payload", async () => {
  const { client } = createMockClient({
    rows: [
      [
        {
          id: eventId(1),
          eventType: TimelineEventType.STATUS_CHANGED,
          payload: { from: "unknown", to: ApplicationStatus.ASSIGNED },
          createdAt: "2026-12-08T16:19:03.123456Z",
          actorDisplayName: "Owner",
        },
      ],
    ],
  });
  const repository = createApplicationTimelineRepository(client);

  await assert.rejects(
    repository.listEvents(owner, "application-1", null),
    /status timeline event has an invalid payload/,
  );
});

test("paginates by microsecond timestamp and id without duplicating equal-time rows", async () => {
  const timestamp = "2026-12-08T16:19:03.123456Z";
  const firstRows = Array.from({ length: 51 }, (_, index) => {
    const id = eventId(51 - index);
    return {
      id,
      eventType:
        (51 - index) % 2 === 0
          ? TimelineEventType.APPLICATION_CREATED
          : TimelineEventType.STATUS_CHANGED,
      payload:
        (51 - index) % 2 === 0
          ? null
          : {
              from: ApplicationStatus.SUBMITTED,
              to: ApplicationStatus.ASSIGNED,
            },
      createdAt: timestamp,
      actorDisplayName: "Owner",
    };
  });
  const secondRows: MockRow[] = [
    {
      id: eventId(1),
      eventType: TimelineEventType.STATUS_CHANGED,
      payload: {
        from: ApplicationStatus.SUBMITTED,
        to: ApplicationStatus.ASSIGNED,
      },
      createdAt: timestamp,
      actorDisplayName: "Owner",
    },
  ];
  const { client, calls } = createMockClient({ rows: [firstRows, secondRows] });
  const repository = createApplicationTimelineRepository(client);

  const firstPage = await repository.listEvents(owner, "application-1", null);
  const cursor = parseTimelineCursor(
    firstPage?.nextCursor ?? null,
    "application-1",
  );
  assert.ok(cursor);
  assert.equal(firstPage?.events.length, 50);
  assert.deepEqual(cursor, { createdAt: timestamp, id: eventId(2) });

  const secondPage = await repository.listEvents(owner, "application-1", cursor);
  const allTypes = [
    ...firstPage!.events.map((event) => event.type),
    ...secondPage!.events.map((event) => event.type),
  ];
  assert.equal(allTypes.length, 51);
  assert.deepEqual(
    allTypes,
    [...firstRows.slice(0, 50), ...secondRows].map((row) => row.eventType),
  );
  assert.deepEqual(secondPage?.events, [
    {
      type: TimelineEventType.STATUS_CHANGED,
      createdAt: timestamp,
      from: ApplicationStatus.SUBMITTED,
      to: ApplicationStatus.ASSIGNED,
    },
  ]);
  assert.match(calls.queries[1]?.sql ?? "", /event\."createdAt" </);
  assert.match(calls.queries[1]?.sql ?? "", /event\."id" </);
  assert.ok(calls.queries[1]?.values.includes(timestamp));
  assert.ok(calls.queries[1]?.values.includes(eventId(2)));
});

test("appends a comment using the authenticated actor and a safe event projection", async () => {
  const { client, calls } = createMockClient();
  const repository = createApplicationTimelineRepository(client);

  const event = await repository.appendComment(
    owner,
    "application-1",
    "Validated comment",
  );

  assert.deepEqual(calls.createData, {
    applicationId: "application-1",
    actorId: owner.id,
    eventType: TimelineEventType.COMMENT,
    payload: { comment: "Validated comment" },
  });
  assert.deepEqual(event, {
    type: TimelineEventType.COMMENT,
    createdAt: "2026-12-08T16:19:03.123Z",
    comment: "Validated comment",
    authorDisplayName: "Database Display Name",
  });
  assert.equal("id" in (event ?? {}), false);
  assert.equal("payload" in (event ?? {}), false);
});

test("blind reviewer comment writes preserve stored text but return masked text without author metadata", async () => {
  const { client, calls } = createMockClient({ blindReviewEnabled: true });
  const repository = createApplicationTimelineRepository(client);
  const storedComment =
    "Evergreen Foundation, grants@example.test, Database Display Name, commenter@example.test.";

  const event = await repository.appendComment(
    reviewer,
    "application-1",
    storedComment,
  );

  assert.equal(
    (calls.createData?.payload as { comment: string }).comment,
    storedComment,
  );
  assert.deepEqual(event, {
    type: TimelineEventType.COMMENT,
    createdAt: "2026-12-08T16:19:03.123Z",
    comment: "[redacted], [redacted], [redacted], [redacted].",
  });
  assert.doesNotMatch(JSON.stringify(event), /reviewerId|reviewer@fundora\.test|Database Display Name|commenter@example\.test/);
});

test("rechecks reviewer eligibility after application-then-reviewer locks before appending", async () => {
  const { client, calls } = createMockClient({ reviewerHasAccess: false });
  const repository = createApplicationTimelineRepository(client);

  assert.equal(
    await repository.appendComment(reviewer, "application-1", "Update"),
    null,
  );
  assert.equal(calls.createData, undefined);
  assert.equal(calls.operations[0], "raw-query");
  assert.equal(calls.queries[0]?.sql.includes('"grant_applications"'), true);
  assert.equal(calls.queries[1]?.sql.includes('"users"'), true);
  assert.equal(calls.operations[2], "reviewer-lookup");
});
