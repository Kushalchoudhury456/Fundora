import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { TimelineEventType, UserRole } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";

const DEVELOPMENT_BRANCH_HOST =
  "ep-blue-flower-biu7tawa.c-5.ap-southeast-1.aws.neon.tech";
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 90_000 };

class RollbackProbe extends Error {}

function assertDevelopmentBranch(): void {
  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    let hostname = "";
    try {
      hostname = new URL(process.env[name] ?? "").hostname;
    } catch {
      // An unset or malformed value fails the development-host check below.
    }

    if (hostname !== DEVELOPMENT_BRANCH_HOST) {
      throw new Error(
        `${name} must target the development Neon branch; refusing to run.`,
      );
    }
  }
}

function isAppendOnlyTriggerError(
  error: unknown,
  operation: "UPDATE" | "DELETE",
): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("timeline_events is append-only") &&
    message.includes(`${operation} is not permitted.`)
  );
}

test(
  "Neon timeline events reject update and delete without aborting rollback verification",
  {
    skip: process.env.FUNDORA_DATABASE_INTEGRATION !== "1",
    timeout: 120_000,
  },
  async () => {
    await import("dotenv/config");
    assertDevelopmentBranch();
    const { prisma } = await import("@/lib/prisma");
    const token = `r9-timeline-trigger-${randomUUID()}`;

    await assert.rejects(
      prisma.$transaction(
        async (transaction) => {
          const owner = await transaction.user.create({
            data: {
              email: `${token}@fundora.test`,
              passwordHash: "not-a-real-password-hash",
              displayName: "R9 timeline trigger fixture",
              role: UserRole.PROGRAM_OFFICER,
            },
            select: { id: true },
          });
          const round = await transaction.fundingRound.create({
            data: { name: token },
            select: { id: true },
          });
          const application = await transaction.grantApplication.create({
            data: {
              organizationName: `${token} organization`,
              contactEmail: `${token}@fundora.test`,
              amountRequested: "1.00",
              submissionDate: new Date("2026-12-01T00:00:00.000Z"),
              fundingRoundId: round.id,
              ownerId: owner.id,
            },
            select: { id: true },
          });
          const event = await transaction.timelineEvent.create({
            data: {
              applicationId: application.id,
              actorId: owner.id,
              eventType: TimelineEventType.COMMENT,
              payload: { comment: "Append-only fixture" },
            },
            select: { id: true, payload: true },
          });

          await transaction.$executeRaw(
            Prisma.sql`SAVEPOINT timeline_update_attempt`,
          );
          let updateError: unknown;
          try {
            await transaction.timelineEvent.update({
              where: { id: event.id },
              data: { payload: { comment: "Must not update" } },
            });
          } catch (error) {
            updateError = error;
          }
          await transaction.$executeRaw(
            Prisma.sql`ROLLBACK TO SAVEPOINT timeline_update_attempt`,
          );
          assert.ok(
            isAppendOnlyTriggerError(updateError, "UPDATE"),
            "The database must reject timeline event updates through its append-only trigger.",
          );
          assert.deepEqual(
            await transaction.timelineEvent.findUnique({
              where: { id: event.id },
              select: { payload: true },
            }),
            { payload: event.payload },
          );

          await transaction.$executeRaw(
            Prisma.sql`SAVEPOINT timeline_delete_attempt`,
          );
          let deleteError: unknown;
          try {
            await transaction.timelineEvent.delete({
              where: { id: event.id },
            });
          } catch (error) {
            deleteError = error;
          }
          await transaction.$executeRaw(
            Prisma.sql`ROLLBACK TO SAVEPOINT timeline_delete_attempt`,
          );
          assert.ok(
            isAppendOnlyTriggerError(deleteError, "DELETE"),
            "The database must reject timeline event deletions through its append-only trigger.",
          );
          assert.deepEqual(
            await transaction.timelineEvent.findUnique({
              where: { id: event.id },
              select: { id: true, payload: true },
            }),
            { id: event.id, payload: event.payload },
          );

          throw new RollbackProbe();
        },
        TRANSACTION_OPTIONS,
      ),
      RollbackProbe,
    );
    assert.equal(
      await prisma.user.count({ where: { email: `${token}@fundora.test` } }),
      0,
    );
    assert.equal(
      await prisma.fundingRound.count({ where: { name: token } }),
      0,
    );
    assert.equal(
      await prisma.grantApplication.count({
        where: { organizationName: `${token} organization` },
      }),
      0,
    );
    assert.equal(
      await prisma.timelineEvent.count({
        where: { actor: { email: `${token}@fundora.test` } },
      }),
      0,
    );
  },
);
