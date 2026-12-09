"use client";

import {
  ApplicationStatus,
  TimelineEventType,
} from "@/generated/prisma/enums";
import type {
  TimelineEventView,
  TimelinePage,
} from "@/lib/application-timeline/types";
import { useRef, useState, type FormEvent } from "react";

const MAX_COMMENT_LENGTH = 5_000;

const statusLabels: Record<ApplicationStatus, string> = {
  [ApplicationStatus.SUBMITTED]: "Submitted",
  [ApplicationStatus.ASSIGNED]: "Assigned",
  [ApplicationStatus.UNDER_REVIEW]: "Under review",
  [ApplicationStatus.DECIDED]: "Decided",
};

export type TimelineRequestLock = { current: boolean };
type Fetcher = typeof fetch;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isApplicationStatus(
  value: unknown,
): value is ApplicationStatus {
  return (
    typeof value === "string" &&
    Object.values(ApplicationStatus).some((status) => status === value)
  );
}

function parseNullableStatus(
  value: unknown,
): ApplicationStatus | null | undefined {
  if (value === null) {
    return null;
  }
  return isApplicationStatus(value) ? value : undefined;
}

function parseTimelineEvent(value: unknown): TimelineEventView | null {
  if (
    !isRecord(value) ||
    typeof value.createdAt !== "string" ||
    !Number.isFinite(Date.parse(value.createdAt))
  ) {
    return null;
  }

  const { createdAt } = value;
  switch (value.type) {
    case TimelineEventType.APPLICATION_CREATED:
      return { type: TimelineEventType.APPLICATION_CREATED, createdAt };
    case TimelineEventType.STATUS_CHANGED: {
      const from = parseNullableStatus(value.from);
      const to = parseNullableStatus(value.to);
      return from === undefined || to === undefined
        ? null
        : { type: TimelineEventType.STATUS_CHANGED, createdAt, from, to };
    }
    case TimelineEventType.REVIEWER_ASSIGNED:
      return { type: TimelineEventType.REVIEWER_ASSIGNED, createdAt };
    case TimelineEventType.REVIEWER_REMOVED:
      return { type: TimelineEventType.REVIEWER_REMOVED, createdAt };
    case TimelineEventType.COMMENT:
      return typeof value.comment === "string" &&
        (value.authorDisplayName === undefined ||
          typeof value.authorDisplayName === "string")
        ? {
            type: TimelineEventType.COMMENT,
            createdAt,
            comment: value.comment,
            ...(typeof value.authorDisplayName === "string"
              ? { authorDisplayName: value.authorDisplayName }
              : {}),
          }
        : null;
    default:
      return null;
  }
}

function parseTimelinePage(value: unknown): TimelinePage | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.events) ||
    !(typeof value.nextCursor === "string" || value.nextCursor === null)
  ) {
    return null;
  }

  const events: TimelineEventView[] = [];
  for (const valueEvent of value.events) {
    const event = parseTimelineEvent(valueEvent);
    if (!event) {
      return null;
    }
    events.push(event);
  }

  return { events, nextCursor: value.nextCursor };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function responseError(value: unknown, fallback: string): string {
  return isRecord(value) && typeof value.error === "string"
    ? value.error
    : fallback;
}

function timelinePath(applicationId: string): string {
  return `/api/applications/${encodeURIComponent(applicationId)}/timeline`;
}

function timelineEventKey(event: TimelineEventView): string {
  switch (event.type) {
    case TimelineEventType.APPLICATION_CREATED:
    case TimelineEventType.REVIEWER_ASSIGNED:
    case TimelineEventType.REVIEWER_REMOVED:
      return JSON.stringify([event.type, event.createdAt]);
    case TimelineEventType.STATUS_CHANGED:
      return JSON.stringify([
        event.type,
        event.createdAt,
        event.from,
        event.to,
      ]);
    case TimelineEventType.COMMENT:
      return JSON.stringify([
        event.type,
        event.createdAt,
        event.authorDisplayName,
        event.comment,
      ]);
  }
}

export function mergeOlderTimelineEvents(
  existing: TimelineEventView[],
  older: TimelineEventView[],
): TimelineEventView[] {
  return [...older, ...existing];
}

export function validateTimelineComment(value: string): string | null {
  const normalized = value.trim();
  if (!normalized) {
    return "Enter a comment.";
  }
  if (normalized.length > MAX_COMMENT_LENGTH) {
    return `Use ${MAX_COMMENT_LENGTH} characters or fewer.`;
  }
  return null;
}

