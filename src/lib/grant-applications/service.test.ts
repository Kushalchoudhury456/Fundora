import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApplicationStatus,
  DecisionOutcome,
  ReviewStatus,
  TimelineEventType,
  UserRole,
} from "@/generated/prisma/enums";
import { createApplicationHandlers } from "./handlers";
import {
  ApplicationNotFoundError,
  FundingRoundNotFoundError,
  createApplicationService,
  type JsonValue,
  type ApplicationRepository,
  type ApplicationTimelineEvent,
  type ApplicationTransaction,
  type ApplicationCreateData,
  type ApplicationLifecycleTransition,
  type ApplicationStatusUpdate,
  type FundingRoundOption,
  type GrantApplicationRecord,
  transitionApplicationStatusInTransaction,
} from "./service";
import type {
  ApplicationListQuery,
  ApplicationPatch,
} from "./validation";

const actorId = "00000000-0000-4000-8000-000000000010";
const otherActorId = "00000000-0000-4000-8000-000000000011";
const fundingRound: FundingRoundOption = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "2026 Community Grants",
};

function application(
  options: {
    id?: string;
    ownerId?: string;
    archivedAt?: string | null;
    amountRequested?: string;
    organizationName?: string;
    status?: ApplicationStatus;
    createdAt?: string;
    submissionDate?: string;
    hasOverdueAssignment?: boolean;
  } = {},
): {
  ownerId: string;
  hasOverdueAssignment: boolean;
  record: GrantApplicationRecord;
} {
  const ownerId = options.ownerId ?? actorId;
  return {
    ownerId,
    hasOverdueAssignment: options.hasOverdueAssignment ?? false,
    record: {
      id: options.id ?? "00000000-0000-4000-8000-000000000020",
      organizationName: options.organizationName ?? "Green Future Foundation",
      contactEmail: "grants@green.example",
      amountRequested: options.amountRequested ?? "125000.40",
      submissionDate: options.submissionDate ?? "2026-12-01",
      fundingRoundId: fundingRound.id,
      fundingRound,
      status: options.status ?? ApplicationStatus.SUBMITTED,
      archivedAt: options.archivedAt ?? null,
      createdAt: options.createdAt ?? "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
      decisionOutcome: null,
      decidedAt: null,
      decisionRationale: null,
    },
  };
}

