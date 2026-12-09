import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  ApplicationStatus,
  ReviewStatus,
  TimelineEventType,
  UserRole,
} from "@/generated/prisma/enums";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  AssignmentNotDismissibleError,
  AssignmentNotFoundError,
  AssignmentNotRemovableError,
  createAssignmentService,
  ReviewerAlreadyReviewedError,
  type AssignmentRepository,
} from "./service";

type SubmittedFixture = {
  applicationId: string;
  programOfficerId: string;
  reviewerId: string;
};

async function findSubmittedFixture(
  prisma: typeof import("@/lib/prisma").prisma,
): Promise<SubmittedFixture | null> {
  const [applications, reviewers] = await Promise.all([
    prisma.grantApplication.findMany({
      where: {
        status: ApplicationStatus.SUBMITTED,
        archivedAt: null,
        owner: { role: UserRole.PROGRAM_OFFICER, disabledAt: null },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 50,
      select: { id: true, ownerId: true },
    }),
    prisma.user.findMany({
      where: { role: UserRole.REVIEWER, disabledAt: null },
      orderBy: { id: "asc" },
      take: 50,
      select: { id: true },
    }),
  ]);

  for (const application of applications) {
    for (const reviewer of reviewers) {
      const [activeAssignment, conflict, activeCount] = await Promise.all([
        prisma.reviewerAssignmentEpisode.findFirst({
          where: {
            applicationId: application.id,
            reviewerId: reviewer.id,
            removedAt: null,
            completedAt: null,
          },
          select: { id: true },
        }),
        prisma.conflictDeclaration.findUnique({
          where: {
            applicationId_reviewerId: {
              applicationId: application.id,
              reviewerId: reviewer.id,
            },
          },
          select: { id: true },
        }),
        prisma.reviewerAssignmentEpisode.count({
          where: {
            reviewerId: reviewer.id,
            removedAt: null,
            completedAt: null,
          },
        }),
      ]);
      if (!activeAssignment && !conflict && activeCount < 5) {
        return {
          applicationId: application.id,
          programOfficerId: application.ownerId,
          reviewerId: reviewer.id,
        };
      }
    }
  }
  return null;
}

type ActiveAssignmentFixture = {
  id: string;
  applicationId: string;
  programOfficerId: string;
  dueDate: string;
  dueDateRevision: number;
};

async function findActiveAssignmentFixture(
  prisma: typeof import("@/lib/prisma").prisma,
): Promise<ActiveAssignmentFixture | null> {
  const assignments = await prisma.reviewerAssignmentEpisode.findMany({
    where: {
      removedAt: null,
      completedAt: null,
      application: {
        archivedAt: null,
        owner: { role: UserRole.PROGRAM_OFFICER, disabledAt: null },
      },
    },
    orderBy: [{ assignedAt: "asc" }, { id: "asc" }],
    take: 50,
    select: {
      id: true,
      applicationId: true,
      dueDate: true,
      dueDateRevision: true,
      application: { select: { ownerId: true } },
    },
  });
  const assignment = assignments[0];
  return assignment
    ? {
        id: assignment.id,
        applicationId: assignment.applicationId,
        programOfficerId: assignment.application.ownerId,
        dueDate: assignment.dueDate.toISOString().slice(0, 10),
        dueDateRevision: assignment.dueDateRevision,
      }
    : null;
}

async function findArchivedActiveAssignmentFixture(
  prisma: typeof import("@/lib/prisma").prisma,
): Promise<ActiveAssignmentFixture | null> {
  const assignments = await prisma.reviewerAssignmentEpisode.findMany({
    where: {
      removedAt: null,
      completedAt: null,
      application: {
        archivedAt: { not: null },
        owner: { role: UserRole.PROGRAM_OFFICER, disabledAt: null },
      },
    },
    orderBy: [{ assignedAt: "asc" }, { id: "asc" }],
    take: 1,
    select: {
      id: true,
      applicationId: true,
      dueDate: true,
      dueDateRevision: true,
      application: { select: { ownerId: true } },
    },
  });
  const assignment = assignments[0];
  return assignment
    ? {
        id: assignment.id,
        applicationId: assignment.applicationId,
        programOfficerId: assignment.application.ownerId,
        dueDate: assignment.dueDate.toISOString().slice(0, 10),
        dueDateRevision: assignment.dueDateRevision,
      }
    : null;
}

test(
  "Neon assignment transaction transitions and audits atomically with rollback",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    const [{ prisma }, { assignmentRepository, createAssignmentTransaction }] =
      await Promise.all([
        import("@/lib/prisma"),
        import("./prisma-repository"),
      ]);
    const fixture = await findSubmittedFixture(prisma);
    assert.ok(
      fixture,
      "The database needs an eligible reviewer and an unassigned SUBMITTED application.",
    );

    const before = await prisma.grantApplication.findUniqueOrThrow({
      where: { id: fixture.applicationId },
      select: { status: true },
    });
    const assignmentEventsBefore = await prisma.timelineEvent.count({
      where: {
        applicationId: fixture.applicationId,
        eventType: TimelineEventType.REVIEWER_ASSIGNED,
      },
    });
    const statusEventsBefore = await prisma.timelineEvent.count({
      where: {
        applicationId: fixture.applicationId,
        eventType: TimelineEventType.STATUS_CHANGED,
      },
    });
    let createdAssignmentId = "";
    class RollbackProbe extends Error {}

    await assert.rejects(
      prisma.$transaction(
        async (databaseTransaction) => {
          const repository: AssignmentRepository = {
            ...assignmentRepository,
            transaction: (work) =>
              work(createAssignmentTransaction(databaseTransaction)),
          };
          const created = await createAssignmentService(repository).createAssignment(
            fixture.programOfficerId,
            fixture.applicationId,
            { reviewerId: fixture.reviewerId, dueDate: "2099-12-31" },
          );
          createdAssignmentId = created.id;

          assert.equal(
            (
              await databaseTransaction.grantApplication.findUniqueOrThrow({
                where: { id: fixture.applicationId },
                select: { status: true },
              })
            ).status,
            ApplicationStatus.ASSIGNED,
          );
          const assignmentEvent =
            await databaseTransaction.timelineEvent.findFirst({
              where: {
                applicationId: fixture.applicationId,
                assignmentEpisodeId: created.id,
                eventType: TimelineEventType.REVIEWER_ASSIGNED,
              },
              select: { actorId: true, payload: true },
            });
          assert.deepEqual(assignmentEvent, {
            actorId: fixture.programOfficerId,
            payload: {
              reviewerId: fixture.reviewerId,
              dueDate: "2099-12-31",
            },
          });
          const statusEvent =
            await databaseTransaction.timelineEvent.findFirst({
              where: {
                applicationId: fixture.applicationId,
                eventType: TimelineEventType.STATUS_CHANGED,
                actorId: fixture.programOfficerId,
              },
              orderBy: { createdAt: "desc" },
              select: { payload: true },
            });
          assert.deepEqual(statusEvent?.payload, {
            from: ApplicationStatus.SUBMITTED,
            to: ApplicationStatus.ASSIGNED,
          });
          throw new RollbackProbe();
        },
        { maxWait: 10_000, timeout: 15_000 },
      ),
      RollbackProbe,
    );

    assert.ok(createdAssignmentId);
    const [after, assignmentEventsAfter, statusEventsAfter, assignment] =
      await Promise.all([
        prisma.grantApplication.findUniqueOrThrow({
          where: { id: fixture.applicationId },
          select: { status: true },
        }),
        prisma.timelineEvent.count({
          where: {
            applicationId: fixture.applicationId,
            eventType: TimelineEventType.REVIEWER_ASSIGNED,
          },
        }),
        prisma.timelineEvent.count({
          where: {
            applicationId: fixture.applicationId,
            eventType: TimelineEventType.STATUS_CHANGED,
          },
        }),
        prisma.reviewerAssignmentEpisode.findFirst({
          where: { id: createdAssignmentId },
          select: { id: true },
        }),
      ]);
    assert.equal(after.status, before.status);
    assert.equal(assignmentEventsAfter, assignmentEventsBefore);
    assert.equal(statusEventsAfter, statusEventsBefore);
    assert.equal(assignment, null);
  },
);

