import {
  ApplicationStatus,
  TimelineEventType,
  UserRole,
} from "@/generated/prisma/enums";
import type { TimelineCursor } from "./validation";

export type TimelinePrincipal = {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
};

type TimelineEventBase = {
  createdAt: string;
};

export type TimelineEventView =
  | (TimelineEventBase & {
      type: typeof TimelineEventType.APPLICATION_CREATED;
    })
  | (TimelineEventBase & {
      type: typeof TimelineEventType.STATUS_CHANGED;
      from: ApplicationStatus | null;
      to: ApplicationStatus | null;
    })
  | (TimelineEventBase & {
      type: typeof TimelineEventType.REVIEWER_ASSIGNED;
    })
  | (TimelineEventBase & {
      type: typeof TimelineEventType.REVIEWER_REMOVED;
    })
  | (TimelineEventBase & {
      type: typeof TimelineEventType.COMMENT;
      comment: string;
      authorDisplayName?: string;
    });

export type TimelinePage = {
  events: TimelineEventView[];
  nextCursor: string | null;
};

export type ApplicationTimelineRepository = {
  listEvents(
    principal: TimelinePrincipal,
    applicationId: string,
    cursor: TimelineCursor | null,
  ): Promise<TimelinePage | null>;
  appendComment(
    principal: TimelinePrincipal,
    applicationId: string,
    comment: string,
  ): Promise<TimelineEventView | null>;
};
