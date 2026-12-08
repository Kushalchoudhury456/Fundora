import "server-only";

import {
  authErrorResponse,
  type AuthenticatedUser,
} from "@/lib/auth/authorization";
import {
  isSameOriginRequest,
  readBoundedJsonBody,
} from "@/lib/auth/request-security";
import {
  buildAssignmentDiagnostic,
  type AssignmentDiagnostic,
} from "./handlers";
import {
  BulkAssignmentTooLargeError,
  type BulkAssignmentResult,
} from "./bulk-service";
import { ProgramOfficerRequiredError } from "./service";
import { AssignmentInputValidationError } from "./validation";

const MAX_BODY_BYTES = 8 * 1024;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" };

export type BulkAssignmentHandlerService = {
  bulkAssign: (
    programOfficerId: string,
    input: unknown,
  ) => Promise<BulkAssignmentResult>;
};

export type BulkAssignmentHandlerDependencies = {
  requireProgramOfficer: () => Promise<AuthenticatedUser>;
  service: BulkAssignmentHandlerService;
  logUnexpectedError?: (diagnostic: AssignmentDiagnostic) => void;
};

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: PRIVATE_HEADERS });
}

function defaultLogUnexpectedError(diagnostic: AssignmentDiagnostic): void {
  console.error("[assignments] Unexpected error", diagnostic);
}

export function createBulkAssignmentHandlers(
  dependencies: BulkAssignmentHandlerDependencies,
) {
  const logUnexpectedError =
    dependencies.logUnexpectedError ?? defaultLogUnexpectedError;

  return {
    async bulkAssign(request: Request): Promise<Response> {
      try {
        const user = await dependencies.requireProgramOfficer();
        if (!isSameOriginRequest(request)) {
          return jsonResponse({ error: "Invalid request origin." }, 403);
        }

        const body = await readBoundedJsonBody(
          request,
          MAX_BODY_BYTES,
          "Send bulk assignment details as JSON.",
        );
        if (!body.ok) {
          return jsonResponse({ error: body.message }, body.status);
        }

        // The Program Officer comes only from the session; the body is parsed
        // and strictly validated (unknown keys rejected) by the service.
        const result = await dependencies.service.bulkAssign(
          user.id,
          body.value,
        );
        return jsonResponse({ result });
      } catch (error) {
        const authentication = authErrorResponse(error);
        if (authentication) {
          return jsonResponse(
            await authentication.json(),
            authentication.status,
          );
        }
        if (error instanceof AssignmentInputValidationError) {
          return jsonResponse(
            {
              error: "Review the highlighted fields.",
              fields: error.fieldErrors,
            },
            400,
          );
        }
        if (error instanceof ProgramOfficerRequiredError) {
          return jsonResponse({ error: "Forbidden." }, 403);
        }
        if (error instanceof BulkAssignmentTooLargeError) {
          return jsonResponse(
            {
              error:
                "This funding round has too many eligible applications for one bulk assignment. No assignments were made.",
            },
            422,
          );
        }
        try {
          logUnexpectedError(buildAssignmentDiagnostic("bulkAssign", error));
        } catch {
          // Diagnostics must never change the HTTP response.
        }
        return jsonResponse(
          { error: "The assignment request could not be completed." },
          500,
        );
      }
    },
  };
}
