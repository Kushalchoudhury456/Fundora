import "server-only";

import { unstable_rethrow } from "next/navigation";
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
  AssignmentNotDismissibleError,
  AssignmentNotActiveError,
  AssignmentNotFoundError,
  AssignmentNotOverdueError,
  AssignmentNotRemovableError,
  AssignmentRemovalConflictError,
  DuplicateActiveAssignmentError,
  ProgramOfficerRequiredError,
  ReviewerAssignmentCapacityError,
  ReviewerNotEligibleError,
  type AssignmentRecord,
  type OverdueAssignmentAlert,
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
  listOverdueAssignmentAlerts: (
    programOfficerId: string,
  ) => Promise<OverdueAssignmentAlert[]>;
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
  dismissOverdueAssignmentAlert: (
    programOfficerId: string,
    assignmentEpisodeId: string,
  ) => Promise<void>;
};

export type AssignmentDiagnostic = {
  operation: string;
  errorName: string;
  code?: string;
  meta?: Record<string, string>;
  adapter?: Record<string, string>;
  stack?: string;
};

export type AssignmentHandlerDependencies = {
  requireProgramOfficer: () => Promise<AuthenticatedUser>;
  service: AssignmentHandlerService;
  logUnexpectedError?: (diagnostic: AssignmentDiagnostic) => void;
};

// Only allow-listed keys are read, and only short identifier-like strings are
// kept, so request values, URLs, and query text are never logged.
const SAFE_META_KEYS = ["modelName", "target", "field_name", "column", "table"];
const SAFE_ADAPTER_KEYS = [
  "kind",
  "code",
  "originalCode",
  "severity",
  "table",
  "column",
  "constraint",
  "routine",
];
const MAX_DIAGNOSTIC_VALUE_LENGTH = 64;
const SAFE_DIAGNOSTIC_VALUE = /^[A-Za-z0-9_.:, -]+$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function safeValue(value: unknown): string | null {
  const text = Array.isArray(value)
    ? value.every((item) => typeof item === "string")
      ? value.join(",")
      : null
    : typeof value === "string"
      ? value
      : null;
  return text !== null &&
    text.length > 0 &&
    text.length <= MAX_DIAGNOSTIC_VALUE_LENGTH &&
    SAFE_DIAGNOSTIC_VALUE.test(text)
    ? text
    : null;
}

function pickSafe(
  source: unknown,
  keys: string[],
): Record<string, string> | undefined {
  if (!isObject(source)) {
    return undefined;
  }
  const picked: Record<string, string> = {};
  for (const key of keys) {
    const value = safeValue(source[key]);
    if (value !== null) {
      picked[key] = value;
    }
  }
  return Object.keys(picked).length > 0 ? picked : undefined;
}

function pickAdapterDetails(
  error: Error,
  meta: unknown,
): Record<string, string> | undefined {
  const adapterError = isObject(meta) ? meta.driverAdapterError : undefined;
  const candidates = [
    error.cause,
    isObject(error.cause) ? error.cause.cause : undefined,
    adapterError,
    isObject(adapterError) ? adapterError.cause : undefined,
  ];
  const adapter: Record<string, string> = {};
  for (const candidate of candidates) {
    Object.assign(adapter, pickSafe(candidate, SAFE_ADAPTER_KEYS));
  }
  return Object.keys(adapter).length > 0 ? adapter : undefined;
}

export function buildAssignmentDiagnostic(
  operation: string,
  error: unknown,
  includeStack = process.env.NODE_ENV === "development",
): AssignmentDiagnostic {
  if (!(error instanceof Error)) {
    return { operation, errorName: `NonError(${typeof error})` };
  }

  const diagnostic: AssignmentDiagnostic = {
    operation,
    errorName: safeValue(error.name) ?? "Error",
  };
  const details = error as { code?: unknown; meta?: unknown };
  const code = safeValue(details.code);
  if (code !== null) {
    diagnostic.code = code;
  }
  const meta = isObject(details.meta)
    ? pickSafe(details.meta, SAFE_META_KEYS)
    : undefined;
  if (meta) {
    diagnostic.meta = meta;
  }
  const adapter = pickAdapterDetails(error, details.meta);
  if (adapter) {
    diagnostic.adapter = adapter;
  }
  if (includeStack && error.stack) {
    // Drop the leading message lines: they may embed query text or credentials.
    const frames = error.stack
      .split("\n")
      .filter((line) => /^\s+at /.test(line));
    if (frames.length > 0) {
      diagnostic.stack = frames.join("\n");
    }
  }
  return diagnostic;
}

function defaultLogUnexpectedError(diagnostic: AssignmentDiagnostic): void {
  console.error("[assignments] Unexpected error", diagnostic);
}

type ApplicationRouteContext = {
  params: Promise<{ applicationId: string }>;
};

type AssignmentRouteContext = {
  params: Promise<{ applicationId: string; assignmentEpisodeId: string }>;
};

type AlertDismissalRouteContext = {
  params: Promise<{ assignmentEpisodeId: string }>;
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
    error instanceof AssignmentNotDismissibleError ||
    error instanceof AssignmentNotOverdueError ||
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
  const logUnexpectedError =
    dependencies.logUnexpectedError ?? defaultLogUnexpectedError;

  async function handle(
    operation: string,
    action: (user: AuthenticatedUser) => Promise<Response>,
  ): Promise<Response> {
    try {
      const user = await dependencies.requireProgramOfficer();
      return await action(user);
    } catch (error) {
      unstable_rethrow(error);
      const authentication = authErrorResponse(error);
      if (authentication) {
        return jsonResponse(
          await authentication.json(),
          authentication.status,
        );
      }
      const mapped = getErrorResponse(error);
      if (mapped) {
        return mapped;
      }
      try {
        logUnexpectedError(buildAssignmentDiagnostic(operation, error));
      } catch {
        // Diagnostics must never change the HTTP response.
      }
      return jsonResponse(
        { error: "The assignment request could not be completed." },
        500,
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
      return handle("listApplicationAssignments", async (user) => {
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

    listOverdueAssignmentAlerts(): Promise<Response> {
      return handle("listOverdueAssignmentAlerts", async (user) => {
        const alerts =
          await dependencies.service.listOverdueAssignmentAlerts(user.id);
        return jsonResponse({ alerts });
      });
    },

    createAssignment(
      request: Request,
      context: ApplicationRouteContext,
    ): Promise<Response> {
      return handle("createAssignment", async (user) => {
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
      return handle("updateAssignmentDueDate", async (user) => {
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
      return handle("removeAssignment", async (user) => {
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

    dismissOverdueAssignmentAlert(
      request: Request,
      context: AlertDismissalRouteContext,
    ): Promise<Response> {
      return handle("dismissOverdueAssignmentAlert", async (user) => {
        const originError = requireSameOrigin(request);
        if (originError) {
          return originError;
        }

        const { assignmentEpisodeId: rawAssignmentId } = await context.params;
        const assignmentEpisodeId = parseAssignmentId(rawAssignmentId);
        const bodyError = await validateEmptyActionBody(request);
        if (bodyError) {
          return bodyError;
        }

        await dependencies.service.dismissOverdueAssignmentAlert(
          user.id,
          assignmentEpisodeId,
        );
        return jsonResponse({ success: true });
      });
    },
  };
}