function createMemoryRepository(
  initial: ReturnType<typeof application>[] = [],
) {
  const records = new Map(
    initial.map((stored) => [stored.record.id, stored]),
  );
  const timelineEvents: ApplicationTimelineEvent[] = [];
  const statusUpdates: Array<{
    id: string;
    ownerId: string;
    expectedStatus: ApplicationStatus;
    data: ApplicationStatusUpdate;
  }> = [];
  const fundingRounds = new Map([[fundingRound.id, fundingRound]]);
  let nextId = 30;
  let failTimelineWrite = false;
  let completedReviewCount = 0;
  let listedCurrentUtcDate: string | null = null;
  let transactionTail: Promise<void> = Promise.resolve();

  function cloneStored(
    stored: ReturnType<typeof application>,
  ): ReturnType<typeof application> {
    return {
      ownerId: stored.ownerId,
      hasOverdueAssignment: stored.hasOverdueAssignment,
      record: {
        ...stored.record,
        fundingRound: { ...stored.record.fundingRound },
      },
    };
  }

  const repository: ApplicationRepository = {
    async listFundingRounds() {
      return [...fundingRounds.values()];
    },
    async listApplications(
      ownerId: string,
      query: ApplicationListQuery,
      currentUtcDate: string,
    ) {
      listedCurrentUtcDate = currentUtcDate;
      const search = query.search.toLowerCase();
      const matching = [...records.values()]
        .filter((stored) => stored.ownerId === ownerId)
        .filter(
          (stored) =>
            !query.programOfficerId ||
            stored.ownerId === query.programOfficerId,
        )
        .filter(
          (stored) => !query.overdue || stored.hasOverdueAssignment,
        )
        .filter((stored) =>
          query.view === "archived"
            ? stored.record.archivedAt !== null
            : stored.record.archivedAt === null,
        )
        .filter(
          (stored) =>
            !query.fundingRoundId ||
            stored.record.fundingRoundId === query.fundingRoundId,
        )
        .filter(
          (stored) =>
            !query.status || stored.record.status === query.status,
        )
        .filter(
          (stored) =>
            !search ||
            stored.record.organizationName.toLowerCase().includes(search) ||
            stored.record.contactEmail.toLowerCase().includes(search),
        )
        .sort((left, right) => {
          const statusOrder = Object.values(ApplicationStatus);
          const compare = (a: GrantApplicationRecord, b: GrantApplicationRecord) => {
            switch (query.sort) {
              case "amountRequested":
                return Number(a.amountRequested) - Number(b.amountRequested);
              case "status":
                return statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status);
              case "organizationName":
                return a.organizationName.localeCompare(b.organizationName);
              case "submissionDate":
                return a.submissionDate.localeCompare(b.submissionDate);
              case "createdAt":
                return a.createdAt.localeCompare(b.createdAt);
            }
          };
          const primary = compare(left.record, right.record);
          return (
            (query.direction === "asc" ? primary : -primary) ||
            left.record.id.localeCompare(right.record.id)
          );
        });
      const start = (query.page - 1) * query.pageSize;
      return {
        applications: matching
          .slice(start, start + query.pageSize)
          .map(({ record }) => ({
            id: record.id,
            organizationName: record.organizationName,
            contactEmail: record.contactEmail,
            amountRequested: record.amountRequested,
            submissionDate: record.submissionDate,
            fundingRoundId: record.fundingRoundId,
            fundingRound: record.fundingRound,
            status: record.status,
            archivedAt: record.archivedAt,
            updatedAt: record.updatedAt,
          })),
        total: matching.length,
      };
    },
    async findOwnedApplication(id, ownerId) {
      const stored = records.get(id);
      return stored?.ownerId === ownerId
        ? cloneStored(stored).record
        : null;
    },
    async transaction<T>(
      work: (transaction: ApplicationTransaction) => Promise<T>,
    ): Promise<T> {
      let release!: () => void;
      const previousTransaction = transactionTail;
      transactionTail = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previousTransaction;

      try {
      const workingRecords = new Map(
        [...records.entries()].map(([id, stored]) => [id, cloneStored(stored)]),
      );
      const workingEvents = [...timelineEvents];

      const transaction: ApplicationTransaction = {
        async lockApplication() {},
        async findFundingRound(id) {
          return fundingRounds.get(id) ?? null;
        },
        async findOwnedApplication(id, ownerId) {
          const stored = workingRecords.get(id);
          return stored?.ownerId === ownerId
            ? cloneStored(stored).record
            : null;
        },
        async countCompletedReviews() {
          return completedReviewCount;
        },
        async updateOwnedApplicationStatus(
          id,
          ownerId,
          expectedStatus,
          data: ApplicationStatusUpdate,
        ) {
          const stored = workingRecords.get(id);
          if (
            !stored ||
            stored.ownerId !== ownerId ||
            stored.record.status !== expectedStatus ||
            stored.record.archivedAt !== null
          ) {
            return null;
          }
          statusUpdates.push({ id, ownerId, expectedStatus, data });
          stored.record = {
            ...stored.record,
            status: data.status,
            decisionOutcome: data.decisionOutcome,
            decidedAt: data.decidedAt,
            decisionRationale: data.decisionRationale,
            updatedAt: "2026-12-07T11:00:00.000Z",
          };
          return cloneStored(stored).record;
        },
        async createApplication(data: ApplicationCreateData) {
          const id = `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`;
          const round = fundingRounds.get(data.fundingRoundId);
          assert.ok(round);
          const created: GrantApplicationRecord = {
            id,
            organizationName: data.organizationName,
            contactEmail: data.contactEmail,
            amountRequested: data.amountRequested,
            submissionDate: data.submissionDate,
            fundingRoundId: data.fundingRoundId,
            fundingRound: round,
            status: ApplicationStatus.SUBMITTED,
            archivedAt: null,
            createdAt: "2026-12-07T10:00:00.000Z",
            updatedAt: "2026-12-07T10:00:00.000Z",
            decisionOutcome: null,
            decidedAt: null,
            decisionRationale: null,
          };
          workingRecords.set(id, {
            ownerId: data.ownerId,
            hasOverdueAssignment: false,
            record: created,
          });
          return created;
        },
        async updateOwnedApplication(id, ownerId, patch: ApplicationPatch) {
          const stored = workingRecords.get(id);
          if (!stored || stored.ownerId !== ownerId) {
            return null;
          }
          const round = patch.fundingRoundId
            ? fundingRounds.get(patch.fundingRoundId)
            : stored.record.fundingRound;
          assert.ok(round);
          stored.record = {
            ...stored.record,
            ...patch,
            fundingRoundId: patch.fundingRoundId ?? stored.record.fundingRoundId,
            fundingRound: round,
            updatedAt: "2026-12-07T11:00:00.000Z",
          };
          return cloneStored(stored).record;
        },
        async setArchiveStateIfCurrent(
          id,
          ownerId,
          expectedArchived,
          archivedAt,
        ) {
          const stored = workingRecords.get(id);
          if (
            !stored ||
            stored.ownerId !== ownerId ||
            Boolean(stored.record.archivedAt) !== expectedArchived
          ) {
            return false;
          }
          stored.record.archivedAt = archivedAt;
          stored.record.updatedAt = "2026-12-07T11:00:00.000Z";
          return true;
        },
        async createTimelineEvent(event) {
          if (failTimelineWrite) {
            throw new Error("Timeline storage unavailable.");
          }
          workingEvents.push(event);
        },
      };

      const result = await work(transaction);
      records.clear();
      for (const [id, stored] of workingRecords) {
        records.set(id, stored);
      }
      timelineEvents.splice(0, timelineEvents.length, ...workingEvents);
      return result;
      } finally {
        release();
      }
    },
  };

  return {
    repository,
    records,
    timelineEvents,
    statusUpdates,
    get listedCurrentUtcDate() {
      return listedCurrentUtcDate;
    },
    failTimelineWrite(value: boolean) {
      failTimelineWrite = value;
    },
    setCompletedReviewCount(value: number) {
      completedReviewCount = value;
    },
  };
}

function createInput(overrides: Partial<ApplicationCreateData> = {}) {
  return {
    organizationName: "Green Future Foundation",
    contactEmail: "grants@green.example",
    amountRequested: "9999999999.99",
    submissionDate: "2026-12-01",
    fundingRoundId: fundingRound.id,
    ...overrides,
  };
}

