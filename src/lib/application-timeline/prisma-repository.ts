import "server-only";

import {
  ApplicationStatus,
  TimelineEventType,
  UserRole,
} from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { buildReviewerAssignmentAccessWhere } from "@/lib/reviews/assignment-list-query";
import { lockApplicationAndReviewer } from "@/lib/reviews/assignment-eligibility";
import type {
  ApplicationTimelineRepository,
  TimelineEventView,
  TimelinePage,
  TimelinePrincipal,
} from "./types";
import {
  encodeTimelineCursor,
  type TimelineCursor,
} from "./validation";

const TIMELINE_PAGE_SIZE = 50;

const APPROVED_EVENT_TYPES = [
  TimelineEventType.APPLICATION_CREATED,
  TimelineEventType.STATUS_CHANGED,
  TimelineEventType.REVIEWER_ASSIGNED,
  TimelineEventType.REVIEWER_REMOVED,
  TimelineEventType.COMMENT,
] as const;

type TimelineEventRow = {
  id: string;
  eventType: string;
  payload: Prisma.JsonValue | null;
  createdAt: string;
  actorDisplayName: string | null;
};

type GrantApplicationLookup = {
  findFirst(args: {
    where: Prisma.GrantApplicationWhereInput;
    select: { id: true };
  }): Promise<{ id: string } | null>;
};

type ReviewerAssignmentLookup = {
  findFirst(args: {
    where: Prisma.ReviewerAssignmentEpisodeWhereInput;
    select: { id: true };
  }): Promise<{ id: string } | null>;
};

type TimelineEventCreate = {
  create(args: {
    data: {
      applicationId: string;
      actorId: string;
      eventType: typeof TimelineEventType.COMMENT;
      payload: Prisma.InputJsonValue;
    };
    select: {
      createdAt: true;
      actor: { select: { displayName: true } };
    };
  }): Promise<{ createdAt: Date; actor: { displayName: string } }>;
};

type TimelineTransactionClient = {
  grantApplication: GrantApplicationLookup;
  reviewerAssignmentEpisode: ReviewerAssignmentLookup;
  timelineEvent: TimelineEventCreate;
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
};

export type ApplicationTimelinePrismaClient = TimelineTransactionClient & {
  $transaction<T>(
    work: (transaction: TimelineTransactionClient) => Promise<T>,
    options?: {
      isolationLevel?: Prisma.TransactionIsolationLevel;
    },
  ): Promise<T>;
};

const defaultClient: ApplicationTimelinePrismaClient = {
  grantApplication: {
    findFirst: async (args) => {
      const { prisma } = await import("@/lib/prisma");
      return prisma.grantApplication.findFirst(args);
    },
  },
  reviewerAssignmentEpisode: {
    findFirst: async (args) => {
      const { prisma } = await import("@/lib/prisma");
      return prisma.reviewerAssignmentEpisode.findFirst(args);
    },
  },
  timelineEvent: {
    create: async (args) => {
      const { prisma } = await import("@/lib/prisma");
      return prisma.timelineEvent.create(args);
    },
  },
  $queryRaw: async (query) => {
    const { prisma } = await import("@/lib/prisma");
    return prisma.$queryRaw(query);
  },
  $transaction: async (work, options) => {
    const { prisma } = await import("@/lib/prisma");
    return prisma.$transaction((transaction) => work(transaction), options);
  },
};

function isRecord(
  value: Prisma.JsonValue | null,
): value is Prisma.JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isApplicationStatus(
  value: Prisma.JsonValue | undefined,
): value is ApplicationStatus {
  return typeof value === "string" && APPLICATION_STATUSES.has(value);
}

const APPLICATION_STATUSES = new Set<string>(
  Object.values(ApplicationStatus),
);

function projectEvent(row: TimelineEventRow): TimelineEventView {
  const base = { createdAt: row.createdAt };

  switch (row.eventType) {
    case TimelineEventType.APPLICATION_CREATED:
      return { ...base, type: TimelineEventType.APPLICATION_CREATED };
    case TimelineEventType.STATUS_CHANGED: {
      const payload = isRecord(row.payload) ? row.payload : null;
      if (
        !payload ||
        !isApplicationStatus(payload.from) ||
        !isApplicationStatus(payload.to)
      ) {
        throw new Error("A status timeline event has an invalid payload.");
      }
      return {
        ...base,
        type: TimelineEventType.STATUS_CHANGED,
        from: payload.from,
        to: payload.to,
      };
    }
    case TimelineEventType.REVIEWER_ASSIGNED:
      return { ...base, type: TimelineEventType.REVIEWER_ASSIGNED };
    case TimelineEventType.REVIEWER_REMOVED:
      return { ...base, type: TimelineEventType.REVIEWER_REMOVED };
    case TimelineEventType.COMMENT: {
      const payload = isRecord(row.payload) ? row.payload : null;
      if (
        typeof payload?.comment !== "string" ||
        typeof row.actorDisplayName !== "string"
      ) {
        throw new Error("A comment timeline event has an invalid projection.");
      }
      return {
        ...base,
        type: TimelineEventType.COMMENT,
        comment: payload.comment,
        authorDisplayName: row.actorDisplayName,
      };
    }
    default:
      throw new Error("The timeline query returned an unapproved event type.");
  }
}

