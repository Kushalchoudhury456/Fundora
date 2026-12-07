import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApplicationStatus,
  TimelineEventType,
  UserRole,
} from "@/generated/prisma/enums";
import {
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