const activeQuery: ApplicationListQuery = {
  page: 1,
  pageSize: 25,
  search: "",
  programOfficerId: undefined,
  overdue: false,
  view: "active",
  sort: "createdAt",
  direction: "desc",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

test("creates applications with the authenticated owner and a transactional created event", async () => {
  const memory = createMemoryRepository();
  const service = createApplicationService(memory.repository);
  const created = await service.createApplication(actorId, createInput());

  assert.equal(created.amountRequested, "9999999999.99");
  assert.equal(memory.records.get(created.id)?.ownerId, actorId);
  assert.equal(memory.timelineEvents.length, 1);
  assert.equal(
    memory.timelineEvents[0].eventType,
    TimelineEventType.APPLICATION_CREATED,
  );
  assert.equal(memory.timelineEvents[0].actorId, actorId);
  assert.deepEqual(memory.timelineEvents[0].payload.fields, [
    "organizationName",
    "contactEmail",
    "amountRequested",
    "submissionDate",
    "fundingRoundId",
  ]);
});

test("rejects unknown funding rounds before persisting an application", async () => {
  const memory = createMemoryRepository();
  const service = createApplicationService(memory.repository);

  await assert.rejects(
    service.createApplication(
      actorId,
      createInput({ fundingRoundId: "00000000-0000-4000-8000-000000000099" }),
    ),
    FundingRoundNotFoundError,
  );
  assert.equal(memory.records.size, 0);
  assert.equal(memory.timelineEvents.length, 0);
});

test("rolls application creation back when the timeline event cannot be written", async () => {
  const memory = createMemoryRepository();
  const service = createApplicationService(memory.repository);
  memory.failTimelineWrite(true);

  await assert.rejects(
    service.createApplication(actorId, createInput()),
    /Timeline storage unavailable/,
  );
  assert.equal(memory.records.size, 0);
  assert.equal(memory.timelineEvents.length, 0);
});

test("rolls updates and archive state back with their timeline events", async () => {
  const initial = application();
  const memory = createMemoryRepository([initial]);
  const service = createApplicationService(memory.repository);
  memory.failTimelineWrite(true);

  await assert.rejects(
    service.updateApplication(actorId, initial.record.id, {
      organizationName: "Should not persist",
    }),
    /Timeline storage unavailable/,
  );
  assert.equal(
    memory.records.get(initial.record.id)?.record.organizationName,
    initial.record.organizationName,
  );
  assert.equal(memory.timelineEvents.length, 0);

  await assert.rejects(
    service.archiveApplication(actorId, initial.record.id),
    /Timeline storage unavailable/,
  );
  assert.equal(memory.records.get(initial.record.id)?.record.archivedAt, null);
  assert.equal(memory.timelineEvents.length, 0);
});

test("updates only changed fields and writes a privacy-conscious timeline event", async () => {
  const memory = createMemoryRepository([application()]);
  const service = createApplicationService(memory.repository);
  const updated = await service.updateApplication(
    actorId,
    "00000000-0000-4000-8000-000000000020",
    {
      organizationName: "Updated Foundation",
      contactEmail: "new-contact@green.example",
      amountRequested: "250000.00",
    },
  );

  assert.equal(updated.organizationName, "Updated Foundation");
  assert.equal(updated.contactEmail, "new-contact@green.example");
  assert.equal(memory.timelineEvents.length, 1);
  const event = memory.timelineEvents[0];
  assert.equal(event.eventType, TimelineEventType.APPLICATION_UPDATED);
  assert.deepEqual(event.payload.changedFields, [
    "organizationName",
    "contactEmail",
    "amountRequested",
  ]);
  const changes = asJsonObject(event.payload.changes);
  assert.deepEqual(changes.contactEmail, { changed: true });
  assert.deepEqual(changes.amountRequested, {
    before: "125000.40",
    after: "250000.00",
  });

  function asJsonObject(value: JsonValue | undefined): {
    [key: string]: JsonValue;
  } {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("Expected an object payload.");
    }
    return value;
  }
  assert.equal(JSON.stringify(event.payload).includes("new-contact"), false);
});

test("does not create an update event when normalized values are unchanged", async () => {
  const memory = createMemoryRepository([application()]);
  const service = createApplicationService(memory.repository);
  await service.updateApplication(
    actorId,
    "00000000-0000-4000-8000-000000000020",
    { amountRequested: "125000.4" },
  );

  assert.equal(memory.timelineEvents.length, 0);
});

test("hides another owner's application and rejects their updates", async () => {
  const foreign = application({ ownerId: otherActorId });
  const memory = createMemoryRepository([foreign]);
  const service = createApplicationService(memory.repository);
  const id = foreign.record.id;

  assert.equal(await service.getApplication(actorId, id), null);
  await assert.rejects(
    service.updateApplication(actorId, id, {
      organizationName: "Unauthorized update",
    }),
    ApplicationNotFoundError,
  );
  await assert.rejects(
    service.archiveApplication(actorId, id),
    ApplicationNotFoundError,
  );
  assert.equal(memory.timelineEvents.length, 0);
});

test("archives idempotently and restores without changing workflow status", async () => {
  const initial = application({ status: ApplicationStatus.UNDER_REVIEW });
  const memory = createMemoryRepository([initial]);
  const service = createApplicationService(memory.repository);
  const id = initial.record.id;

  const archived = await service.archiveApplication(actorId, id);
  assert.ok(archived.archivedAt);
  assert.equal(archived.status, ApplicationStatus.UNDER_REVIEW);
  assert.equal(memory.timelineEvents[0].eventType, TimelineEventType.APPLICATION_ARCHIVED);
  await service.archiveApplication(actorId, id);
  assert.equal(memory.timelineEvents.length, 1);

  const restored = await service.restoreApplication(actorId, id);
  assert.equal(restored.archivedAt, null);
  assert.equal(restored.status, ApplicationStatus.UNDER_REVIEW);
  assert.equal(memory.timelineEvents.length, 2);
  assert.equal(memory.timelineEvents[1].eventType, TimelineEventType.APPLICATION_RESTORED);
});