export async function postTimelineComment(
  applicationId: string,
  comment: string,
  lock: TimelineRequestLock,
  fetcher: Fetcher = fetch,
): Promise<TimelineEventView | null> {
  if (lock.current) {
    return null;
  }
  lock.current = true;

  try {
    const response = await fetcher(timelinePath(applicationId), {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comment }),
    });
    const payload = await readJson(response);
    if (!response.ok) {
      throw new Error(
        responseError(
          payload,
          "The comment could not be added. Please try again.",
        ),
      );
    }

    const event =
      isRecord(payload) && "event" in payload
        ? parseTimelineEvent(payload.event)
        : null;
    if (event?.type !== TimelineEventType.COMMENT) {
      throw new Error("The comment could not be added. Please try again.");
    }
    return event;
  } finally {
    lock.current = false;
  }
}

export async function fetchOlderTimelinePage(
  applicationId: string,
  cursor: string,
  lock: TimelineRequestLock,
  loadedCursors: Set<string>,
  fetcher: Fetcher = fetch,
): Promise<TimelinePage | null> {
  if (lock.current || loadedCursors.has(cursor)) {
    return null;
  }
  lock.current = true;

  try {
    const query = new URLSearchParams({ cursor });
    const response = await fetcher(
      `${timelinePath(applicationId)}?${query.toString()}`,
      { credentials: "same-origin", cache: "no-store" },
    );
    const payload = await readJson(response);
    if (!response.ok) {
      throw new Error(
        responseError(
          payload,
          "Older timeline events could not be loaded. Please try again.",
        ),
      );
    }

    const page = parseTimelinePage(payload);
    if (!page) {
      throw new Error(
        "Older timeline events could not be loaded. Please try again.",
      );
    }
    loadedCursors.add(cursor);
    return page;
  } finally {
    lock.current = false;
  }
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "Unknown time";
  }
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    timeZone: "UTC",
    timeZoneName: "short",
    year: "numeric",
  }).format(date);
}

function statusLabel(status: ApplicationStatus | null): string {
  return status ? statusLabels[status] : "Unknown status";
}

function TimelineEventDescription({
  event,
}: {
  event: TimelineEventView;
}) {
  switch (event.type) {
    case TimelineEventType.APPLICATION_CREATED:
      return <p>Application created.</p>;
    case TimelineEventType.STATUS_CHANGED:
      return (
        <p>
          Status changed from <strong>{statusLabel(event.from)}</strong> to{" "}
          <strong>{statusLabel(event.to)}</strong>.
        </p>
      );
    case TimelineEventType.REVIEWER_ASSIGNED:
      return <p>A reviewer was assigned to this application.</p>;
    case TimelineEventType.REVIEWER_REMOVED:
      return <p>A reviewer assignment was removed.</p>;
    case TimelineEventType.COMMENT:
      return (
        <div className="space-y-2">
          <p>
            {event.authorDisplayName ? (
              <>
                <span className="font-semibold">
                  {event.authorDisplayName}
                </span>{" "}
                commented:
              </>
            ) : (
              "Comment:"
            )}
          </p>
          <p className="break-words whitespace-pre-wrap">{event.comment}</p>
        </div>
      );
  }
}

type ApplicationTimelineViewProps = {
  events: TimelineEventView[];
  comment: string;
  commentError: string;
  statusMessage: string;
  isSubmitting: boolean;
  nextCursor: string | null;
  isLoadingOlder: boolean;
  loadError: string;
  onCommentChange: (value: string) => void;
  onSubmitComment: (event: FormEvent<HTMLFormElement>) => void;
  onLoadOlder: () => void;
};

