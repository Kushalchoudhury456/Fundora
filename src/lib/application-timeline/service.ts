import { UserRole } from "@/generated/prisma/enums";
import type {
  ApplicationTimelineRepository,
  TimelinePage,
  TimelinePrincipal,
  TimelineEventView,
} from "./types";
import type { TimelineCursor } from "./validation";
import { parseTimelineComment } from "./validation";

export class ApplicationTimelineAccessDeniedError extends Error {
  constructor() {
    super("The application timeline is not available.");
    this.name = "ApplicationTimelineAccessDeniedError";
  }
}

function assertTimelinePrincipal(principal: TimelinePrincipal): void {
  if (
    principal.role !== UserRole.PROGRAM_OFFICER &&
    principal.role !== UserRole.REVIEWER
  ) {
    throw new ApplicationTimelineAccessDeniedError();
  }
}

export function createApplicationTimelineService(
  repository: ApplicationTimelineRepository,
) {
  return {
    async getTimeline(
      principal: TimelinePrincipal,
      applicationId: string,
      cursor: TimelineCursor | null,
    ): Promise<TimelinePage> {
      assertTimelinePrincipal(principal);
      const page = await repository.listEvents(
        principal,
        applicationId,
        cursor,
      );
      if (!page) {
        throw new ApplicationTimelineAccessDeniedError();
      }
      return page;
    },

    async addComment(
      principal: TimelinePrincipal,
      applicationId: string,
      input: unknown,
    ): Promise<TimelineEventView> {
      assertTimelinePrincipal(principal);
      const comment = parseTimelineComment(input);
      const event = await repository.appendComment(
        principal,
        applicationId,
        comment,
      );
      if (!event) {
        throw new ApplicationTimelineAccessDeniedError();
      }
      return event;
    },
  };
}