test(
  "Neon rejects due-date changes for archived applications without writes",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async (context) => {
    await import("dotenv/config");
    const [{ prisma }, { assignmentRepository }] = await Promise.all([
      import("@/lib/prisma"),
      import("./prisma-repository"),
    ]);
    const {
      ArchivedApplicationAssignmentError,
      createAssignmentService,
    } = await import("./service");
    const fixture = await findArchivedActiveAssignmentFixture(prisma);
    if (!fixture) {
      context.skip(
        "The database needs an active assignment on an archived application.",
      );
      return;
    }

    const newDueDate =
      fixture.dueDate === "2099-12-30" ? "2099-12-29" : "2099-12-30";
    const [before, eventsBefore] = await Promise.all([
      prisma.reviewerAssignmentEpisode.findUniqueOrThrow({
        where: { id: fixture.id },
        select: { dueDate: true, dueDateRevision: true },
      }),
      prisma.timelineEvent.count({
        where: { assignmentEpisodeId: fixture.id },
      }),
    ]);
    await assert.rejects(
      createAssignmentService(assignmentRepository).updateAssignmentDueDate(
        fixture.programOfficerId,
        fixture.applicationId,
        fixture.id,
        { dueDate: newDueDate },
      ),
      ArchivedApplicationAssignmentError,
    );

    const [after, eventsAfter] = await Promise.all([
      prisma.reviewerAssignmentEpisode.findUniqueOrThrow({
        where: { id: fixture.id },
        select: { dueDate: true, dueDateRevision: true },
      }),
      prisma.timelineEvent.count({
        where: { assignmentEpisodeId: fixture.id },
      }),
    ]);
    assert.deepEqual(after, before);
    assert.equal(eventsAfter, eventsBefore);
  },
);

test(
  "Neon assignment removal and its timeline event roll back atomically",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    const [{ prisma }, { assignmentRepository, createAssignmentTransaction }] =
      await Promise.all([
        import("@/lib/prisma"),
        import("./prisma-repository"),
      ]);
    const { createAssignmentService } = await import("./service");
    const fixture = await findActiveAssignmentFixture(prisma);
    assert.ok(
      fixture,
      "The database needs an active assignment owned by an enabled Program Officer.",
    );

    const [before, eventsBefore] = await Promise.all([
      prisma.reviewerAssignmentEpisode.findUniqueOrThrow({
        where: { id: fixture.id },
        select: { removedAt: true, completedAt: true },
      }),
      prisma.timelineEvent.count({
        where: {
          assignmentEpisodeId: fixture.id,
          eventType: TimelineEventType.REVIEWER_REMOVED,
        },
      }),
    ]);
    class RollbackProbe extends Error {}

    await assert.rejects(
      prisma.$transaction(
        async (databaseTransaction) => {
          const repository: AssignmentRepository = {
            ...assignmentRepository,
            transaction: (work) =>
              work(createAssignmentTransaction(databaseTransaction)),
          };
          const removed = await createAssignmentService(repository).removeAssignment(
            fixture.programOfficerId,
            fixture.applicationId,
            fixture.id,
          );
          assert.ok(removed.removedAt);
          assert.equal(removed.completedAt, null);

          const event = await databaseTransaction.timelineEvent.findFirst({
            where: {
              applicationId: fixture.applicationId,
              assignmentEpisodeId: fixture.id,
              eventType: TimelineEventType.REVIEWER_REMOVED,
            },
            orderBy: { createdAt: "desc" },
            select: {
              applicationId: true,
              actorId: true,
              assignmentEpisodeId: true,
              payload: true,
            },
          });
          assert.deepEqual(event, {
            applicationId: fixture.applicationId,
            actorId: fixture.programOfficerId,
            assignmentEpisodeId: fixture.id,
            payload: { reason: "program_officer" },
          });
          throw new RollbackProbe();
        },
        { maxWait: 10_000, timeout: 15_000 },
      ),
      RollbackProbe,
    );

    const [after, eventsAfter] = await Promise.all([
      prisma.reviewerAssignmentEpisode.findUniqueOrThrow({
        where: { id: fixture.id },
        select: { removedAt: true, completedAt: true },
      }),
      prisma.timelineEvent.count({
        where: {
          assignmentEpisodeId: fixture.id,
          eventType: TimelineEventType.REVIEWER_REMOVED,
        },
      }),
    ]);
    assert.deepEqual(after, before);
    assert.equal(eventsAfter, eventsBefore);
  },
);

test(
  "Neon due-date revision and timeline writes roll back atomically",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async (context) => {
    await import("dotenv/config");
    const [{ prisma }, { assignmentRepository, createAssignmentTransaction }] =
      await Promise.all([
        import("@/lib/prisma"),
        import("./prisma-repository"),
      ]);
    const eventTypeExists = await prisma.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (
        SELECT 1
        FROM pg_type t
        JOIN pg_enum e ON e.enumtypid = t.oid
        WHERE t.typname = 'TimelineEventType'
          AND e.enumlabel = 'DUE_DATE_CHANGED'
      ) AS "exists"
    `;
    if (!eventTypeExists[0]?.exists) {
      context.skip(
        "Apply the due-date timeline-event migration before running this Neon probe.",
      );
      return;
    }

    const { createAssignmentService } = await import("./service");
    const fixture = await findActiveAssignmentFixture(prisma);
    assert.ok(
      fixture,
      "The database needs an active assignment owned by an enabled Program Officer.",
    );

    const newDueDate =
      fixture.dueDate === "2099-12-30" ? "2099-12-29" : "2099-12-30";
    const eventsBefore = await prisma.timelineEvent.count({
      where: {
        assignmentEpisodeId: fixture.id,
        eventType: TimelineEventType.DUE_DATE_CHANGED,
      },
    });
    class RollbackProbe extends Error {}

    await assert.rejects(
      prisma.$transaction(
        async (databaseTransaction) => {
          const repository: AssignmentRepository = {
            ...assignmentRepository,
            transaction: (work) =>
              work(createAssignmentTransaction(databaseTransaction)),
          };
          const updated = await createAssignmentService(repository)
            .updateAssignmentDueDate(
              fixture.programOfficerId,
              fixture.applicationId,
              fixture.id,
              { dueDate: newDueDate },
            );
          assert.equal(updated.dueDate, newDueDate);
          assert.equal(updated.dueDateRevision, fixture.dueDateRevision + 1);

          const event = await databaseTransaction.timelineEvent.findFirst({
            where: {
              assignmentEpisodeId: fixture.id,
              eventType: TimelineEventType.DUE_DATE_CHANGED,
            },
            orderBy: { createdAt: "desc" },
            select: {
              applicationId: true,
              actorId: true,
              assignmentEpisodeId: true,
              payload: true,
            },
          });
          assert.deepEqual(event, {
            applicationId: fixture.applicationId,
            actorId: fixture.programOfficerId,
            assignmentEpisodeId: fixture.id,
            payload: {
              previousDueDate: fixture.dueDate,
              newDueDate,
              dueDateRevision: fixture.dueDateRevision + 1,
            },
          });
          throw new RollbackProbe();
        },
        { maxWait: 10_000, timeout: 15_000 },
      ),
      RollbackProbe,
    );

    const [after, eventsAfter] = await Promise.all([
      prisma.reviewerAssignmentEpisode.findUniqueOrThrow({
        where: { id: fixture.id },
        select: { dueDate: true, dueDateRevision: true },
      }),
      prisma.timelineEvent.count({
        where: {
          assignmentEpisodeId: fixture.id,
          eventType: TimelineEventType.DUE_DATE_CHANGED,
        },
      }),
    ]);
    assert.equal(after.dueDate.toISOString().slice(0, 10), fixture.dueDate);
    assert.equal(after.dueDateRevision, fixture.dueDateRevision);
    assert.equal(eventsAfter, eventsBefore);
  },
);

// ---------------------------------------------------------------------------
// Opt-in real-PostgreSQL concurrency test. It COMMITS rows (the schema forbids
// deleting assignment episodes and timeline events), so it may only run on the
// disposable Neon branch. Run it with `npm run test:concurrency`.
// ---------------------------------------------------------------------------

const CONCURRENCY_BRANCH_HOST =
  "ep-shy-mountain-bigen194.c-5.ap-southeast-1.aws.neon.tech";
const OBSERVATION_TIMEOUT_MS = 20_000;
const POLL_INTERVAL_MS = 100;
const SETTLE_TIMEOUT_MS = 20_000;
const DISCONNECT_TIMEOUT_MS = 5_000;
// Worst case: 3 observation waits + 2 settle waits (main and cleanup) +
// disconnects + setup, which stays below this test timeout.
const CONCURRENCY_TEST_TIMEOUT_MS = 180_000;

function assertDisposableConcurrencyBranch(): void {
  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    let hostname = "";
    try {
      hostname = new URL(process.env[name] ?? "").hostname;
    } catch {
      // Treated as a mismatch below; the value is never printed.
    }
    if (hostname !== CONCURRENCY_BRANCH_HOST) {
      throw new Error(
        `${name} must target the disposable concurrency-test Neon branch; refusing to run.`,
      );
    }
  }
}

const R10_DISMISSAL_CONCURRENCY_BRANCH_HOST =
  "ep-spring-waterfall-bi5os0ob.c-5.ap-southeast-1.aws.neon.tech";

function assertR10DismissalConcurrencyBranch(): void {
  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    let hostname = "";
    try {
      hostname = new URL(process.env[name] ?? "").hostname;
    } catch {
      // Treated as a mismatch below; the value is never printed.
    }
    if (hostname !== R10_DISMISSAL_CONCURRENCY_BRANCH_HOST) {
      throw new Error(
        `${name} must target the R10 disposable concurrency-test Neon branch; refusing to run.`,
      );
    }
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  milliseconds: number,
  label: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Timed out after ${milliseconds}ms: ${label}`)),
      milliseconds,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function createDeferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type Settled<T> =
  | { status: "fulfilled"; value: T }
  | { status: "rejected"; reason: unknown };

