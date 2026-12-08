import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApplicationStatus,
  TimelineEventType,
  UserRole,
} from "@/generated/prisma/enums";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  AssignmentNotRemovableError,
  createAssignmentService,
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
