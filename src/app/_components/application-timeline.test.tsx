import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ApplicationStatus,
  TimelineEventType,
} from "@/generated/prisma/enums";
import {
  ApplicationTimeline,
  ApplicationTimelineView,
  fetchOlderTimelinePage,
  mergeOlderTimelineEvents,
  postTimelineComment,
  validateTimelineComment,
  type TimelineRequestLock,
} from "./application-timeline";
import type {
  TimelineEventView,
  TimelinePage,
} from "@/lib/application-timeline/types";

const createdAt = "2026-12-08T16:19:03.123456Z";
const commentEvent: TimelineEventView = {
  type: TimelineEventType.COMMENT,
  createdAt,
  comment: "A useful update.",
  authorDisplayName: "Program Officer",
};

function renderView(
  overrides: Partial<Parameters<typeof ApplicationTimelineView>[0]> = {},
): string {
  return renderToStaticMarkup(
    createElement(ApplicationTimelineView, {
      events: [],
      comment: "",
      commentError: "",
      statusMessage: "",
      isSubmitting: false,
      nextCursor: null,
      isLoadingOlder: false,
      loadError: "",
      onCommentChange: () => undefined,
      onSubmitComment: () => undefined,
      onLoadOlder: () => undefined,
      ...overrides,
    }),
  );
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("renders an accessible empty timeline and comment form", () => {
  const html = renderView();

  assert.match(html, /Application timeline/);
  assert.match(html, /No timeline events have been recorded yet/);
  assert.match(html, /<label[^>]*for="application-timeline-comment">Add a comment/);
  assert.match(html, /maxLength="5000"/);
  assert.match(html, /aria-required="true"/);
  assert.match(html, /5000 characters remaining/);
  assert.match(html, />Add comment<\/button>/);
});

test("renders all five event types in chronological order with safe descriptions", () => {
  const events: TimelineEventView[] = [
    { type: TimelineEventType.APPLICATION_CREATED, createdAt },
    {
      type: TimelineEventType.STATUS_CHANGED,
      createdAt,
      from: ApplicationStatus.SUBMITTED,
      to: ApplicationStatus.ASSIGNED,
    },
    { type: TimelineEventType.REVIEWER_ASSIGNED, createdAt },
    { type: TimelineEventType.REVIEWER_REMOVED, createdAt },
    commentEvent,
  ];
  const html = renderView({ events });
  const descriptions = [
    "Application created.",
    "Status changed from",
    "A reviewer was assigned to this application.",
    "A reviewer assignment was removed.",
    "Program Officer",
  ];

  const positions = descriptions.map((description) => html.indexOf(description));
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual(
    positions,
    [...positions].sort((left, right) => left - right),
  );
  assert.match(html, /Submitted<\/strong> to <strong>Assigned/);
  assert.match(html, /A useful update\./);
  assert.match(html, /<time[^>]*dateTime="2026-12-08T16:19:03\.123456Z"/);
  assert.doesNotMatch(html, /reviewerId|reviewer@example\.test|COI reason|payload/);
});

test("reverses the API's newest-first initial page for chronological display", () => {
  const newest: TimelineEventView = {
    type: TimelineEventType.COMMENT,
    createdAt: "2026-12-08T16:19:04.000000Z",
    comment: "Newest event",
    authorDisplayName: "Program Officer",
  };
  const oldest: TimelineEventView = {
    type: TimelineEventType.APPLICATION_CREATED,
    createdAt: "2026-12-07T10:00:00.000000Z",
  };
  const html = renderToStaticMarkup(
    createElement(ApplicationTimeline, {
      applicationId: "application-id",
      initialPage: { events: [newest, oldest], nextCursor: "opaque-cursor" },
    }),
  );

  assert.ok(html.indexOf("Application created.") < html.indexOf("Newest event"));
  assert.match(html, />Load Older<\/button>/);
});

test("renders comment content only as escaped text", () => {
  const html = renderView({
    events: [
      {
        ...commentEvent,
        comment: '<script>alert("x")</script>',
      },
    ],
  });

  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /dangerouslySetInnerHTML/);
});

test("renders reviewer-visible comments without author identity", () => {
  const html = renderView({
    events: [
      {
        type: TimelineEventType.COMMENT,
        createdAt,
        comment: "A redacted shared update.",
      },
    ],
  });

  assert.match(html, /A redacted shared update\./);
  assert.doesNotMatch(html, /Program Officer|Reviewer Name|reviewer@example\.test/);
});

test("validates blank and oversized comments and accepts the 5000-character limit", () => {
  assert.equal(validateTimelineComment("  \n "), "Enter a comment.");
  assert.equal(validateTimelineComment("x".repeat(5_000)), null);
  assert.equal(
    validateTimelineComment("x".repeat(5_001)),
    "Use 5000 characters or fewer.",
  );

  const html = renderView({
    comment: "hello",
    commentError: "Enter a comment.",
  });
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /application-timeline-comment-error/);
  assert.match(html, /4995 characters remaining/);
  assert.match(html, /role="alert">Enter a comment/);
});