function settle<T>(promise: Promise<T>): Promise<Settled<T>> {
  return promise.then(
    (value) => ({ status: "fulfilled" as const, value }),
    (reason: unknown) => ({ status: "rejected" as const, reason }),
  );
}

async function pollUntil<T>(
  probe: () => Promise<T | null>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await probe();
    if (result !== null) {
      return result;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for: ${label}`);
}

async function backendPid(client: Prisma.TransactionClient | PrismaClient) {
  const rows = await client.$queryRaw<Array<{ pid: number }>>`
    SELECT pg_backend_pid()::int AS pid
  `;
  return rows[0].pid;
}

test(
  "Neon concurrent-removal-race: one removal wins across separate backends",
  {
    skip:
      process.env.FUNDORA_DATABASE_INTEGRATION !== "1" ||
      process.env.FUNDORA_DATABASE_CONCURRENCY !== "1",
    timeout: CONCURRENCY_TEST_TIMEOUT_MS,
  },
  async () => {
    await import("dotenv/config");
    assertDisposableConcurrencyBranch();

    const [{ PrismaClient: PrismaClientConstructor }, { PrismaNeon }] =
      await Promise.all([
        import("@/generated/prisma/client"),
        import("@prisma/adapter-neon"),
      ]);
    const { assignmentRepository, createAssignmentTransaction } = await import(
      "./prisma-repository"
    );
    const connectionString = process.env.DATABASE_URL as string;
    // Each client owns its own adapter and pool, so each gets its own
    // PostgreSQL connection(s): setup, transaction A, transaction B, observer.
    const newClient = () =>
      new PrismaClientConstructor({
        adapter: new PrismaNeon({ connectionString }),
      });
    const setupClient = newClient();
    const clientA = newClient();
    const clientB = newClient();
    const observer = newClient();

    function repositoryFor(
      client: PrismaClient,
      hooks: {
        onStart?: (pid: number) => void;
        afterLockApplication?: () => Promise<void>;
      } = {},
    ): AssignmentRepository {
      return {
        ...assignmentRepository,
        transaction<T>(
          work: Parameters<AssignmentRepository["transaction"]>[0] extends (
            transaction: infer Transaction,
          ) => Promise<unknown>
            ? (transaction: Transaction) => Promise<T>
            : never,
        ): Promise<T> {
          return client.$transaction(
            async (databaseTransaction) => {
              hooks.onStart?.(await backendPid(databaseTransaction));
              const real = createAssignmentTransaction(databaseTransaction);
              return work({
                ...real,
                async lockApplication(id: string) {
                  await real.lockApplication(id);
                  await hooks.afterLockApplication?.();
                },
              });
            },
            { maxWait: 10_000, timeout: 40_000 },
          );
        },
      };
    }

    const gateA = createDeferred();
    const aHoldsLock = createDeferred();
    const pidAKnown = createDeferred<number>();
    const pidBKnown = createDeferred<number>();
    let resultA: Promise<Settled<unknown>> | undefined;
    let resultB: Promise<Settled<unknown>> | undefined;

    try {
      const [programOfficer, reviewers, fundingRound] = await Promise.all([
        setupClient.user.findFirst({
          where: { role: UserRole.PROGRAM_OFFICER, disabledAt: null },
          orderBy: { id: "asc" },
          select: { id: true },
        }),
        setupClient.user.findMany({
          where: { role: UserRole.REVIEWER, disabledAt: null },
          orderBy: { id: "asc" },
          take: 50,
          select: { id: true },
        }),
        setupClient.fundingRound.findFirst({
          orderBy: { id: "asc" },
          select: { id: true },
        }),
      ]);
      assert.ok(programOfficer, "The branch needs an enabled Program Officer.");
      assert.ok(fundingRound, "The branch needs a funding round.");
      let reviewerId: string | null = null;
      for (const candidate of reviewers) {
        const active = await setupClient.reviewerAssignmentEpisode.count({
          where: { reviewerId: candidate.id, removedAt: null, completedAt: null },
        });
        if (active < 5) {
          reviewerId = candidate.id;
          break;
        }
      }
      assert.ok(reviewerId, "The branch needs an enabled Reviewer with capacity.");

      const marker = `R5-CONCURRENCY-TEST-${crypto.randomUUID()}`;
      const application = await setupClient.grantApplication.create({
        data: {
          organizationName: marker,
          contactEmail: `${marker.toLowerCase()}@fundora.test`,
          amountRequested: "1000.00",
          submissionDate: new Date(new Date().toISOString().slice(0, 10)),
          fundingRoundId: fundingRound.id,
          ownerId: programOfficer.id,
          status: ApplicationStatus.SUBMITTED,
        },
        select: { id: true },
      });
      const created = await createAssignmentService(
        repositoryFor(setupClient),
      ).createAssignment(programOfficer.id, application.id, {
        reviewerId,
        dueDate: "2099-12-31",
      });

      const serviceA = createAssignmentService(
        repositoryFor(clientA, {
          onStart: pidAKnown.resolve,
          async afterLockApplication() {
            // A now holds the application-row lock and keeps it until released.
            aHoldsLock.resolve();
            await gateA.promise;
          },
        }),
      );
      const serviceB = createAssignmentService(
        repositoryFor(clientB, { onStart: pidBKnown.resolve }),
      );

      resultA = settle(
        serviceA.removeAssignment(programOfficer.id, application.id, created.id),
      );
      await withTimeout(aHoldsLock.promise, OBSERVATION_TIMEOUT_MS, "A to lock");
      const pidA = await withTimeout(
        pidAKnown.promise,
        OBSERVATION_TIMEOUT_MS,
        "A to record its backend pid",
      );

      let bSettled = false;
      resultB = settle(
        serviceB.removeAssignment(programOfficer.id, application.id, created.id),
      );
      void resultB.then(() => {
        bSettled = true;
      });
      const pidB = await withTimeout(
        pidBKnown.promise,
        OBSERVATION_TIMEOUT_MS,
        "B to start its transaction",
      );
      const observerPid = await backendPid(observer);
      assert.equal(new Set([pidA, pidB, observerPid]).size, 3);

      // Observe real PostgreSQL lock waiting before A is allowed to finish.
      await pollUntil(
        async () => {
          if (bSettled) {
            throw new Error("B finished before it was observed waiting on A.");
          }
          const [activity] = await observer.$queryRaw<
            Array<{
              waitEventType: string | null;
              query: string;
              blockers: number[];
            }>
          >`
            SELECT wait_event_type AS "waitEventType",
                   query,
                   pg_blocking_pids(pid)::int[] AS blockers
            FROM pg_stat_activity
            WHERE pid = ${pidB}
          `;
          const [ungranted] = await observer.$queryRaw<Array<{ count: number }>>`
            SELECT count(*)::int AS count
            FROM pg_locks
            WHERE pid = ${pidB} AND NOT granted
          `;
          return activity &&
            activity.waitEventType === "Lock" &&
            activity.blockers.includes(pidA) &&
            activity.query.includes("grant_applications") &&
            activity.query.includes("FOR UPDATE") &&
            ungranted.count > 0
            ? true
            : null;
        },
        OBSERVATION_TIMEOUT_MS,
        "B to wait on A's application-row lock",
      );

      gateA.resolve();
      const [settledA, settledB] = await withTimeout(
        Promise.all([resultA, resultB]),
        SETTLE_TIMEOUT_MS,
        "both removals to settle",
      );

      assert.equal(settledA.status, "fulfilled");
      assert.equal(settledB.status, "rejected");
      assert.ok(
        settledB.status === "rejected" &&
          settledB.reason instanceof AssignmentNotRemovableError,
        "The competing removal should see the committed removal.",
      );

      const [episode, events] = await Promise.all([
        observer.reviewerAssignmentEpisode.findUnique({
          where: { id: created.id },
          select: { removedAt: true, completedAt: true },
        }),
        observer.timelineEvent.findMany({
          where: {
            assignmentEpisodeId: created.id,
            eventType: TimelineEventType.REVIEWER_REMOVED,
          },
          select: { actorId: true, applicationId: true, payload: true },
        }),
      ]);
      assert.ok(episode, "The assignment episode must remain in history.");
      assert.ok(episode.removedAt);
      assert.equal(episode.completedAt, null);
      assert.deepEqual(events, [
        {
          actorId: programOfficer.id,
          applicationId: application.id,
          payload: { reason: "program_officer" },
        },
      ]);
    } finally {
      gateA.resolve();
      await Promise.allSettled([
        withTimeout(
          Promise.all([resultA, resultB]),
          SETTLE_TIMEOUT_MS,
          "transactions to end during cleanup",
        ),
      ]);
      await Promise.allSettled(
        [setupClient, clientA, clientB, observer].map((client, index) =>
          withTimeout(
            client.$disconnect(),
            DISCONNECT_TIMEOUT_MS,
            `disconnect client ${index}`,
          ),
        ),
      );
    }
  },
);

// The disposable endpoint is available only to the two R10 probes that verify
// the runtime identity before entering their rollback-only fixture transactions.
const DEVELOPMENT_BRANCH_HOST =
  "ep-blue-flower-biu7tawa.c-5.ap-southeast-1.aws.neon.tech";
const DISPOSABLE_R10_BRANCH_HOST =
  "ep-crimson-sun-biotpt32.c-5.ap-southeast-1.aws.neon.tech";
const DISPOSABLE_R10_TEST_FLAG = "FUNDORA_ALLOW_DISPOSABLE_NEON_TESTS";
const REVIEW_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

class RollbackProbe extends Error {}

function assertDevelopmentBranch(
  allowDisposableR10Branch = false,
): "development" | "disposable-r10" {
  let target: "development" | "disposable-r10" | null = null;
  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    let hostname = "";
    try {
      hostname = new URL(process.env[name] ?? "").hostname;
    } catch {
      // An unset or malformed value fails the check below.
    }

    const currentTarget =
      hostname === DEVELOPMENT_BRANCH_HOST
        ? "development"
        : allowDisposableR10Branch &&
            process.env[DISPOSABLE_R10_TEST_FLAG] === "1" &&
            hostname === DISPOSABLE_R10_BRANCH_HOST
          ? "disposable-r10"
          : null;
    if (currentTarget === null || (target !== null && target !== currentTarget)) {
      throw new Error(
        `${name} is not an allowed integration-test database; refusing to run.`,
      );
    }
    target = currentTarget;
  }

  if (target === null) {
    throw new Error("No integration-test database target was verified.");
  }
  return target;
}

async function assertDisposableR10RuntimeIdentity(
  prisma: PrismaClient,
): Promise<void> {
  const hostname = new URL(process.env.DATABASE_URL ?? "").hostname;
  if (hostname !== DISPOSABLE_R10_BRANCH_HOST) {
    throw new Error("Prisma DATABASE_URL is not the approved disposable endpoint.");
  }

  const [identity] = await prisma.$queryRaw<
    Array<{ databaseName: string; databaseUser: string }>
  >`
    SELECT
      current_database()::text AS "databaseName",
      current_user::text AS "databaseUser"
  `;
  if (
    identity?.databaseName !== "neondb" ||
    identity?.databaseUser !== "neondb_owner"
  ) {
    throw new Error("Prisma is connected to an unexpected disposable database identity.");
  }
}

test("integration database guard preserves development and gates the exact disposable host", () => {
  const previous = {
    databaseUrl: process.env.DATABASE_URL,
    directUrl: process.env.DIRECT_URL,
    disposableFlag: process.env[DISPOSABLE_R10_TEST_FLAG],
  };
  const restore = (name: string, value: string | undefined) => {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  };

  try {
    const developmentUrl = `postgresql://${DEVELOPMENT_BRANCH_HOST}/neondb`;
    const disposableUrl = `postgresql://${DISPOSABLE_R10_BRANCH_HOST}/neondb`;
    process.env.DATABASE_URL = developmentUrl;
    process.env.DIRECT_URL = developmentUrl;
    delete process.env[DISPOSABLE_R10_TEST_FLAG];
    assert.equal(assertDevelopmentBranch(), "development");

    process.env.DATABASE_URL = disposableUrl;
    process.env.DIRECT_URL = disposableUrl;
    assert.throws(() => assertDevelopmentBranch(true));
    process.env[DISPOSABLE_R10_TEST_FLAG] = "1";
    assert.equal(assertDevelopmentBranch(true), "disposable-r10");
    assert.throws(() => assertDevelopmentBranch());

    const unknownUrl = "postgresql://unknown-neon-branch.example/neondb";
    process.env.DATABASE_URL = unknownUrl;
    process.env.DIRECT_URL = unknownUrl;
    assert.throws(() => assertDevelopmentBranch(true));

    process.env.DATABASE_URL = developmentUrl;
    process.env.DIRECT_URL = disposableUrl;
    assert.throws(() => assertDevelopmentBranch(true));
  } finally {
    restore("DATABASE_URL", previous.databaseUrl);
    restore("DIRECT_URL", previous.directUrl);
    restore(DISPOSABLE_R10_TEST_FLAG, previous.disposableFlag);
  }
});