function buildTimelinePageQuery(
  applicationId: string,
  cursor: TimelineCursor | null,
): Prisma.Sql {
  const cursorPredicate = cursor
    ? Prisma.sql`AND (
        event."createdAt" < ${cursor.createdAt}::timestamptz
        OR (
          event."createdAt" = ${cursor.createdAt}::timestamptz
          AND event."id" < ${cursor.id}::uuid
        )
      )`
    : Prisma.empty;

  return Prisma.sql`
    SELECT
      event."id"::text AS "id",
      event."eventType"::text AS "eventType",
      CASE
        WHEN event."eventType"::text IN ('STATUS_CHANGED', 'COMMENT')
          THEN event."payload"
        ELSE NULL
      END AS "payload",
      to_char(
        event."createdAt" AT TIME ZONE 'UTC',
        'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
      ) AS "createdAt",
      CASE
        WHEN event."eventType"::text = 'COMMENT' THEN actor."displayName"
        ELSE NULL
      END AS "actorDisplayName"
    FROM "timeline_events" AS event
    INNER JOIN "users" AS actor ON actor."id" = event."actorId"
    WHERE event."applicationId" = ${applicationId}::uuid
      AND event."eventType"::text IN (${Prisma.join(APPROVED_EVENT_TYPES)})
      ${cursorPredicate}
    ORDER BY event."createdAt" DESC, event."id" DESC
    LIMIT ${TIMELINE_PAGE_SIZE + 1}
  `;
}

async function hasAccess(
  client: TimelineTransactionClient,
  principal: TimelinePrincipal,
  applicationId: string,
): Promise<boolean> {
  if (principal.role === UserRole.PROGRAM_OFFICER) {
    return (
      (await client.grantApplication.findFirst({
        where: { id: applicationId, ownerId: principal.id },
        select: { id: true },
      })) !== null
    );
  }

  if (principal.role !== UserRole.REVIEWER) {
    return false;
  }

  return (
    (await client.reviewerAssignmentEpisode.findFirst({
      where: buildReviewerAssignmentAccessWhere(applicationId, principal.id),
      select: { id: true },
    })) !== null
  );
}

function projectPage(
  rows: TimelineEventRow[],
  applicationId: string,
): TimelinePage {
  const hasMore = rows.length > TIMELINE_PAGE_SIZE;
  const pageRows = rows.slice(0, TIMELINE_PAGE_SIZE);
  const events = pageRows.map(projectEvent);
  const lastRow = pageRows[pageRows.length - 1];

  return {
    events,
    nextCursor:
      hasMore && lastRow
        ? encodeTimelineCursor(
            {
              createdAt: lastRow.createdAt,
              id: lastRow.id,
            },
            applicationId,
          )
        : null,
  };
}

export function createApplicationTimelineRepository(
  client: ApplicationTimelinePrismaClient = defaultClient,
): ApplicationTimelineRepository {
  return {
    async listEvents(principal, applicationId, cursor) {
      return client.$transaction(
        async (transaction) => {
          if (!(await hasAccess(transaction, principal, applicationId))) {
            return null;
          }

          const rows = await transaction.$queryRaw<TimelineEventRow[]>(
            buildTimelinePageQuery(applicationId, cursor),
          );
          return projectPage(rows, applicationId);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    },

    async appendComment(principal, applicationId, comment) {
      return client.$transaction(async (transaction) => {
        if (principal.role === UserRole.REVIEWER) {
          await lockApplicationAndReviewer(
            {
              lockApplication: async (id) => {
                await transaction.$queryRaw(
                  Prisma.sql`SELECT "id" FROM "grant_applications" WHERE "id" = ${id}::uuid FOR UPDATE`,
                );
              },
              lockReviewer: async (id) => {
                await transaction.$queryRaw(
                  Prisma.sql`SELECT "id" FROM "users" WHERE "id" = ${id}::uuid FOR UPDATE`,
                );
              },
            },
            applicationId,
            principal.id,
          );
        }

        if (!(await hasAccess(transaction, principal, applicationId))) {
          return null;
        }

        const event = await transaction.timelineEvent.create({
          data: {
            applicationId,
            actorId: principal.id,
            eventType: TimelineEventType.COMMENT,
            payload: { comment },
          },
          select: {
            createdAt: true,
            actor: { select: { displayName: true } },
          },
        });

        return {
          type: TimelineEventType.COMMENT,
          createdAt: event.createdAt.toISOString(),
          comment,
          authorDisplayName: event.actor.displayName,
        };
      });
    },
  };
}