export function ApplicationTimelineView({
  events,
  comment,
  commentError,
  statusMessage,
  isSubmitting,
  nextCursor,
  isLoadingOlder,
  loadError,
  onCommentChange,
  onSubmitComment,
  onLoadOlder,
}: ApplicationTimelineViewProps) {
  const remainingCharacters = Math.max(0, MAX_COMMENT_LENGTH - comment.length);

  return (
    <section
      aria-labelledby="application-timeline-heading"
      className="surface-card space-y-6 p-5 sm:p-6"
    >
      <div>
        <h2
          className="text-lg font-semibold tracking-tight text-foreground"
          id="application-timeline-heading"
        >
          Application timeline
        </h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          Application activity and comments, from oldest to newest.
        </p>
      </div>

      {events.length === 0 ? (
        <p className="text-sm leading-6 text-muted">
          No timeline events have been recorded yet.
        </p>
      ) : (
        <ol
          aria-label="Timeline events, oldest to newest"
          aria-busy={isLoadingOlder}
          className="space-y-5"
        >
          {events.map((event, index) => (
            <li
              className="border-l-2 border-border pl-4 sm:pl-5"
              key={`${timelineEventKey(event)}:${index}`}
            >
              <article className="space-y-1.5">
                <time
                  className="text-xs text-muted"
                  dateTime={event.createdAt}
                >
                  {formatTimestamp(event.createdAt)}
                </time>
                <div className="text-sm leading-6 text-foreground">
                  <TimelineEventDescription event={event} />
                </div>
              </article>
            </li>
          ))}
        </ol>
      )}

      {nextCursor ? (
        <div className="space-y-3">
          {loadError ? (
            <p aria-live="assertive" className="text-sm text-rose-700" role="alert">
              {loadError}
            </p>
          ) : null}
          <button
            aria-busy={isLoadingOlder}
            className="button-secondary min-h-11 w-full px-4 sm:w-auto"
            disabled={isLoadingOlder}
            onClick={onLoadOlder}
            type="button"
          >
            {isLoadingOlder ? "Loading older events…" : "Load Older"}
          </button>
        </div>
      ) : null}

      <form
        className="space-y-3 border-t border-border pt-5"
        onSubmit={onSubmitComment}
      >
        <div className="space-y-1.5">
          <label
            className="text-sm font-semibold text-foreground"
            htmlFor="application-timeline-comment"
          >
            Add a comment
          </label>
          <textarea
            aria-describedby={
              commentError
                ? "application-timeline-comment-count application-timeline-comment-error"
                : "application-timeline-comment-count"
            }
            aria-invalid={commentError ? true : undefined}
            aria-required="true"
            className="min-h-28 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            disabled={isSubmitting}
            id="application-timeline-comment"
            maxLength={MAX_COMMENT_LENGTH}
            onChange={(event) => onCommentChange(event.target.value)}
            value={comment}
          />
          <p
            className="text-xs text-muted"
            id="application-timeline-comment-count"
            aria-live="polite"
          >
            {remainingCharacters} characters remaining
          </p>
          {commentError ? (
            <p
              aria-live="assertive"
              className="text-sm text-rose-700"
              id="application-timeline-comment-error"
              role="alert"
            >
              {commentError}
            </p>
          ) : null}
        </div>
        {statusMessage ? (
          <p
            aria-live="polite"
            className="text-sm text-emerald-800"
            role="status"
          >
            {statusMessage}
          </p>
        ) : null}
        <button
          aria-busy={isSubmitting}
          className="button-primary min-h-11 px-4"
          disabled={isSubmitting}
          type="submit"
        >
          {isSubmitting ? "Adding comment…" : "Add comment"}
        </button>
      </form>
    </section>
  );
}

export function ApplicationTimeline({
  applicationId,
  initialPage,
}: {
  applicationId: string;
  initialPage: TimelinePage;
}) {
  const [events, setEvents] = useState(() => [...initialPage.events].reverse());
  const [nextCursor, setNextCursor] = useState(initialPage.nextCursor);
  const [comment, setComment] = useState("");
  const [commentError, setCommentError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [loadError, setLoadError] = useState("");
  const submitLock = useRef(false);
  const loadLock = useRef(false);
  const loadedCursors = useRef(new Set<string>());

  async function handleSubmitComment(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    if (submitLock.current) {
      return;
    }

    const validationError = validateTimelineComment(comment);
    if (validationError) {
      setCommentError(validationError);
      setStatusMessage("");
      return;
    }

    setIsSubmitting(true);
    setCommentError("");
    setStatusMessage("");
    try {
      const newEvent = await postTimelineComment(
        applicationId,
        comment.trim(),
        submitLock,
      );
      if (!newEvent) {
        return;
      }
      setEvents((current) => [...current, newEvent]);
      setComment("");
      setStatusMessage("Comment added to the timeline.");
    } catch (error) {
      setCommentError(
        error instanceof Error
          ? error.message
          : "The comment could not be added. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleLoadOlder(): Promise<void> {
    if (!nextCursor || loadLock.current) {
      return;
    }

    setIsLoadingOlder(true);
    setLoadError("");
    try {
      const page = await fetchOlderTimelinePage(
        applicationId,
        nextCursor,
        loadLock,
        loadedCursors.current,
      );
      if (!page) {
        return;
      }
      setEvents((current) =>
        mergeOlderTimelineEvents(current, [...page.events].reverse()),
      );
      setNextCursor(page.nextCursor);
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : "Older timeline events could not be loaded. Please try again.",
      );
    } finally {
      setIsLoadingOlder(false);
    }
  }

  function handleCommentChange(value: string): void {
    setComment(value);
    setCommentError("");
    setStatusMessage("");
  }

  return (
    <ApplicationTimelineView
      comment={comment}
      commentError={commentError}
      events={events}
      isLoadingOlder={isLoadingOlder}
      isSubmitting={isSubmitting}
      loadError={loadError}
      nextCursor={nextCursor}
      onCommentChange={handleCommentChange}
      onLoadOlder={() => void handleLoadOlder()}
      onSubmitComment={(event) => void handleSubmitComment(event)}
      statusMessage={statusMessage}
    />
  );
}
