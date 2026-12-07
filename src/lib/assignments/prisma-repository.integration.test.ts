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