test("moves an assigned application into review and records the actor and status change", async () => {
  const initial = application({ status: ApplicationStatus.ASSIGNED });
  const memory = createMemoryRepository([initial]);
  const service = createApplicationService(memory.repository);

  const updated = await service.transitionApplicationStatus(
    actorId,
    initial.record.id,
    { status: ApplicationStatus.UNDER_REVIEW },
  );

  assert.equal(updated.status, ApplicationStatus.UNDER_REVIEW);
  assert.deepEqual(memory.timelineEvents[0], {
    applicationId: initial.record.id,
    actorId,
    eventType: TimelineEventType.STATUS_CHANGED,
    payload: {
      from: ApplicationStatus.ASSIGNED,
      to: ApplicationStatus.UNDER_REVIEW,
    },
  });
  assert.equal(memory.statusUpdates[0].ownerId, actorId);
  assert.equal(memory.statusUpdates[0].expectedStatus, ApplicationStatus.ASSIGNED);
});

test("provides the transaction-bound submitted-to-assigned transition for assignment creation", async () => {
  const initial = application({ status: ApplicationStatus.SUBMITTED });
  const memory = createMemoryRepository([initial]);

  const updated = await memory.repository.transaction((transaction) =>
    transitionApplicationStatusInTransaction(
      transaction,
      actorId,
      initial.record.id,
      { status: ApplicationStatus.ASSIGNED },
    ),
  );

  assert.equal(updated.status, ApplicationStatus.ASSIGNED);
  assert.deepEqual(memory.timelineEvents[0].payload, {
    from: ApplicationStatus.SUBMITTED,
    to: ApplicationStatus.ASSIGNED,
  });
});

test("decides an application with either outcome after three completed reviews", async () => {
  for (const decisionOutcome of [
    "FUNDED",
    "REJECTED",
  ] as const) {
    const initial = application({ status: ApplicationStatus.UNDER_REVIEW });
    const memory = createMemoryRepository([initial]);
    memory.setCompletedReviewCount(3);
    const service = createApplicationService(memory.repository);

    const updated = await service.transitionApplicationStatus(
      actorId,
      initial.record.id,
      {
        status: ApplicationStatus.DECIDED,
        decisionOutcome,
        decisionRationale: "Decision rationale.",
      },
    );

    assert.equal(updated.status, ApplicationStatus.DECIDED);
    assert.equal(updated.decisionOutcome, decisionOutcome);
    assert.ok(updated.decidedAt);
    assert.ok(Number.isFinite(Date.parse(updated.decidedAt)));
    assert.equal(updated.decisionRationale, "Decision rationale.");
    assert.equal(memory.statusUpdates[0].data.decidedById, actorId);
    assert.deepEqual(memory.timelineEvents[0].payload, {
      from: ApplicationStatus.UNDER_REVIEW,
      to: ApplicationStatus.DECIDED,
      decisionOutcome,
    });
  }
});

test("requires three completed reviews before deciding", async () => {
  for (const completedReviewCount of [0, 1, 2]) {
    const initial = application({ status: ApplicationStatus.UNDER_REVIEW });
    const memory = createMemoryRepository([initial]);
    memory.setCompletedReviewCount(completedReviewCount);
    const service = createApplicationService(memory.repository);

    await assert.rejects(
      service.transitionApplicationStatus(actorId, initial.record.id, {
        status: ApplicationStatus.DECIDED,
        decisionOutcome: "FUNDED",
        decisionRationale: null,
      }),
      /At least three completed reviews/,
    );
    assert.equal(
      memory.records.get(initial.record.id)?.record.status,
      ApplicationStatus.UNDER_REVIEW,
    );
    assert.equal(memory.timelineEvents.length, 0);
  }
});

test("rejects backward, skipped, repeated and terminal transitions", async () => {
  const invalidTransitions = [
    [ApplicationStatus.SUBMITTED, ApplicationStatus.UNDER_REVIEW],
    [ApplicationStatus.ASSIGNED, ApplicationStatus.DECIDED],
    [ApplicationStatus.UNDER_REVIEW, ApplicationStatus.ASSIGNED],
    [ApplicationStatus.ASSIGNED, ApplicationStatus.ASSIGNED],
    [ApplicationStatus.DECIDED, ApplicationStatus.DECIDED],
    [ApplicationStatus.DECIDED, ApplicationStatus.UNDER_REVIEW],
  ] as const;

  for (const [currentStatus, targetStatus] of invalidTransitions) {
    const initial = application({ status: currentStatus });
    const memory = createMemoryRepository([initial]);
    memory.setCompletedReviewCount(3);
    const transition: ApplicationLifecycleTransition =
      targetStatus === ApplicationStatus.DECIDED
        ? {
            status: ApplicationStatus.DECIDED,
            decisionOutcome: "FUNDED",
            decisionRationale: null,
          }
        : { status: targetStatus };

    await assert.rejects(
      memory.repository.transaction((transaction) =>
        transitionApplicationStatusInTransaction(
          transaction,
          actorId,
          initial.record.id,
          transition,
        ),
      ),
      /cannot move/,
    );
    assert.equal(memory.timelineEvents.length, 0);
  }
});