test("renders pending, success, and error states accessibly", () => {
  const pending = renderView({
    comment: "Pending comment",
    isSubmitting: true,
    nextCursor: "opaque-cursor",
    isLoadingOlder: true,
  });
  assert.match(pending, /disabled=""[^>]*id="application-timeline-comment"/);
  assert.match(pending, /aria-busy="true"/);
  assert.match(pending, /Adding comment…/);
  assert.match(pending, /Loading older events…/);

  const completed = renderView({
    statusMessage: "Comment added to the timeline.",
    commentError: "",
  });
  assert.match(completed, /role="status">Comment added to the timeline/);

  const failed = renderView({
    comment: "Keep this after a failed submission",
    commentError: "The comment could not be added.",
    loadError: "Older timeline events could not be loaded.",
    nextCursor: "opaque-cursor",
  });
  assert.match(failed, /Keep this after a failed submission/);
  assert.match(failed, /role="alert">The comment could not be added/);
  assert.match(failed, /role="alert">Older timeline events could not be loaded/);
  assert.match(failed, />Load Older<\/button>/);
});

test("posts a comment with the expected request and projects only safe event fields", async () => {
  const lock: TimelineRequestLock = { current: false };
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const response = {
    event: {
      ...commentEvent,
      id: "database-id",
      email: "private@example.test",
      payload: { internal: true },
    },
  };
  const event = await postTimelineComment(
    "application/id",
    "A useful update.",
    lock,
    async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return jsonResponse(response, 201);
    },
  );

  assert.equal(event && "id" in event, false);
  assert.equal(event && "email" in event, false);
  assert.equal(event && "payload" in event, false);
  assert.deepEqual(event, commentEvent);
  assert.equal(
    requestUrl,
    "/api/applications/application%2Fid/timeline",
  );
  assert.equal(requestInit?.method, "POST");
  assert.equal(requestInit?.credentials, "same-origin");
  assert.equal(
    new Headers(requestInit?.headers).get("content-type"),
    "application/json",
  );
  assert.deepEqual(JSON.parse(String(requestInit?.body)), {
    comment: "A useful update.",
  });
  assert.equal(lock.current, false);
});

test("prevents duplicate comment submissions while a request is pending", async () => {
  const lock: TimelineRequestLock = { current: false };
  let resolveResponse: ((response: Response) => void) | undefined;
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls += 1;
    return new Promise<Response>((resolve) => {
      resolveResponse = resolve;
    });
  };

  const pending = postTimelineComment(
    "application-id",
    "A useful update.",
    lock,
    fetcher,
  );
  assert.equal(lock.current, true);
  assert.equal(
    await postTimelineComment(
      "application-id",
      "A useful update.",
      lock,
      fetcher,
    ),
    null,
  );
  assert.equal(calls, 1);

  resolveResponse?.(jsonResponse({ event: commentEvent }, 201));
  assert.deepEqual(await pending, commentEvent);
  assert.equal(lock.current, false);
});

test("keeps the form request failure safe and retryable", async () => {
  const lock: TimelineRequestLock = { current: false };

  await assert.rejects(
    postTimelineComment(
      "application-id",
      "Keep this comment",
      lock,
      async () =>
        jsonResponse(
          { error: "The comment could not be added. Please try again." },
          500,
        ),
    ),
    /The comment could not be added/,
  );
  assert.equal(lock.current, false);
});

test("loads older pages by cursor once and prepends events without reordering", async () => {
  const lock: TimelineRequestLock = { current: false };
  const loadedCursors = new Set<string>();
  const olderEvent: TimelineEventView = {
    type: TimelineEventType.APPLICATION_CREATED,
    createdAt: "2026-12-07T10:00:00.000000Z",
  };
  const olderPage: TimelinePage = {
    events: [olderEvent],
    nextCursor: null,
  };
  let requestUrl = "";
  let calls = 0;
  const fetcher: typeof fetch = async (input) => {
    calls += 1;
    requestUrl = String(input);
    return jsonResponse(olderPage);
  };

  const loaded = await fetchOlderTimelinePage(
    "application-id",
    "cursor+value",
    lock,
    loadedCursors,
    fetcher,
  );
  const duplicate = await fetchOlderTimelinePage(
    "application-id",
    "cursor+value",
    lock,
    loadedCursors,
    fetcher,
  );

  assert.deepEqual(loaded, olderPage);
  assert.equal(duplicate, null);
  assert.equal(calls, 1);
  assert.match(requestUrl, /cursor=cursor%2Bvalue/);
  assert.deepEqual(
    mergeOlderTimelineEvents([commentEvent], [olderEvent]),
    [olderEvent, commentEvent],
  );
  assert.equal(lock.current, false);
});

test("rejects malformed older-page projections without exposing extra fields", async () => {
  const lock: TimelineRequestLock = { current: false };
  const loadedCursors = new Set<string>();
  const safeComment: TimelineEventView = {
    ...commentEvent,
    comment: "A comment",
  };
  const result = await fetchOlderTimelinePage(
    "application-id",
    "cursor",
    lock,
    loadedCursors,
    async () =>
      jsonResponse({
        events: [
          {
            ...safeComment,
            id: "database-id",
            email: "private@example.test",
            payload: { secret: true },
          },
        ],
        nextCursor: null,
      }),
  );

  assert.deepEqual(result, { events: [safeComment], nextCursor: null });
  await assert.rejects(
    fetchOlderTimelinePage(
      "application-id",
      "another-cursor",
      lock,
      loadedCursors,
      async () =>
        jsonResponse({
          events: [{ type: "UNAPPROVED_EVENT", createdAt }],
          nextCursor: null,
        }),
    ),
    /Older timeline events could not be loaded/,
  );
});
