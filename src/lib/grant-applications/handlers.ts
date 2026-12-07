import "server-only";

import {
  authErrorResponse,
  type AuthenticatedUser,
} from "@/lib/auth/authorization";
import {
  hasJsonContentType,
  isSameOriginRequest,
} from "@/lib/auth/request-security";
import {
  ApplicationNotFoundError,
  FundingRoundNotFoundError,
  type ApplicationListResult,
  type GrantApplicationRecord,
} from "./service";
import {
  InputValidationError,
  isApplicationId,
  parseApplicationListQuery,
  parseApplicationPatch,
  parseCreateApplicationInput,
} from "./validation";

const MAX_BODY_BYTES = 8 * 1024;
const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

export type ApplicationHandlerService = {
  listFundingRounds: () => Promise<{ id: string; name: string }[]>;
  listApplications: (
    ownerId: string,
    query: ReturnType<typeof parseApplicationListQuery>,
  ) => Promise<ApplicationListResult>;
  getApplication: (
    ownerId: string,
    id: string,
  ) => Promise<GrantApplicationRecord | null>;
  createApplication: (
    actorId: string,
    input: ReturnType<typeof parseCreateApplicationInput>,
  ) => Promise<GrantApplicationRecord>;
  updateApplication: (
    actorId: string,
    id: string,
    patch: ReturnType<typeof parseApplicationPatch>,
  ) => Promise<GrantApplicationRecord>;
  archiveApplication: (
    actorId: string,
    id: string,
  ) => Promise<GrantApplicationRecord>;
  restoreApplication: (
    actorId: string,
    id: string,
  ) => Promise<GrantApplicationRecord>;
};

export type ApplicationHandlerDependencies = {
  requireProgramOfficer: () => Promise<AuthenticatedUser>;
  service: ApplicationHandlerService;
};

type ApplicationRouteContext = {
  params: Promise<{ applicationId: string }>;
};

type JsonBodyResult =
  | { ok: true; value: unknown }
  | { ok: false; response: Response };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonResponse(
  body: unknown,
  status = 200,
): Response {
  return Response.json(body, {
    status,
    headers: NO_STORE_HEADERS,
  });
}

function badRequest(message: string, fields?: Record<string, string>) {
  return jsonResponse(
    fields ? { error: message, fields } : { error: message },
    400,
  );
}

async function readJsonBody(request: Request): Promise<JsonBodyResult> {
  if (!hasJsonContentType(request)) {
    return {
      ok: false,
      response: jsonResponse({ error: "Send application data as JSON." }, 415),
    };
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const declaredLength = Number(contentLength);
    if (!Number.isSafeInteger(declaredLength) || declaredLength < 0) {
      return {
        ok: false,
        response: jsonResponse({ error: "Invalid request." }, 400),
      };
    }
    if (declaredLength > MAX_BODY_BYTES) {
      return {
        ok: false,
        response: jsonResponse({ error: "Request body is too large." }, 413),
      };
    }
  }

  if (!request.body) {
    return {
      ok: false,
      response: jsonResponse({ error: "Invalid JSON request body." }, 400),
    };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let tooLarge = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value.byteLength > MAX_BODY_BYTES - totalBytes) {
        tooLarge = true;
        break;
      }
      totalBytes += value.byteLength;
      chunks.push(value);
    }
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: "Invalid request body." }, 400),
    };
  } finally {
    if (tooLarge) {
      try {
        await reader.cancel();
      } catch {
        // The size-limit response remains authoritative if cancellation fails.
      }
    }
    reader.releaseLock();
  }

  if (tooLarge) {
    return {
      ok: false,
      response: jsonResponse({ error: "Request body is too large." }, 413),
    };
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return {
      ok: true,
      value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    };
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: "Invalid JSON request body." }, 400),
    };
  }
}

function parseId(id: string): string {
  if (!isApplicationId(id)) {
    throw new InputValidationError({
      applicationId: "Enter a valid application ID.",
    });
  }
  return id;
}