test("rejects transitions for another owner's or archived applications", async () => {
  const foreign = application({
    ownerId: otherActorId,
    status: ApplicationStatus.ASSIGNED,
  });
  const archived = application({
    id: "00000000-0000-4000-8000-000000000021",
    status: ApplicationStatus.ASSIGNED,
    archivedAt: "2026-12-07T10:00:00.000Z",
  });
  const memory = createMemoryRepository([foreign, archived]);
  const service = createApplicationService(memory.repository);

  await assert.rejects(
    service.transitionApplicationStatus(actorId, foreign.record.id, {
      status: ApplicationStatus.UNDER_REVIEW,
    }),
    ApplicationNotFoundError,
  );
  await assert.rejects(
    service.transitionApplicationStatus(actorId, archived.record.id, {
      status: ApplicationStatus.UNDER_REVIEW,
    }),
    /archived applications cannot change/i,
  );
  assert.equal(memory.timelineEvents.length, 0);
});

test("rolls a status update back if its timeline event cannot be written", async () => {
  const initial = application({ status: ApplicationStatus.ASSIGNED });
  const memory = createMemoryRepository([initial]);
  const service = createApplicationService(memory.repository);
  memory.failTimelineWrite(true);

  await assert.rejects(
    service.transitionApplicationStatus(actorId, initial.record.id, {
      status: ApplicationStatus.UNDER_REVIEW,
    }),
    /Timeline storage unavailable/,
  );
  assert.equal(
    memory.records.get(initial.record.id)?.record.status,
    ApplicationStatus.ASSIGNED,
  );
  assert.equal(memory.timelineEvents.length, 0);
});

test("serializes concurrent requests so a repeated transition cannot commit", async () => {
  const initial = application({ status: ApplicationStatus.ASSIGNED });
  const memory = createMemoryRepository([initial]);
  const service = createApplicationService(memory.repository);

  const results = await Promise.allSettled([
    service.transitionApplicationStatus(actorId, initial.record.id, {
      status: ApplicationStatus.UNDER_REVIEW,
    }),
    service.transitionApplicationStatus(actorId, initial.record.id, {
      status: ApplicationStatus.UNDER_REVIEW,
    }),
  ]);

  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  assert.equal(
    memory.records.get(initial.record.id)?.record.status,
    ApplicationStatus.UNDER_REVIEW,
  );
  assert.equal(memory.timelineEvents.length, 1);
});

test("active and archived lists remain separate and pagination is applied to results", async () => {
  const records = [
    application({
      id: "00000000-0000-4000-8000-000000000020",
      organizationName: "Green Future Foundation",
    }),
    application({
      id: "00000000-0000-4000-8000-000000000021",
      organizationName: "Blue Rivers",
      status: ApplicationStatus.UNDER_REVIEW,
    }),
    application({
      id: "00000000-0000-4000-8000-000000000022",
      organizationName: "Archived Green Network",
      archivedAt: "2026-12-07T11:00:00.000Z",
    }),
    application({
      id: "00000000-0000-4000-8000-000000000023",
      ownerId: otherActorId,
      organizationName: "Green private record",
    }),
  ];
  const service = createApplicationService(
    createMemoryRepository(records).repository,
  );

  const active = await service.listApplications(actorId, {
    ...activeQuery,
    pageSize: 1,
    search: "green",
  });
  assert.equal(active.pagination.total, 2);
  assert.equal(active.pagination.totalPages, 2);
  assert.equal(active.applications.length, 1);

  const activeNextPage = await service.listApplications(actorId, {
    ...activeQuery,
    page: 2,
    pageSize: 1,
    search: "green",
  });
  assert.equal(activeNextPage.applications.length, 1);

  const statusFiltered = await service.listApplications(actorId, {
    ...activeQuery,
    status: ApplicationStatus.SUBMITTED,
    fundingRoundId: fundingRound.id,
  });
  assert.equal(statusFiltered.pagination.total, 1);
  assert.equal(
    statusFiltered.applications[0].organizationName,
    "Green Future Foundation",
  );

  const archived = await service.listApplications(actorId, {
    ...activeQuery,
    view: "archived",
  });
  assert.equal(archived.pagination.total, 1);
  assert.equal(archived.applications[0].organizationName, "Archived Green Network");
});