async function createExistingReviewFixture(
  transaction: Prisma.TransactionClient,
  token: string,
  applicationStatus: ApplicationStatus,
  reviewStatus: ReviewStatus,
) {
  const programOfficer = await transaction.user.create({
    data: {
      email: `${token}-po@fundora.test`,
      passwordHash: "not-a-real-password-hash",
      displayName: "R7 review fixture PO",
      role: UserRole.PROGRAM_OFFICER,
    },
    select: { id: true },
  });
  const reviewer = await transaction.user.create({
    data: {
      email: `${token}-reviewer@fundora.test`,
      passwordHash: "not-a-real-password-hash",
      displayName: "R7 review fixture reviewer",
      role: UserRole.REVIEWER,
    },
    select: { id: true },
  });
  const round = await transaction.fundingRound.create({
    data: { name: token },
    select: { id: true },
  });
  const application = await transaction.grantApplication.create({
    data: {
      organizationName: `${token} Org`,
      contactEmail: `${token}@fundora.test`,
      amountRequested: "1000.00",
      submissionDate: new Date("2026-03-01T00:00:00.000Z"),
      status: applicationStatus,
      fundingRoundId: round.id,
      ownerId: programOfficer.id,
    },
    select: { id: true },
  });
  const review = await transaction.review.create({
    data:
      reviewStatus === ReviewStatus.COMPLETED
        ? {
            applicationId: application.id,
            reviewerId: reviewer.id,
            impactScore: 4,
            feasibilityScore: 3,
            budgetJustificationScore: 5,
            comments: "Completed fixture review.",
            status: ReviewStatus.COMPLETED,
            completedAt: new Date("2026-03-02T00:00:00.000Z"),
          }
        : {
            applicationId: application.id,
            reviewerId: reviewer.id,
            impactScore: 3,
            comments: "Draft fixture review.",
            status: ReviewStatus.DRAFT,
          },
    select: { id: true },
  });
  return {
    programOfficerId: programOfficer.id,
    reviewerId: reviewer.id,
    applicationId: application.id,
    reviewId: review.id,
  };
}

test(
  "Neon assignment succeeds for a reviewer with a DRAFT review and leaves the draft unchanged (rolled back)",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    assertDevelopmentBranch();
    const [{ prisma }, { assignmentRepository, createAssignmentTransaction }] =
      await Promise.all([
        import("@/lib/prisma"),
        import("./prisma-repository"),
      ]);
    const token = `r7draft-${randomUUID()}`;

    await assert.rejects(
      prisma.$transaction(async (databaseTransaction) => {
        const fixture = await createExistingReviewFixture(
          databaseTransaction,
          token,
          ApplicationStatus.SUBMITTED,
          ReviewStatus.DRAFT,
        );
        const draftBefore = await databaseTransaction.review.findUniqueOrThrow({
          where: { id: fixture.reviewId },
        });
        const repository: AssignmentRepository = {
          ...assignmentRepository,
          transaction: (work) =>
            work(createAssignmentTransaction(databaseTransaction)),
        };

        const created = await createAssignmentService(repository).createAssignment(
          fixture.programOfficerId,
          fixture.applicationId,
          { reviewerId: fixture.reviewerId, dueDate: "2099-12-31" },
        );

        assert.equal(created.reviewerId, fixture.reviewerId);
        assert.equal(created.applicationId, fixture.applicationId);
        assert.equal(created.removedAt, null);
        assert.equal(created.completedAt, null);
        assert.equal(
          await databaseTransaction.timelineEvent.count({
            where: {
              applicationId: fixture.applicationId,
              assignmentEpisodeId: created.id,
              eventType: TimelineEventType.REVIEWER_ASSIGNED,
            },
          }),
          1,
        );
        const draftAfter = await databaseTransaction.review.findUniqueOrThrow({
          where: { id: fixture.reviewId },
        });
        assert.deepEqual(draftAfter, draftBefore);
        assert.equal(draftAfter.status, ReviewStatus.DRAFT);
        throw new RollbackProbe();
      }, REVIEW_TRANSACTION_OPTIONS),
      RollbackProbe,
    );
  },
);

