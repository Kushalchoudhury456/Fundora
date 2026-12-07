import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApplicationStatus,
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
  type FundingRoundOption,
  type GrantApplicationRecord,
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
  } = {},
): { ownerId: string; record: GrantApplicationRecord } {
  const ownerId = options.ownerId ?? actorId;
  return {
    ownerId,
    record: {
      id: options.id ?? "00000000-0000-4000-8000-000000000020",
      organizationName: options.organizationName ?? "Green Future Foundation",
      contactEmail: "grants@green.example",
      amountRequested: options.amountRequested ?? "125000.40",
      submissionDate: "2026-12-01",
      fundingRoundId: fundingRound.id,
      fundingRound,
      status: options.status ?? ApplicationStatus.SUBMITTED,
      archivedAt: options.archivedAt ?? null,
      createdAt: "2026-12-01T10:00:00.000Z",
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
  const fundingRounds = new Map([[fundingRound.id, fundingRound]]);
  let nextId = 30;
  let failTimelineWrite = false;

  function cloneStored(
    stored: ReturnType<typeof application>,
  ): ReturnType<typeof application> {
    return {
      ownerId: stored.ownerId,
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
    ) {
      const search = query.search.toLowerCase();
      const matching = [...records.values()]
        .filter((stored) => stored.ownerId === ownerId)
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
        .sort(
          (left, right) =>
            right.record.createdAt.localeCompare(left.record.createdAt) ||
            left.record.id.localeCompare(right.record.id),
        );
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
      const workingRecords = new Map(
        [...records.entries()].map(([id, stored]) => [id, cloneStored(stored)]),
      );
      const workingEvents = [...timelineEvents];

      const transaction: ApplicationTransaction = {
        async findFundingRound(id) {
          return fundingRounds.get(id) ?? null;
        },
        async findOwnedApplication(id, ownerId) {
          const stored = workingRecords.get(id);
          return stored?.ownerId === ownerId
            ? cloneStored(stored).record
            : null;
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
          workingRecords.set(id, { ownerId: data.ownerId, record: created });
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
    },
  };

  return {
    repository,
    records,
    timelineEvents,
    failTimelineWrite(value: boolean) {
      failTimelineWrite = value;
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
  view: "active",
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
          listApplications: (ownerId, query) =>
            applicationRepository.listApplications(ownerId, query),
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