test("overdue and owner filters combine before pagination and preserve owner isolation", async () => {
  const records = [
    application({
      id: "00000000-0000-4000-8000-000000000020",
      organizationName: "Green Overdue One",
      status: ApplicationStatus.UNDER_REVIEW,
      hasOverdueAssignment: true,
    }),
    application({
      id: "00000000-0000-4000-8000-000000000021",
      organizationName: "Green Overdue Two",
      status: ApplicationStatus.UNDER_REVIEW,
      hasOverdueAssignment: true,
    }),
    application({
      id: "00000000-0000-4000-8000-000000000022",
      organizationName: "Green Not Overdue",
      status: ApplicationStatus.UNDER_REVIEW,
    }),
    application({
      id: "00000000-0000-4000-8000-000000000023",
      ownerId: otherActorId,
      organizationName: "Green Other Owner",
      status: ApplicationStatus.UNDER_REVIEW,
      hasOverdueAssignment: true,
    }),
  ];
  const memory = createMemoryRepository(records);
  const service = createApplicationService(
    memory.repository,
    () => new Date("2026-12-09T16:00:00.000Z"),
  );
  const filteredQuery: ApplicationListQuery = {
    ...activeQuery,
    pageSize: 1,
    search: "green",
    status: ApplicationStatus.UNDER_REVIEW,
    programOfficerId: actorId,
    overdue: true,
  };

  const firstPage = await service.listApplications(actorId, filteredQuery);
  const secondPage = await service.listApplications(actorId, {
    ...filteredQuery,
    page: 2,
  });
  const otherOwnerFilter = await service.listApplications(actorId, {
    ...filteredQuery,
    programOfficerId: otherActorId,
  });

  assert.equal(firstPage.pagination.total, 2);
  assert.equal(firstPage.pagination.totalPages, 2);
  assert.equal(firstPage.applications.length, 1);
  assert.equal(secondPage.pagination.total, 2);
  assert.equal(secondPage.applications.length, 1);
  assert.notEqual(
    firstPage.applications[0].id,
    secondPage.applications[0].id,
  );
  assert.equal(otherOwnerFilter.pagination.total, 0);
  assert.deepEqual(otherOwnerFilter.applications, []);
  assert.equal(memory.listedCurrentUtcDate, "2026-12-09");
});

test("sorting orders every allowlisted field in both directions with an id tie-breaker", async () => {
  const idOf = (n: number) => `00000000-0000-4000-8000-0000000001${n}0`;
  const records = [
    application({
      id: idOf(1),
      organizationName: "Beta",
      amountRequested: "300.00",
      submissionDate: "2026-12-03",
      createdAt: "2026-12-01T10:00:00.000Z",
      status: ApplicationStatus.UNDER_REVIEW,
    }),
    application({
      id: idOf(2),
      organizationName: "Alpha",
      amountRequested: "100.00",
      submissionDate: "2026-12-01",
      createdAt: "2026-12-03T10:00:00.000Z",
      status: ApplicationStatus.SUBMITTED,
    }),
    application({
      id: idOf(3),
      organizationName: "Gamma",
      amountRequested: "200.00",
      submissionDate: "2026-12-02",
      createdAt: "2026-12-02T10:00:00.000Z",
      status: ApplicationStatus.DECIDED,
    }),
  ];
  const service = createApplicationService(
    createMemoryRepository(records).repository,
  );
  const ids = async (query: Partial<ApplicationListQuery>) =>
    (
      await service.listApplications(actorId, { ...activeQuery, ...query })
    ).applications.map((entry) => entry.id);

  assert.deepEqual(await ids({}), [idOf(2), idOf(3), idOf(1)]);
  const cases: Array<[ApplicationListQuery["sort"], string[]]> = [
    ["createdAt", [idOf(1), idOf(3), idOf(2)]],
    ["submissionDate", [idOf(2), idOf(3), idOf(1)]],
    ["amountRequested", [idOf(2), idOf(3), idOf(1)]],
    ["organizationName", [idOf(2), idOf(1), idOf(3)]],
    ["status", [idOf(2), idOf(1), idOf(3)]],
  ];
  for (const [sort, ascending] of cases) {
    assert.deepEqual(await ids({ sort, direction: "asc" }), ascending, sort);
    assert.deepEqual(
      await ids({ sort, direction: "desc" }),
      [...ascending].reverse(),
      sort,
    );
  }
});

test("sorting breaks ties by id, combines with filters, and stays stable across pages", async () => {
  const idOf = (n: number) => `00000000-0000-4000-8000-0000000002${n}0`;
  const records = [
    application({ id: idOf(3), organizationName: "Green C", amountRequested: "50.00" }),
    application({ id: idOf(1), organizationName: "Green A", amountRequested: "50.00" }),
    application({ id: idOf(2), organizationName: "Green B", amountRequested: "50.00" }),
    application({
      id: idOf(4),
      organizationName: "Other",
      amountRequested: "10.00",
      status: ApplicationStatus.UNDER_REVIEW,
    }),
  ];
  const service = createApplicationService(
    createMemoryRepository(records).repository,
  );
  const query = {
    ...activeQuery,
    search: "green",
    status: ApplicationStatus.SUBMITTED,
    sort: "amountRequested" as const,
    direction: "desc" as const,
    pageSize: 2,
  };

  const first = await service.listApplications(actorId, query);
  const second = await service.listApplications(actorId, { ...query, page: 2 });

  assert.equal(first.pagination.total, 3);
  assert.deepEqual(first.applications.map((entry) => entry.id), [idOf(1), idOf(2)]);
  assert.deepEqual(second.applications.map((entry) => entry.id), [idOf(3)]);
});