test(
  "Neon assignment is refused for a reviewer with a COMPLETED review and writes nothing (rolled back)",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    assertDevelopmentBranch();
    const [{ prisma }, { assignmentRepository, createAssignmentTransaction }] =
      await Promise.all([
        import("@/lib/prisma"),
        import("./prisma-repository"),
      ]);
    const token = `r7done-${randomUUID()}`;

    await assert.rejects(
      prisma.$transaction(async (databaseTransaction) => {
        // ASSIGNED, so the refusal happens before any status transition could be written.
        const fixture = await createExistingReviewFixture(
          databaseTransaction,
          token,
          ApplicationStatus.ASSIGNED,
          ReviewStatus.COMPLETED,
        );
        const repository: AssignmentRepository = {
          ...assignmentRepository,
          transaction: (work) =>
            work(createAssignmentTransaction(databaseTransaction)),
        };

        await assert.rejects(
          createAssignmentService(repository).createAssignment(
            fixture.programOfficerId,
            fixture.applicationId,
            { reviewerId: fixture.reviewerId, dueDate: "2099-12-31" },
          ),
          ReviewerAlreadyReviewedError,
        );

        assert.equal(
          await databaseTransaction.reviewerAssignmentEpisode.count({
            where: { applicationId: fixture.applicationId },
          }),
          0,
        );
        assert.equal(
          await databaseTransaction.timelineEvent.count({
            where: {
              applicationId: fixture.applicationId,
              eventType: TimelineEventType.REVIEWER_ASSIGNED,
            },
          }),
          0,
        );
        assert.equal(
          (
            await databaseTransaction.review.findUniqueOrThrow({
              where: { id: fixture.reviewId },
              select: { status: true },
            })
          ).status,
          ReviewStatus.COMPLETED,
        );
        throw new RollbackProbe();
      }, REVIEW_TRANSACTION_OPTIONS),
      RollbackProbe,
    );
  },
);

async function createEligibilityScope(
  transaction: Prisma.TransactionClient,
  token: string,
) {
  const [owner, otherOwner] = await Promise.all(
    ["owner", "other"].map((label) =>
      transaction.user.create({
        data: {
          email: `${token}-${label}@fundora.test`,
          passwordHash: "not-a-real-password-hash",
          displayName: `R7 eligibility ${label}`,
          role: UserRole.PROGRAM_OFFICER,
        },
        select: { id: true },
      }),
    ),
  );
  const round = await transaction.fundingRound.create({
    data: { name: `${token}-round` },
    select: { id: true },
  });
  const otherRound = await transaction.fundingRound.create({
    data: { name: `${token}-other-round` },
    select: { id: true },
  });
  return { owner, otherOwner, round, otherRound };
}

function eligibilityApplication(
  token: string,
  index: number,
  ownerId: string,
  fundingRoundId: string,
  overrides: { status?: ApplicationStatus; archivedAt?: Date } = {},
) {
  return {
    organizationName: `${token} Org ${index}`,
    contactEmail: `${token}-${index}@fundora.test`,
    amountRequested: "1000.00",
    submissionDate: new Date("2026-03-01T00:00:00.000Z"),
    status: overrides.status ?? ApplicationStatus.SUBMITTED,
    archivedAt: overrides.archivedAt ?? null,
    ownerId,
    fundingRoundId,
  };
}

test(
  "Neon bulk eligibility query scopes by owner and round and excludes archived and non-assignable applications (rolled back)",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    assertDevelopmentBranch();
    const [{ prisma }, { listEligibleRoundApplicationIds }] =
      await Promise.all([
        import("@/lib/prisma"),
        import("./prisma-repository"),
      ]);
    const token = `r7elig-${randomUUID()}`;

    await assert.rejects(
      prisma.$transaction(async (databaseTransaction) => {
        const { owner, otherOwner, round, otherRound } =
          await createEligibilityScope(databaseTransaction, token);
        const create = async (
          index: number,
          ownerId: string,
          fundingRoundId: string,
          overrides: { status?: ApplicationStatus; archivedAt?: Date } = {},
        ) =>
          (
            await databaseTransaction.grantApplication.create({
              data: eligibilityApplication(
                token,
                index,
                ownerId,
                fundingRoundId,
                overrides,
              ),
              select: { id: true },
            })
          ).id;

        const eligible = [
          await create(1, owner.id, round.id, {
            status: ApplicationStatus.SUBMITTED,
          }),
          await create(2, owner.id, round.id, {
            status: ApplicationStatus.ASSIGNED,
          }),
          await create(3, owner.id, round.id, {
            status: ApplicationStatus.UNDER_REVIEW,
          }),
        ];
        await create(4, owner.id, round.id, {
          status: ApplicationStatus.DECIDED,
        });
        await create(5, owner.id, round.id, {
          archivedAt: new Date("2026-03-05T00:00:00.000Z"),
        });
        await create(6, owner.id, otherRound.id);
        await create(7, otherOwner.id, round.id);

        const ids = await listEligibleRoundApplicationIds(
          databaseTransaction,
          owner.id,
          round.id,
          51,
        );
        assert.deepEqual(ids, [...eligible].sort());

        const otherOwnerIds = await listEligibleRoundApplicationIds(
          databaseTransaction,
          otherOwner.id,
          round.id,
          51,
        );
        assert.equal(otherOwnerIds.length, 1);
        assert.ok(!otherOwnerIds.some((id) => eligible.includes(id)));

        assert.deepEqual(
          await listEligibleRoundApplicationIds(
            databaseTransaction,
            owner.id,
            randomUUID(),
            51,
          ),
          [],
        );
        throw new RollbackProbe();
      }, REVIEW_TRANSACTION_OPTIONS),
      RollbackProbe,
    );
  },
);

test(
  "Neon bulk eligibility query orders by id and honours the limit of 51 (rolled back)",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    assertDevelopmentBranch();
    const [{ prisma }, { listEligibleRoundApplicationIds }] =
      await Promise.all([
        import("@/lib/prisma"),
        import("./prisma-repository"),
      ]);
    const token = `r7limit-${randomUUID()}`;

    await assert.rejects(
      prisma.$transaction(async (databaseTransaction) => {
        const { owner, round } = await createEligibilityScope(
          databaseTransaction,
          token,
        );
        await databaseTransaction.grantApplication.createMany({
          data: Array.from({ length: 52 }, (_, index) =>
            eligibilityApplication(token, index, owner.id, round.id),
          ),
        });
        const allIds = (
          await databaseTransaction.grantApplication.findMany({
            where: { ownerId: owner.id, fundingRoundId: round.id },
            select: { id: true },
          })
        )
          .map((application) => application.id)
          .sort();
        assert.equal(allIds.length, 52);

        const first = await listEligibleRoundApplicationIds(
          databaseTransaction,
          owner.id,
          round.id,
          51,
        );
        assert.equal(first.length, 51);
        assert.equal(new Set(first).size, 51);
        assert.deepEqual(first, allIds.slice(0, 51));

        assert.deepEqual(
          await listEligibleRoundApplicationIds(
            databaseTransaction,
            owner.id,
            round.id,
            51,
          ),
          first,
        );
        assert.deepEqual(
          await listEligibleRoundApplicationIds(
            databaseTransaction,
            owner.id,
            round.id,
            10,
          ),
          allIds.slice(0, 10),
        );
        assert.deepEqual(
          await listEligibleRoundApplicationIds(
            databaseTransaction,
            owner.id,
            round.id,
            100,
          ),
          allIds,
        );
        throw new RollbackProbe();
      }, REVIEW_TRANSACTION_OPTIONS),
      RollbackProbe,
    );
  },
);

