import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApplicationStatus,
  TimelineEventType,
  UserRole,
} from "@/generated/prisma/enums";
import {
  ApplicationTimelineAccessDeniedError,
  createApplicationTimelineService,
} from "./service";
import type {
  ApplicationTimelineRepository,
  TimelinePrincipal,
} from "./types";

const principal: TimelinePrincipal = {
  id: "00000000-0000-4000-8000-000000000001",
  displayName: "Program Officer",
  email: "officer@fundora.test",
  role: UserRole.PROGRAM_OFFICER,
};

function createRepository(
  overrides: Partial<ApplicationTimelineRepository> = {},
): ApplicationTimelineRepository {
  return {
    async listEvents() {
      return { events: [], nextCursor: null };
    },
    async appendComment() {
      return {
        type: TimelineEventType.COMMENT,
        createdAt: "2026-12-08T16:19:03.123Z",
        comment: "Posted",
        authorDisplayName: principal.displayName,
      };
    },
    ...overrides,
  };
}

test("reads through the repository using the authenticated principal", async () => {
  let receivedPrincipal: TimelinePrincipal | undefined;
  const service = createApplicationTimelineService(
    createRepository({
      async listEvents(requestPrincipal, applicationId, cursor) {
        receivedPrincipal = requestPrincipal;
        assert.equal(applicationId, "application-1");
        assert.equal(cursor, null);
        return {
          events: [
            {
              type: TimelineEventType.STATUS_CHANGED,
              createdAt: "2026-12-08T16:19:03.123456Z",
              from: ApplicationStatus.SUBMITTED,
              to: ApplicationStatus.ASSIGNED,
            },
          ],
          nextCursor: null,
        };
      },
    }),
  );

  const result = await service.getTimeline(principal, "application-1", null);
  assert.equal(receivedPrincipal, principal);
  assert.equal(result.events[0]?.type, TimelineEventType.STATUS_CHANGED);
});

test("denies a timeline read when the repository reports no eligible access", async () => {
  const service = createApplicationTimelineService(
    createRepository({
      async listEvents() {
        return null;
      },
    }),
  );

  await assert.rejects(
    service.getTimeline(principal, "application-1", null),
    ApplicationTimelineAccessDeniedError,
  );
});

test("uses the authenticated principal as comment actor and stores trimmed input", async () => {
  let receivedPrincipal: TimelinePrincipal | undefined;
  let receivedComment: string | undefined;
  const reviewer = { ...principal, role: UserRole.REVIEWER };
  const service = createApplicationTimelineService(
    createRepository({
      async appendComment(requestPrincipal, _applicationId, comment) {
        receivedPrincipal = requestPrincipal;
        receivedComment = comment;
        return {
          type: TimelineEventType.COMMENT,
          createdAt: "2026-12-08T16:19:03.123Z",
          comment,
          authorDisplayName: requestPrincipal.displayName,
        };
      },
    }),
  );

  const event = await service.addComment(reviewer, "application-1", {
    comment: "  Progress update  ",
  });

  assert.equal(receivedPrincipal, reviewer);
  assert.equal(receivedComment, "Progress update");
  assert.equal(event.type, TimelineEventType.COMMENT);
  if (event.type !== TimelineEventType.COMMENT) {
    assert.fail("Expected a comment event.");
  }
  assert.equal(event.comment, "Progress update");
});

test("denies a comment when transactional repository authorization fails", async () => {
  const service = createApplicationTimelineService(
    createRepository({
      async appendComment() {
        return null;
      },
    }),
  );

  await assert.rejects(
    service.addComment(principal, "application-1", { comment: "Update" }),
    ApplicationTimelineAccessDeniedError,
  );
});
