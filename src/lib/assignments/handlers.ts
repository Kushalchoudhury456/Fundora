import "server-only";

import {
  authErrorResponse,
  type AuthenticatedUser,
} from "@/lib/auth/authorization";
import {
  isSameOriginRequest,
  readBoundedJsonBody,
} from "@/lib/auth/request-security";
import { ApplicationNotFoundError } from "@/lib/grant-applications/service";
import { ConflictPreventsAssignmentError } from "@/lib/reviews/assignment-eligibility";
import {
  ArchivedApplicationAssignmentError,
  ApplicationNotAssignableError,
  AssignmentDueDateUpdateConflictError,
  AssignmentNotActiveError,
  AssignmentNotFoundError,
  AssignmentNotRemovableError,
  AssignmentRemovalConflictError,
  DuplicateActiveAssignmentError,
  ProgramOfficerRequiredError,
  ReviewerAssignmentCapacityError,
  ReviewerNotEligibleError,
  type AssignmentRecord,
} from "./service";
import {
  assertAssignmentIdentifier,
  AssignmentInputValidationError,
  parseCreateAssignmentInput,
  parseUpdateAssignmentDueDateInput,
} from "./validation";

const MAX_BODY_BYTES = 8 * 1024;
const MAX_EMPTY_ACTION_BODY_BYTES = 1024;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" };

export type AssignmentHandlerService = {
  createAssignment: (
    programOfficerId: string,
    applicationId: string,
    input: unknown,
  ) => Promise<AssignmentRecord>;
  listApplicationAssignments: (
    programOfficerId: string,
    applicationId: string,
  ) => Promise<AssignmentRecord[] | null>;
  updateAssignmentDueDate: (
    programOfficerId: string,
    applicationId: string,
    assignmentEpisodeId: string,
    input: unknown,
  ) => Promise<AssignmentRecord>;
  removeAssignment: (
    programOfficerId: string,
    applicationId: string,
    assignmentEpisodeId: string,
  ) => Promise<AssignmentRecord>;
};

export type AssignmentHandlerDependencies = {
  requireProgramOfficer: () => Promise<AuthenticatedUser>;
  service: AssignmentHandlerService;
};

type ApplicationRouteContext = {
  params: Promise<{ applicationId: string }>;
};

type AssignmentRouteContext = {
  params: Promise<{ applicationId: string; assignmentEpisodeId: string }>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: PRIVATE_HEADERS });
}

function badRequest(message: string, fields?: Record<string, string>) {
  return jsonResponse(
    fields ? { error: message, fields } : { error: message },
    400,
  );
}

function getErrorResponse(error: unknown): Response | null {
  if (error instanceof AssignmentInputValidationError) {
    return badRequest("Review the highlighted fields.", error.fieldErrors);
  }
  if (
    error instanceof ApplicationNotFoundError ||
    error instanceof AssignmentNotFoundError
  ) {
    return jsonResponse({ error: "Application or assignment not found." }, 404);
  }
  if (error instanceof ProgramOfficerRequiredError) {
    return jsonResponse({ error: "Forbidden." }, 403);
  }
  if (
    error instanceof ArchivedApplicationAssignmentError ||
    error instanceof ApplicationNotAssignableError ||
    error instanceof ConflictPreventsAssignmentError ||
    error instanceof DuplicateActiveAssignmentError ||
    error instanceof ReviewerAssignmentCapacityError ||
    error instanceof ReviewerNotEligibleError ||
    error instanceof AssignmentNotActiveError ||
    error instanceof AssignmentNotRemovableError ||
    error instanceof AssignmentDueDateUpdateConflictError ||
    error instanceof AssignmentRemovalConflictError
  ) {
    return jsonResponse(
      { error: "The assignment cannot be changed in its current state." },
      409,
    );
  }
  return null;
}

function parseApplicationId(value: string): string {
  assertAssignmentIdentifier(value, "applicationId");
  return value;
}

function parseAssignmentId(value: string): string {
  assertAssignmentIdentifier(value, "assignmentEpisodeId");
  return value;
}

async function readJson(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  const result = await readBoundedJsonBody(
    request,
    MAX_BODY_BYTES,
    "Send assignment details as JSON.",
  );
  return result.ok
    ? result
    : {
        ok: false,
        response: jsonResponse({ error: result.message }, result.status),
      };
}