test(
  "Neon reviewer options list only active reviewers with active assignment counts in deterministic order (rolled back)",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    assertDevelopmentBranch();
    const [{ prisma }, { listActiveReviewerOptions }] = await Promise.all([
      import("@/lib/prisma"),
      import("./prisma-repository"),
    ]);
    const token = `r7opts-${randomUUID()}`;

    await assert.rejects(
      prisma.$transaction(async (databaseTransaction) => {
        const { owner, round } = await createEligibilityScope(
          databaseTransaction,
          token,
        );
        const makeUser = async (
          label: string,
          displayName: string,
          role: UserRole,
          disabledAt: Date | null = null,
        ) =>
          (
            await databaseTransaction.user.create({
              data: {
                email: `${token}-${label}@fundora.test`,
                passwordHash: "not-a-real-password-hash",
                displayName,
                role,
                disabledAt,
              },
              select: { id: true },
            })
          ).id;
        // Tied display names prove the id tie-break; the prefix is shared so
        // database collation only decides the final letter.
        const alphaOne = await makeUser("a1", `${token} Alpha`, UserRole.REVIEWER);
        const alphaTwo = await makeUser("a2", `${token} Alpha`, UserRole.REVIEWER);
        const beta = await makeUser("b", `${token} Beta`, UserRole.REVIEWER);
        const disabled = await makeUser(
          "d",
          `${token} Alpha`,
          UserRole.REVIEWER,
          new Date("2026-03-01T00:00:00.000Z"),
        );
        const officer = await makeUser(
          "po",
          `${token} Alpha`,
          UserRole.PROGRAM_OFFICER,
        );

        const appIds: string[] = [];
        for (let index = 0; index < 2; index += 1) {
          appIds.push(
            (
              await databaseTransaction.grantApplication.create({
                data: eligibilityApplication(token, index, owner.id, round.id),
                select: { id: true },
              })
            ).id,
          );
        }
        const episode = (
          applicationId: string,
          reviewerId: string,
          lifecycle: { removedAt?: Date; completedAt?: Date } = {},
        ) =>
          databaseTransaction.reviewerAssignmentEpisode.create({
            data: {
              applicationId,
              reviewerId,
              assignedById: owner.id,
              dueDate: new Date("2099-12-31T00:00:00.000Z"),
              ...lifecycle,
            },
          });
        const [appOne, appTwo] = appIds;
        await episode(appOne, alphaOne);
        await episode(appTwo, alphaOne);
        await episode(appOne, alphaOne, {
          removedAt: new Date("2026-03-02T00:00:00.000Z"),
        });
        await episode(appTwo, alphaOne, {
          completedAt: new Date("2026-03-03T00:00:00.000Z"),
        });
        await episode(appOne, disabled);

        const fixtureIds = new Set([alphaOne, alphaTwo, beta, disabled, officer]);
        const options = (await listActiveReviewerOptions(databaseTransaction)).filter(
          (option) => fixtureIds.has(option.id),
        );

        const [firstAlpha, secondAlpha] = [alphaOne, alphaTwo].sort();
        assert.deepEqual(
          options.map((option) => option.id),
          [firstAlpha, secondAlpha, beta],
        );
        const counts = new Map(
          options.map((option) => [option.id, option.activeAssignmentCount]),
        );
        assert.equal(counts.get(alphaOne), 2);
        assert.equal(counts.get(alphaTwo), 0);
        assert.equal(counts.get(beta), 0);
        for (const option of options) {
          assert.deepEqual(Object.keys(option).sort(), [
            "activeAssignmentCount",
            "displayName",
            "id",
          ]);
        }
        throw new RollbackProbe();
      }, REVIEW_TRANSACTION_OPTIONS),
      RollbackProbe,
    );
  },
);

test(
  "Neon overdue alerts enforce ownership, lifecycle, UTC boundary, and revision dismissals (rolled back)",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    const { prisma } = await import("@/lib/prisma");
    const databaseTarget = assertDevelopmentBranch(true);
    if (databaseTarget === "disposable-r10") {
      await assertDisposableR10RuntimeIdentity(prisma);
    }
    const [
      { createAssignmentService },
      {
        assignmentRepository,
        createAssignmentTransaction,
        listOverdueAssignmentAlerts,
      },
    ] = await Promise.all([
      import("./service"),
      import("./prisma-repository"),
    ]);
    const token = `r10alerts-${randomUUID()}`;
    const currentUtcDate = "2099-12-04";
    class RollbackProbe extends Error {}

    await assert.rejects(
      prisma.$transaction(async (databaseTransaction) => {
        const { owner, otherOwner, round } = await createEligibilityScope(
          databaseTransaction,
          token,
        );
        const reviewer = await databaseTransaction.user.create({
          data: {
            email: `${token}-reviewer@fundora.test`,
            passwordHash: "not-a-real-password-hash",
            displayName: `${token} Reviewer`,
            role: UserRole.REVIEWER,
          },
          select: { id: true, displayName: true },
        });
        const makeApplication = async (
          index: number,
          ownerId: string,
          archivedAt: Date | null = null,
        ) =>
          databaseTransaction.grantApplication.create({
            data: eligibilityApplication(
              token,
              index,
              ownerId,
              round.id,
              {
                status: ApplicationStatus.ASSIGNED,
                ...(archivedAt !== null && { archivedAt }),
              },
            ),
            select: { id: true, organizationName: true },
          });
        const makeAssignment = (
          applicationId: string,
          dueDate: string,
          lifecycle: {
            dueDateRevision?: number;
            removedAt?: Date;
            completedAt?: Date;
          } = {},
        ) =>
          databaseTransaction.reviewerAssignmentEpisode.create({
            data: {
              applicationId,
              reviewerId: reviewer.id,
              assignedById: owner.id,
              dueDate: new Date(`${dueDate}T00:00:00.000Z`),
              dueDateRevision: lifecycle.dueDateRevision ?? 1,
              ...(lifecycle.removedAt && { removedAt: lifecycle.removedAt }),
              ...(lifecycle.completedAt && {
                completedAt: lifecycle.completedAt,
              }),
            },
            select: { id: true },
          });
        const addDismissal = (
          assignmentEpisodeId: string,
          programOfficerId: string,
          dismissedRevision: number,
        ) =>
          databaseTransaction.alertDismissal.create({
            data: {
              assignmentEpisodeId,
              programOfficerId,
              dismissedRevision,
            },
          });

        const earlyApplication = await makeApplication(1, owner.id);
        const early = await makeAssignment(earlyApplication.id, "2099-12-01");
        const ordinaryApplication = await makeApplication(2, owner.id);
        const ordinary = await makeAssignment(
          ordinaryApplication.id,
          "2099-12-02",
        );
        const currentDismissalApplication = await makeApplication(3, owner.id);
        const currentDismissal = await makeAssignment(
          currentDismissalApplication.id,
          "2099-12-02",
        );
        await addDismissal(currentDismissal.id, owner.id, 1);
        const revisedApplication = await makeApplication(4, owner.id);
        const revised = await makeAssignment(
          revisedApplication.id,
          "2099-12-02",
        );
        await addDismissal(revised.id, owner.id, 1);
        const foreignDismissalApplication = await makeApplication(5, owner.id);
        const foreignDismissal = await makeAssignment(
          foreignDismissalApplication.id,
          "2099-12-02",
        );
        await addDismissal(foreignDismissal.id, otherOwner.id, 1);

        const sameDayApplication = await makeApplication(6, owner.id);
        await makeAssignment(sameDayApplication.id, currentUtcDate);
        const futureApplication = await makeApplication(7, owner.id);
        await makeAssignment(futureApplication.id, "2099-12-05");
        const archivedApplication = await makeApplication(
          8,
          owner.id,
          new Date("2099-12-01T00:00:00.000Z"),
        );
        const archivedAssignment = await makeAssignment(
          archivedApplication.id,
          "2099-12-02",
        );
        const otherOwnerApplication = await makeApplication(9, otherOwner.id);
        await makeAssignment(otherOwnerApplication.id, "2099-12-02");
        const removedApplication = await makeApplication(10, owner.id);
        await makeAssignment(removedApplication.id, "2099-12-02", {
          removedAt: new Date("2099-12-03T00:00:00.000Z"),
        });
        const completedApplication = await makeApplication(11, owner.id);
        await makeAssignment(completedApplication.id, "2099-12-02", {
          completedAt: new Date("2099-12-03T00:00:00.000Z"),
        });

        const repository: AssignmentRepository = {
          ...assignmentRepository,
          transaction: (work) =>
            work(createAssignmentTransaction(databaseTransaction)),
        };
        const updated = await createAssignmentService(
          repository,
          () => new Date("2099-12-01T12:00:00.000Z"),
        ).updateAssignmentDueDate(
          owner.id,
          revisedApplication.id,
          revised.id,
          { dueDate: "2099-12-03" },
        );
        assert.equal(updated.dueDateRevision, 2);

        const alerts = await listOverdueAssignmentAlerts(
          databaseTransaction,
          owner.id,
          currentUtcDate,
        );
        const expected = [
          { id: early.id, dueDate: "2099-12-01" },
          { id: ordinary.id, dueDate: "2099-12-02" },
          { id: foreignDismissal.id, dueDate: "2099-12-02" },
          { id: revised.id, dueDate: "2099-12-03" },
        ].sort(
          (left, right) =>
            left.dueDate.localeCompare(right.dueDate) ||
            left.id.localeCompare(right.id),
        );

        assert.deepEqual(
          alerts.map((alert) => ({
            id: alert.assignmentEpisodeId,
            dueDate: alert.dueDate,
          })),
          expected,
        );
        assert.ok(
          !alerts.some(
            (alert) => alert.assignmentEpisodeId === archivedAssignment.id,
          ),
        );

        await databaseTransaction.grantApplication.update({
          where: { id: archivedApplication.id },
          data: { archivedAt: null },
        });
        const restoredAlerts = await listOverdueAssignmentAlerts(
          databaseTransaction,
          owner.id,
          currentUtcDate,
        );
        assert.ok(
          restoredAlerts.some(
            (alert) => alert.assignmentEpisodeId === archivedAssignment.id,
          ),
        );

        await databaseTransaction.grantApplication.update({
          where: { id: currentDismissalApplication.id },
          data: { archivedAt: new Date("2099-12-01T00:00:00.000Z") },
        });
        const hiddenDismissedAlerts = await listOverdueAssignmentAlerts(
          databaseTransaction,
          owner.id,
          currentUtcDate,
        );
        assert.ok(
          !hiddenDismissedAlerts.some(
            (alert) => alert.assignmentEpisodeId === currentDismissal.id,
          ),
        );
        await databaseTransaction.grantApplication.update({
          where: { id: currentDismissalApplication.id },
          data: { archivedAt: null },
        });
        const restoredDismissedAlerts = await listOverdueAssignmentAlerts(
          databaseTransaction,
          owner.id,
          currentUtcDate,
        );
        assert.ok(
          !restoredDismissedAlerts.some(
            (alert) => alert.assignmentEpisodeId === currentDismissal.id,
          ),
        );
        assert.equal(
          restoredAlerts.find((alert) => alert.assignmentEpisodeId === revised.id)
            ?.dueDateRevision,
          2,
        );
        assert.ok(
          !alerts.some(
            (alert) => alert.assignmentEpisodeId === currentDismissal.id,
          ),
        );
        assert.deepEqual(Object.keys(restoredAlerts[0]).sort(), [
          "applicationId",
          "assignmentEpisodeId",
          "dueDate",
          "dueDateRevision",
          "organizationName",
          "reviewerName",
        ]);
        assert.equal(restoredAlerts[0].reviewerName, reviewer.displayName);
        throw new RollbackProbe();
      }, REVIEW_TRANSACTION_OPTIONS),
      RollbackProbe,
    );
  },
);