export function createApplicationHandlers(
  dependencies: ApplicationHandlerDependencies,
) {
  async function handle(
    action: (user: AuthenticatedUser) => Promise<Response>,
  ): Promise<Response> {
    try {
      const user = await dependencies.requireProgramOfficer();
      return await action(user);
    } catch (error) {
      const authResponse = authErrorResponse(error);
      if (authResponse) {
        return jsonResponse(
          await authResponse.json(),
          authResponse.status,
        );
      }
      if (error instanceof InputValidationError) {
        return badRequest("Review the highlighted fields.", error.fieldErrors);
      }
      if (error instanceof ApplicationNotFoundError) {
        return jsonResponse({ error: "Application not found." }, 404);
      }
      if (error instanceof FundingRoundNotFoundError) {
        return badRequest("Select an available funding round.", {
          fundingRoundId: "This funding round is no longer available.",
        });
      }
      return jsonResponse(
        { error: "The application request could not be completed." },
        500,
      );
    }
  }

  return {
    list(request: Request): Promise<Response> {
      return handle(async (user) => {
        let query: ReturnType<typeof parseApplicationListQuery>;
        try {
          query = parseApplicationListQuery(
            new URL(request.url).searchParams,
          );
        } catch (error) {
          if (error instanceof InputValidationError) {
            return badRequest("Review the list filters.", error.fieldErrors);
          }
          throw error;
        }

        const result = await dependencies.service.listApplications(
          user.id,
          query,
        );
        return jsonResponse(result);
      });
    },

    create(request: Request): Promise<Response> {
      return handle(async (user) => {
        if (!isSameOriginRequest(request)) {
          return jsonResponse({ error: "Invalid request origin." }, 403);
        }
        const body = await readJsonBody(request);
        if (!body.ok) {
          return body.response;
        }
        try {
          const input = parseCreateApplicationInput(body.value);
          const application = await dependencies.service.createApplication(
            user.id,
            input,
          );
          return jsonResponse({ application }, 201);
        } catch (error) {
          if (error instanceof InputValidationError) {
            return badRequest("Review the highlighted fields.", error.fieldErrors);
          }
          throw error;
        }
      });
    },

    get(
      _request: Request,
      context: ApplicationRouteContext,
    ): Promise<Response> {
      return handle(async (user) => {
        const { applicationId } = await context.params;
        const id = parseId(applicationId);
        const application = await dependencies.service.getApplication(
          user.id,
          id,
        );
        if (!application) {
          return jsonResponse({ error: "Application not found." }, 404);
        }
        return jsonResponse({ application });
      });
    },

    update(
      request: Request,
      context: ApplicationRouteContext,
    ): Promise<Response> {
      return handle(async (user) => {
        if (!isSameOriginRequest(request)) {
          return jsonResponse({ error: "Invalid request origin." }, 403);
        }
        const { applicationId } = await context.params;
        const id = parseId(applicationId);
        const body = await readJsonBody(request);
        if (!body.ok) {
          return body.response;
        }
        try {
          const patch = parseApplicationPatch(body.value);
          const application = await dependencies.service.updateApplication(
            user.id,
            id,
            patch,
          );
          return jsonResponse({ application });
        } catch (error) {
          if (error instanceof InputValidationError) {
            return badRequest("Review the highlighted fields.", error.fieldErrors);
          }
          throw error;
        }
      });
    },

    archive(
      request: Request,
      context: ApplicationRouteContext,
    ): Promise<Response> {
      return transition(request, context, "archive");
    },

    restore(
      request: Request,
      context: ApplicationRouteContext,
    ): Promise<Response> {
      return transition(request, context, "restore");
    },
  };

  function transition(
    request: Request,
    context: ApplicationRouteContext,
    action: "archive" | "restore",
  ): Promise<Response> {
    return handle(async (user) => {
      if (!isSameOriginRequest(request)) {
        return jsonResponse({ error: "Invalid request origin." }, 403);
      }
      const body = await readJsonBody(request);
      if (!body.ok) {
        return body.response;
      }
      if (!isRecord(body.value) || Object.keys(body.value).length !== 0) {
        return badRequest("This action does not accept application fields.");
      }
      const { applicationId } = await context.params;
      const id = parseId(applicationId);
      const application =
        action === "archive"
          ? await dependencies.service.archiveApplication(user.id, id)
          : await dependencies.service.restoreApplication(user.id, id);
      return jsonResponse({ application });
    });
  }
}