test(
  "PATCH updates a live application and inserts its timeline event transactionally",
  {
    skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1",
  },
  async () => {
    await import("dotenv/config");
    const [{ prisma }, { applicationRepository, createApplicationTransaction }] =
      await Promise.all([
        import("@/lib/prisma"),
        import("./prisma-repository"),
      ]);
    const applicationId = "78464917-d271-4c23-b7f0-2a927dd62202";
    const initial = await prisma.grantApplication.findUnique({
      where: { id: applicationId },
      select: { ownerId: true, organizationName: true },
    });
    assert.ok(initial, "The configured regression application must exist.");

    const actor = await prisma.user.findUnique({
      where: { id: initial.ownerId },
      select: {
        id: true,
        email: true,
        displayName: true,
        role: true,
        disabledAt: true,
      },
    });
    assert.ok(actor, "The application owner must exist.");
    assert.equal(actor.role, UserRole.PROGRAM_OFFICER);
    assert.equal(actor.disabledAt, null);
    const eventCountBefore = await prisma.timelineEvent.count({
      where: { applicationId },
    });

    class RollbackProbe extends Error {}

    await assert.rejects(
      prisma.$transaction(async (databaseTransaction) => {
        const transaction = createApplicationTransaction(databaseTransaction);
        const repository: ApplicationRepository = {
          listFundingRounds: () => applicationRepository.listFundingRounds(),
          listApplications: (ownerId, query, currentUtcDate) =>
            applicationRepository.listApplications(
              ownerId,
              query,
              currentUtcDate,
            ),
          findOwnedApplication: (id, ownerId) =>
            transaction.findOwnedApplication(id, ownerId),
          transaction: (work) => work(transaction),
        };
        const service = createApplicationService(repository);
        const handlers = createApplicationHandlers({
          requireProgramOfficer: async () => ({
            id: actor.id,
            email: actor.email,
            displayName: actor.displayName,
            role: actor.role,
          }),
          service,
        });
        const priorEventIds = new Set(
          (
            await databaseTransaction.timelineEvent.findMany({
              where: { applicationId },
              select: { id: true },
            })
          ).map((event) => event.id),
        );
        const updatedName = `${initial.organizationName} rollback probe`;
        const response = await handlers.update(
          new Request(`http://fundora.test/api/applications/${applicationId}`, {
            method: "PATCH",
            headers: {
              origin: "http://fundora.test",
              "content-type": "application/json",
            },
            body: JSON.stringify({ organizationName: updatedName }),
          }),
          { params: Promise.resolve({ applicationId }) },
        );
        const responseBody: unknown = await response.json();
        assert.equal(response.status, 200, JSON.stringify(responseBody));
        assert.ok(
          isRecord(responseBody) &&
            isRecord(responseBody.application) &&
            typeof responseBody.application.organizationName === "string",
        );
        assert.equal(
          responseBody.application.organizationName,
          updatedName,
        );

        const newEvent = (
          await databaseTransaction.timelineEvent.findMany({
            where: {
              applicationId,
              actorId: actor.id,
              eventType: TimelineEventType.APPLICATION_UPDATED,
            },
            orderBy: { createdAt: "desc" },
          })
        ).find((event) => !priorEventIds.has(event.id));
        assert.ok(newEvent, "PATCH must create an update timeline event.");
        assert.deepEqual(newEvent.payload, {
          changedFields: ["organizationName"],
          changes: {
            organizationName: {
              before: initial.organizationName,
              after: updatedName,
            },
          },
        });

        throw new RollbackProbe("Leave the Neon test application unchanged.");
      }),
      (error: unknown) => error instanceof RollbackProbe,
    );

    const unchanged = await prisma.grantApplication.findUnique({
      where: { id: applicationId },
      select: { organizationName: true },
    });
    assert.equal(unchanged?.organizationName, initial.organizationName);
    assert.equal(
      await prisma.timelineEvent.count({ where: { applicationId } }),
      eventCountBefore,
    );
  },
);

test(
  "Neon lifecycle transition locks, updates, and audits atomically with rollback",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    const [{ prisma }, { createApplicationTransaction }] = await Promise.all([
      import("@/lib/prisma"),
      import("./prisma-repository"),
    ]);
    const candidate = await prisma.grantApplication.findFirst({
      where: {
        status: ApplicationStatus.ASSIGNED,
        archivedAt: null,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        ownerId: true,
        status: true,
        decisionOutcome: true,
        decidedAt: true,
        decidedById: true,
        decisionRationale: true,
      },
    });
    assert.ok(candidate, "The database needs an active assigned application.");
    const eventCountBefore = await prisma.timelineEvent.count({
      where: { applicationId: candidate.id },
    });

    class RollbackProbe extends Error {}

    await assert.rejects(
      prisma.$transaction(
        async (databaseTransaction) => {
          const transaction = createApplicationTransaction(databaseTransaction);
          const updated = await transitionApplicationStatusInTransaction(
            transaction,
            candidate.ownerId,
            candidate.id,
            { status: ApplicationStatus.UNDER_REVIEW },
          );
          assert.equal(updated.status, ApplicationStatus.UNDER_REVIEW);
          const databaseRow =
            await databaseTransaction.grantApplication.findUnique({
              where: { id: candidate.id },
              select: { status: true, decidedAt: true, decidedById: true },
            });
          assert.deepEqual(databaseRow, {
            status: ApplicationStatus.UNDER_REVIEW,
            decidedAt: null,
            decidedById: null,
          });
          const event = await databaseTransaction.timelineEvent.findFirst({
            where: {
              applicationId: candidate.id,
              actorId: candidate.ownerId,
              eventType: TimelineEventType.STATUS_CHANGED,
            },
            orderBy: { createdAt: "desc" },
          });
          assert.deepEqual(event?.payload, {
            from: ApplicationStatus.ASSIGNED,
            to: ApplicationStatus.UNDER_REVIEW,
          });
          throw new RollbackProbe();
        },
        { maxWait: 10_000, timeout: 15_000 },
      ),
      RollbackProbe,
    );

    let signalLockAcquired!: () => void;
    const lockAcquired = new Promise<void>((resolve) => {
      signalLockAcquired = resolve;
    });
    let releaseLock!: () => void;
    const lockGate = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const holder = prisma
      .$transaction(
        async (databaseTransaction) => {
          await createApplicationTransaction(
            databaseTransaction,
          ).lockApplication(candidate.id);
          signalLockAcquired();
          await lockGate;
          throw new RollbackProbe();
        },
        { maxWait: 10_000, timeout: 15_000 },
      )
      .catch((error: unknown) => {
        if (!(error instanceof RollbackProbe)) {
          throw error;
        }
      });
    await lockAcquired;

    let transitionFinished = false;
    const waitingTransition = prisma
      .$transaction(
        async (databaseTransaction) => {
          await transitionApplicationStatusInTransaction(
            createApplicationTransaction(databaseTransaction),
            candidate.ownerId,
            candidate.id,
            { status: ApplicationStatus.UNDER_REVIEW },
          );
          transitionFinished = true;
          throw new RollbackProbe();
        },
        { maxWait: 10_000, timeout: 15_000 },
      )
      .catch((error: unknown) => {
        if (!(error instanceof RollbackProbe)) {
          throw error;
        }
      });

    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(transitionFinished, false);
    releaseLock();
    await Promise.all([holder, waitingTransition]);
    assert.equal(transitionFinished, true);

    const unchanged = await prisma.grantApplication.findUnique({
      where: { id: candidate.id },
      select: {
        status: true,
        decisionOutcome: true,
        decidedAt: true,
        decidedById: true,
        decisionRationale: true,
      },
    });
    assert.deepEqual(unchanged, {
      status: candidate.status,
      decisionOutcome: candidate.decisionOutcome,
      decidedAt: candidate.decidedAt,
      decidedById: candidate.decidedById,
      decisionRationale: candidate.decisionRationale,
    });
    assert.equal(
      await prisma.timelineEvent.count({
        where: { applicationId: candidate.id },
      }),
      eventCountBefore,
    );
  },
);