test(
  "Neon alert dismissal is owner-scoped, current-revision aware, and idempotent (rolled back)",
  { skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1" },
  async () => {
    await import("dotenv/config");
    const { prisma } = await import("@/lib/prisma");
    const databaseTarget = assertDevelopmentBranch(true);
    if (databaseTarget === "disposable-r10") {
      await assertDisposableR10RuntimeIdentity(prisma);
    }
    const [
      { createAssignmentService },
      {
        assignmentRepository,
        createAssignmentTransaction,
        listOverdueAssignmentAlerts,
      },
    ] = await Promise.all([
      import("./service"),
      import("./prisma-repository"),
    ]);
    const token = `r10dismiss-${randomUUID()}`;
    class RollbackProbe extends Error {}

    await assert.rejects(
      prisma.$transaction(async (databaseTransaction) => {
        const { owner, otherOwner, round } = await createEligibilityScope(
          databaseTransaction,
          token,
        );
        const reviewer = await databaseTransaction.user.create({
          data: {
            email: `${token}-reviewer@fundora.test`,
            passwordHash: "not-a-real-password-hash",
            displayName: `${token} Reviewer`,
            role: UserRole.REVIEWER,
          },
          select: { id: true },
        });
        const application = await databaseTransaction.grantApplication.create({
          data: eligibilityApplication(token, 1, owner.id, round.id, {
            status: ApplicationStatus.ASSIGNED,
          }),
          select: { id: true },
        });
        const assignment =
          await databaseTransaction.reviewerAssignmentEpisode.create({
            data: {
              applicationId: application.id,
              reviewerId: reviewer.id,
              assignedById: owner.id,
              dueDate: new Date("2099-12-01T00:00:00.000Z"),
            },
            select: { id: true },
          });
        await databaseTransaction.alertDismissal.create({
          data: {
            assignmentEpisodeId: assignment.id,
            programOfficerId: owner.id,
            dismissedRevision: 1,
          },
        });

        const repository: AssignmentRepository = {
          ...assignmentRepository,
          transaction: (work) =>
            work(createAssignmentTransaction(databaseTransaction)),
        };
        const updateService = createAssignmentService(
          repository,
          () => new Date("2099-12-01T12:00:00.000Z"),
        );
        const updated = await updateService.updateAssignmentDueDate(
          owner.id,
          application.id,
          assignment.id,
          { dueDate: "2099-12-02" },
        );
        assert.equal(updated.dueDateRevision, 2);
        await databaseTransaction.grantApplication.update({
          where: { id: application.id },
          data: { archivedAt: new Date("2099-12-02T00:00:00.000Z") },
        });

        const dismissalService = createAssignmentService(
          repository,
          () => new Date("2099-12-03T12:00:00.000Z"),
        );
        await assert.rejects(
          dismissalService.dismissOverdueAssignmentAlert(
            owner.id,
            assignment.id,
          ),
          AssignmentNotDismissibleError,
        );
        const archivedDismissals =
          await databaseTransaction.alertDismissal.findMany({
            where: { assignmentEpisodeId: assignment.id },
            select: { programOfficerId: true, dismissedRevision: true },
          });
        assert.deepEqual(archivedDismissals, [
          { programOfficerId: owner.id, dismissedRevision: 1 },
        ]);

        await databaseTransaction.grantApplication.update({
          where: { id: application.id },
          data: { archivedAt: null },
        });
        const restoredAlerts = await listOverdueAssignmentAlerts(
          databaseTransaction,
          owner.id,
          "2099-12-03",
        );
        assert.deepEqual(
          restoredAlerts.map((alert) => ({
            assignmentEpisodeId: alert.assignmentEpisodeId,
            dueDateRevision: alert.dueDateRevision,
          })),
          [{ assignmentEpisodeId: assignment.id, dueDateRevision: 2 }],
        );
        await dismissalService.dismissOverdueAssignmentAlert(
          owner.id,
          assignment.id,
        );
        await dismissalService.dismissOverdueAssignmentAlert(
          owner.id,
          assignment.id,
        );
        await assert.rejects(
          dismissalService.dismissOverdueAssignmentAlert(
            otherOwner.id,
            assignment.id,
          ),
          AssignmentNotFoundError,
        );

        const dismissals = await databaseTransaction.alertDismissal.findMany({
          where: { assignmentEpisodeId: assignment.id },
          select: { programOfficerId: true, dismissedRevision: true },
          orderBy: { dismissedRevision: "asc" },
        });
        assert.deepEqual(dismissals, [
          { programOfficerId: owner.id, dismissedRevision: 1 },
          { programOfficerId: owner.id, dismissedRevision: 2 },
        ]);
        assert.deepEqual(
          await listOverdueAssignmentAlerts(
            databaseTransaction,
            owner.id,
            "2099-12-03",
          ),
          [],
        );
        throw new RollbackProbe();
      }, REVIEW_TRANSACTION_OPTIONS),
      RollbackProbe,
    );
  },
);

test(
  "Neon concurrent-overdue-alert-dismissal-race: both requests succeed with one dismissal",
  {
    skip:
      process.env.FUNDORA_DATABASE_INTEGRATION !== "1" ||
      process.env.FUNDORA_DATABASE_CONCURRENCY !== "1",
    timeout: CONCURRENCY_TEST_TIMEOUT_MS,
  },
  async (t) => {
    await import("dotenv/config");
    assertR10DismissalConcurrencyBranch();

    const [{ PrismaClient: PrismaClientConstructor }, { PrismaNeon }] =
      await Promise.all([
        import("@/generated/prisma/client"),
        import("@prisma/adapter-neon"),
      ]);
    const { assignmentRepository, createAssignmentTransaction } = await import(
      "./prisma-repository"
    );
    const connectionString = process.env.DATABASE_URL as string;
    const clients: PrismaClient[] = [];
    const newClient = () => {
      const client = new PrismaClientConstructor({
        adapter: new PrismaNeon({ connectionString }),
      });
      clients.push(client);
      return client;
    };

    function repositoryFor(
      client: PrismaClient,
      hooks: {
        onStart?: (pid: number) => void;
        afterLockApplication?: () => Promise<void>;
      } = {},
    ): AssignmentRepository {
      return {
        ...assignmentRepository,
        transaction<T>(
          work: Parameters<AssignmentRepository["transaction"]>[0] extends (
            transaction: infer Transaction,
          ) => Promise<unknown>
            ? (transaction: Transaction) => Promise<T>
            : never,
        ): Promise<T> {
          return client.$transaction(
            async (databaseTransaction) => {
              hooks.onStart?.(await backendPid(databaseTransaction));
              const real = createAssignmentTransaction(databaseTransaction);
              return work({
                ...real,
                async lockApplication(id: string) {
                  await real.lockApplication(id);
                  await hooks.afterLockApplication?.();
                },
              });
            },
            { maxWait: 10_000, timeout: 40_000 },
          );
        },
      };
    }

    const gateA = createDeferred();
    const aHoldsLock = createDeferred();
    const pidAKnown = createDeferred<number>();
    const pidBKnown = createDeferred<number>();
    let resultA: Promise<Settled<unknown>> | undefined;
    let resultB: Promise<Settled<unknown>> | undefined;
    let primaryFailure: unknown;
    let hasPrimaryFailure = false;
    const cleanupFailures: Array<{ operation: string; error: unknown }> = [];

    async function attemptCleanup(
      operation: string,
      action: () => Promise<unknown>,
    ): Promise<void> {
      try {
        await action();
      } catch (error) {
        cleanupFailures.push({ operation, error });
      }
    }

    try {
      const setupClient = newClient();
      const clientA = newClient();
      const clientB = newClient();
      const observer = newClient();
      const token = `r10-dismiss-concurrency-${randomUUID()}`;
      const fixture = await setupClient.$transaction(
        async (databaseTransaction) => {
          const owner = await databaseTransaction.user.create({
            data: {
              email: `${token}-owner@fundora.test`,
              passwordHash: "not-a-real-password-hash",
              displayName: "R10 concurrency fixture PO",
              role: UserRole.PROGRAM_OFFICER,
            },
            select: { id: true },
          });
          const reviewer = await databaseTransaction.user.create({
            data: {
              email: `${token}-reviewer@fundora.test`,
              passwordHash: "not-a-real-password-hash",
              displayName: "R10 concurrency fixture Reviewer",
              role: UserRole.REVIEWER,
            },
            select: { id: true },
          });
          const fundingRound = await databaseTransaction.fundingRound.create({
            data: { name: `${token}-round` },
            select: { id: true },
          });
          const application =
            await databaseTransaction.grantApplication.create({
              data: eligibilityApplication(
                token,
                1,
                owner.id,
                fundingRound.id,
                { status: ApplicationStatus.ASSIGNED },
              ),
              select: { id: true },
            });
          const assignment =
            await databaseTransaction.reviewerAssignmentEpisode.create({
              data: {
                applicationId: application.id,
                reviewerId: reviewer.id,
                assignedById: owner.id,
                dueDate: new Date("2099-12-02T00:00:00.000Z"),
                dueDateRevision: 1,
              },
              select: { id: true, dueDateRevision: true },
            });
          return {
            programOfficerId: owner.id,
            assignmentEpisodeId: assignment.id,
            dueDateRevision: assignment.dueDateRevision,
          };
        },
        { maxWait: 10_000, timeout: 40_000 },
      );
      const fixedNow = () => new Date("2099-12-03T12:00:00.000Z");
      const serviceA = createAssignmentService(
        repositoryFor(clientA, {
          onStart: pidAKnown.resolve,
          async afterLockApplication() {
            aHoldsLock.resolve();
            await gateA.promise;
          },
        }),
        fixedNow,
      );
      const serviceB = createAssignmentService(
        repositoryFor(clientB, { onStart: pidBKnown.resolve }),
        fixedNow,
      );

      resultA = settle(
        serviceA.dismissOverdueAssignmentAlert(
          fixture.programOfficerId,
          fixture.assignmentEpisodeId,
        ),
      );
      await withTimeout(
        aHoldsLock.promise,
        OBSERVATION_TIMEOUT_MS,
        "A to hold the application-row lock",
      );
      const pidA = await withTimeout(
        pidAKnown.promise,
        OBSERVATION_TIMEOUT_MS,
        "A to record its backend pid",
      );

      let bSettled = false;
      resultB = settle(
        serviceB.dismissOverdueAssignmentAlert(
          fixture.programOfficerId,
          fixture.assignmentEpisodeId,
        ),
      );
      void resultB.then(() => {
        bSettled = true;
      });
      const pidB = await withTimeout(
        pidBKnown.promise,
        OBSERVATION_TIMEOUT_MS,
        "B to start its transaction",
      );
      const observerPid = await backendPid(observer);
      assert.equal(new Set([pidA, pidB, observerPid]).size, 3);

      await pollUntil(
        async () => {
          if (bSettled) {
            throw new Error("B finished before it was observed waiting on A.");
          }
          const [activity] = await observer.$queryRaw<
            Array<{
              waitEventType: string | null;
              query: string;
              blockers: number[];
            }>
          >`
            SELECT wait_event_type AS "waitEventType",
                   query,
                   pg_blocking_pids(pid)::int[] AS blockers
            FROM pg_stat_activity
            WHERE pid = ${pidB}
          `;
          const [ungranted] = await observer.$queryRaw<Array<{ count: number }>>`
            SELECT count(*)::int AS count
            FROM pg_locks
            WHERE pid = ${pidB} AND NOT granted
          `;
          return activity &&
            activity.waitEventType === "Lock" &&
            activity.blockers.includes(pidA) &&
            activity.query.includes("grant_applications") &&
            activity.query.includes("FOR UPDATE") &&
            ungranted.count > 0
            ? true
            : null;
        },
        OBSERVATION_TIMEOUT_MS,
        "B to wait on A's application-row lock",
      );

      gateA.resolve();
      const [settledA, settledB] = await withTimeout(
        Promise.all([resultA, resultB]),
        SETTLE_TIMEOUT_MS,
        "both dismissal requests to settle",
      );
      assert.equal(settledA.status, "fulfilled");
      assert.equal(settledB.status, "fulfilled");

      const dismissals = await observer.alertDismissal.findMany({
        where: {
          assignmentEpisodeId: fixture.assignmentEpisodeId,
          programOfficerId: fixture.programOfficerId,
          dismissedRevision: fixture.dueDateRevision,
        },
        select: { programOfficerId: true, dismissedRevision: true },
      });
      assert.deepEqual(dismissals, [
        {
          programOfficerId: fixture.programOfficerId,
          dismissedRevision: fixture.dueDateRevision,
        },
      ]);
    } catch (error) {
      primaryFailure = error;
      hasPrimaryFailure = true;
    } finally {
      gateA.resolve();
      const pendingRequests = [resultA, resultB].filter(
        (result): result is Promise<Settled<unknown>> => result !== undefined,
      );
      await attemptCleanup("settle dismissal requests before disconnect", () =>
        withTimeout(
          Promise.all(pendingRequests),
          SETTLE_TIMEOUT_MS,
          "dismissal transactions to settle during cleanup",
        ),
      );
      await Promise.all(
        clients.map((client, index) =>
          attemptCleanup(`disconnect client ${index}`, () =>
            withTimeout(
              client.$disconnect(),
              DISCONNECT_TIMEOUT_MS,
              `disconnect client ${index}`,
            ),
          ),
        ),
      );
      await attemptCleanup("settle dismissal requests after disconnect", () =>
        withTimeout(
          Promise.all(pendingRequests),
          DISCONNECT_TIMEOUT_MS,
          "dismissal transactions to settle after disconnect",
        ),
      );
    }

    for (const failure of cleanupFailures) {
      const errorName =
        failure.error instanceof Error ? failure.error.name : typeof failure.error;
      t.diagnostic(`Cleanup step "${failure.operation}" failed (${errorName}).`);
    }
    if (hasPrimaryFailure) {
      throw primaryFailure;
    }
    if (cleanupFailures.length > 0) {
      throw new Error(
        `R10 dismissal test cleanup failed in ${cleanupFailures.length} step(s); see diagnostics.`,
      );
    }
  },
);
