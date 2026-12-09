import "server-only";

import {
  authErrorResponse,
  type AuthenticatedUser,
} from "@/lib/auth/authorization";
import {
  isSameOriginRequest,
  readBoundedJsonBody,
} from "@/lib/auth/request-security";
import { isApplicationId } from "@/lib/grant-applications/validation";
import {
  ApplicationTimelineAccessDeniedError,
} from "./service";
import type {
  TimelineEventView,
  TimelinePage,
  TimelinePrincipal,
} from "./types";
import {
  ApplicationTimelineInputValidationError,
  type TimelineCursor,
  parseTimelineCursorSearchParams,
} from "./validation";

const MAX_TIMELINE_BODY_BYTES = 32 * 1024;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" };

export type ApplicationTimelineHandlerService = {
  getTimeline(
    principal: TimelinePrincipal,
    applicationId: string,
    cursor: TimelineCursor | null,
  ): Promise<TimelinePage>;
  addComment(
    principal: TimelinePrincipal,
    applicationId: string,
    input: unknown,
  ): Promise<TimelineEventView>;
};

export type ApplicationTimelineHandlerDependencies = {
  requireUser: () => Promise<AuthenticatedUser>;
  service: ApplicationTimelineHandlerService;
};

type ApplicationTimelineRouteContext = {
  params: Promise<{ applicationId: string }>;
};

type JsonBodyResult =
  | { ok: true; value: unknown }
  | { ok: false; response: Response };

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: PRIVATE_HEADERS });
}

function parseApplicationId(applicationId: string): string {
  if (!isApplicationId(applicationId)) {
    throw new ApplicationTimelineInputValidationError({
      applicationId: "Enter a valid application ID.",
    });
  }
  return applicationId;
}

async function readCommentBody(request: Request): Promise<JsonBodyResult> {
  const result = await readBoundedJsonBody(
    request,
    MAX_TIMELINE_BODY_BYTES,
    "Send a timeline comment as JSON.",
  );
  return result.ok
    ? result
    : {
        ok: false,
        response: jsonResponse({ error: result.message }, result.status),
      };
}

function toTimelinePrincipal(user: AuthenticatedUser): TimelinePrincipal {
  return {
    id: user.id,
    displayName: user.displayName,
    email: user.email,
    role: user.role,
  };
}

export function createApplicationTimelineHandlers(
  dependencies: ApplicationTimelineHandlerDependencies,
) {
  async function handle(
    action: (principal: TimelinePrincipal) => Promise<Response>,
  ): Promise<Response> {
    try {
      const user = await dependencies.requireUser();
      return await action(toTimelinePrincipal(user));
    } catch (error) {
      const authentication = authErrorResponse(error);
      if (authentication) {
        return jsonResponse(
          await authentication.json(),
          authentication.status,
        );
      }
      if (error instanceof ApplicationTimelineInputValidationError) {
        return jsonResponse(
          {
            error: "Review the highlighted fields.",
            fields: error.fieldErrors,
          },
          400,
        );
      }
      if (error instanceof ApplicationTimelineAccessDeniedError) {
        return jsonResponse({ error: "Application timeline not found." }, 404);
      }
      return jsonResponse(
        { error: "The application timeline request could not be completed." },
        500,
      );
    }
  }

  return {
    getTimeline(
      request: Request,
      context: ApplicationTimelineRouteContext,
    ): Promise<Response> {
      return handle(async (principal) => {
        const { applicationId: rawApplicationId } = await context.params;
        const applicationId = parseApplicationId(rawApplicationId);
        const cursor = parseTimelineCursorSearchParams(
          new URL(request.url).searchParams,
          applicationId,
        );
        const page = await dependencies.service.getTimeline(
          principal,
          applicationId,
          cursor,
        );
        return jsonResponse(page);
      });
    },

    addComment(
      request: Request,
      context: ApplicationTimelineRouteContext,
    ): Promise<Response> {
      return handle(async (principal) => {
        if (!isSameOriginRequest(request)) {
          return jsonResponse({ error: "Invalid request origin." }, 403);
        }

        const { applicationId: rawApplicationId } = await context.params;
        const applicationId = parseApplicationId(rawApplicationId);
        const body = await readCommentBody(request);
        if (!body.ok) {
          return body.response;
        }

        const event = await dependencies.service.addComment(
          principal,
          applicationId,
          body.value,
        );
        return jsonResponse({ event }, 201);
      });
    },
  };
}