test(
  "Neon decision transition checks completed reviews and rolls metadata back atomically",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    const [{ prisma }, { createApplicationTransaction }] = await Promise.all([
      import("@/lib/prisma"),
      import("./prisma-repository"),
    ]);
    const candidates = await prisma.grantApplication.findMany({
      where: {
        status: ApplicationStatus.UNDER_REVIEW,
        archivedAt: null,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, ownerId: true },
    });
    let candidate: (typeof candidates)[number] | undefined;
    for (const applicationCandidate of candidates) {
      const completedReviewCount = await prisma.review.count({
        where: {
          applicationId: applicationCandidate.id,
          status: ReviewStatus.COMPLETED,
        },
      });
      if (completedReviewCount >= 3) {
        candidate = applicationCandidate;
        break;
      }
    }
    assert.ok(
      candidate,
      "The database needs an active under-review application with three completed reviews.",
    );
    const before = await prisma.grantApplication.findUnique({
      where: { id: candidate.id },
      select: {
        status: true,
        decisionOutcome: true,
        decidedAt: true,
        decidedById: true,
        decisionRationale: true,
      },
    });
    const eventCountBefore = await prisma.timelineEvent.count({
      where: { applicationId: candidate.id },
    });

    class RollbackProbe extends Error {}

    await assert.rejects(
      prisma.$transaction(
        async (databaseTransaction) => {
          const updated = await transitionApplicationStatusInTransaction(
            createApplicationTransaction(databaseTransaction),
            candidate.ownerId,
            candidate.id,
            {
              status: ApplicationStatus.DECIDED,
              decisionOutcome: DecisionOutcome.REJECTED,
              decisionRationale: "Neon decision rollback probe.",
            },
          );
          assert.equal(updated.status, ApplicationStatus.DECIDED);
          assert.equal(updated.decisionOutcome, DecisionOutcome.REJECTED);
          const databaseRow =
            await databaseTransaction.grantApplication.findUnique({
              where: { id: candidate.id },
              select: {
                status: true,
                decisionOutcome: true,
                decidedAt: true,
                decidedById: true,
                decisionRationale: true,
              },
            });
          assert.equal(databaseRow?.status, ApplicationStatus.DECIDED);
          assert.equal(databaseRow?.decisionOutcome, DecisionOutcome.REJECTED);
          assert.ok(databaseRow?.decidedAt);
          assert.equal(databaseRow?.decidedById, candidate.ownerId);
          assert.equal(
            databaseRow?.decisionRationale,
            "Neon decision rollback probe.",
          );
          const event = await databaseTransaction.timelineEvent.findFirst({
            where: {
              applicationId: candidate.id,
              actorId: candidate.ownerId,
              eventType: TimelineEventType.STATUS_CHANGED,
            },
            orderBy: { createdAt: "desc" },
          });
          assert.deepEqual(event?.payload, {
            from: ApplicationStatus.UNDER_REVIEW,
            to: ApplicationStatus.DECIDED,
            decisionOutcome: DecisionOutcome.REJECTED,
          });
          throw new RollbackProbe();
        },
        { maxWait: 10_000, timeout: 15_000 },
      ),
      RollbackProbe,
    );

    assert.deepEqual(
      await prisma.grantApplication.findUnique({
        where: { id: candidate.id },
        select: {
          status: true,
          decisionOutcome: true,
          decidedAt: true,
          decidedById: true,
          decisionRationale: true,
        },
      }),
      before,
    );
    assert.equal(
      await prisma.timelineEvent.count({
        where: { applicationId: candidate.id },
      }),
      eventCountBefore,
    );
  },
);