async function validateEmptyActionBody(
  request: Request,
): Promise<Response | null> {
  if (request.body === null) {
    return null;
  }

  const result = await readBoundedJsonBody(
    request,
    MAX_EMPTY_ACTION_BODY_BYTES,
    "This action does not accept assignment fields.",
  );
  if (!result.ok) {
    return jsonResponse({ error: result.message }, result.status);
  }
  if (!isRecord(result.value) || Object.keys(result.value).length !== 0) {
    return badRequest("This action does not accept assignment fields.");
  }
  return null;
}

export function createAssignmentHandlers(
  dependencies: AssignmentHandlerDependencies,
) {
  async function handle(
    action: (user: AuthenticatedUser) => Promise<Response>,
  ): Promise<Response> {
    try {
      const user = await dependencies.requireProgramOfficer();
      return await action(user);
    } catch (error) {
      const authentication = authErrorResponse(error);
      if (authentication) {
        return jsonResponse(
          await authentication.json(),
          authentication.status,
        );
      }
      return (
        getErrorResponse(error) ??
        jsonResponse(
          { error: "The assignment request could not be completed." },
          500,
        )
      );
    }
  }

  function requireSameOrigin(request: Request): Response | null {
    return isSameOriginRequest(request)
      ? null
      : jsonResponse({ error: "Invalid request origin." }, 403);
  }

  return {
    listApplicationAssignments(
      _request: Request,
      context: ApplicationRouteContext,
    ): Promise<Response> {
      return handle(async (user) => {
        const { applicationId: rawId } = await context.params;
        const applicationId = parseApplicationId(rawId);
        const assignments =
          await dependencies.service.listApplicationAssignments(
            user.id,
            applicationId,
          );
        return assignments
          ? jsonResponse({ assignments })
          : jsonResponse({ error: "Application not found." }, 404);
      });
    },

    createAssignment(
      request: Request,
      context: ApplicationRouteContext,
    ): Promise<Response> {
      return handle(async (user) => {
        const originError = requireSameOrigin(request);
        if (originError) {
          return originError;
        }

        const { applicationId: rawId } = await context.params;
        const applicationId = parseApplicationId(rawId);
        const body = await readJson(request);
        if (!body.ok) {
          return body.response;
        }

        const input = parseCreateAssignmentInput(body.value);
        const assignment = await dependencies.service.createAssignment(
          user.id,
          applicationId,
          input,
        );
        return jsonResponse({ assignment }, 201);
      });
    },

    updateAssignmentDueDate(
      request: Request,
      context: AssignmentRouteContext,
    ): Promise<Response> {
      return handle(async (user) => {
        const originError = requireSameOrigin(request);
        if (originError) {
          return originError;
        }

        const { applicationId: rawApplicationId, assignmentEpisodeId: rawAssignmentId } =
          await context.params;
        const applicationId = parseApplicationId(rawApplicationId);
        const assignmentEpisodeId = parseAssignmentId(rawAssignmentId);
        const body = await readJson(request);
        if (!body.ok) {
          return body.response;
        }

        const input = parseUpdateAssignmentDueDateInput(body.value);
        const assignment =
          await dependencies.service.updateAssignmentDueDate(
            user.id,
            applicationId,
            assignmentEpisodeId,
            input,
          );
        return jsonResponse({ assignment });
      });
    },

    removeAssignment(
      request: Request,
      context: AssignmentRouteContext,
    ): Promise<Response> {
      return handle(async (user) => {
        const originError = requireSameOrigin(request);
        if (originError) {
          return originError;
        }

        const { applicationId: rawApplicationId, assignmentEpisodeId: rawAssignmentId } =
          await context.params;
        const applicationId = parseApplicationId(rawApplicationId);
        const assignmentEpisodeId = parseAssignmentId(rawAssignmentId);
        const bodyError = await validateEmptyActionBody(request);
        if (bodyError) {
          return bodyError;
        }

        const assignment = await dependencies.service.removeAssignment(
          user.id,
          applicationId,
          assignmentEpisodeId,
        );
        return jsonResponse({ assignment });
      });
    },
  };
}
