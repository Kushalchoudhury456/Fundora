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
  createFundingRoundService,
  DuplicateFundingRoundNameError,
} from "./service";
import {
  isFundingRoundId,
  parseFundingRoundInput,
  FundingRoundValidationError,
} from "./validation";

const MAX_BODY_BYTES = 8 * 1024;
const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

export type FundingRoundHandlerService = ReturnType<
  typeof createFundingRoundService
>;

type FundingRoundHandlerDependencies = {
  requireProgramOfficer: () => Promise<AuthenticatedUser>;
  service: FundingRoundHandlerService;
};

type RouteContext = {
  params: Promise<{ fundingRoundId: string }>;
};

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: NO_STORE_HEADERS,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createFundingRoundHandlers(
  dependencies: FundingRoundHandlerDependencies,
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
        return jsonResponse(await authResponse.json(), authResponse.status);
      }
      if (error instanceof FundingRoundValidationError) {
        return jsonResponse(
          { error: "Review the highlighted fields.", fields: error.fieldErrors },
          400,
        );
      }
      if (error instanceof DuplicateFundingRoundNameError) {
        return jsonResponse({ error: error.message }, 409);
      }
      return jsonResponse(
        { error: "The funding round request could not be completed." },
        500,
      );
    }
  }

  async function readInput(request: Request): Promise<unknown | Response> {
    const result = await readBoundedJsonBody(
      request,
      MAX_BODY_BYTES,
      "Send funding round details as JSON.",
    );
    return result.ok
      ? result.value
      : jsonResponse({ error: result.message }, result.status);
  }

  return {
    list(): Promise<Response> {
      return handle(async () =>
        jsonResponse({ fundingRounds: await dependencies.service.list() }),
      );
    },

    create(request: Request): Promise<Response> {
      return handle(async () => {
        if (!isSameOriginRequest(request)) {
          return jsonResponse({ error: "This request could not be verified." }, 403);
        }
        const body = await readInput(request);
        if (body instanceof Response) return body;
        const fundingRound = await dependencies.service.create(
          parseFundingRoundInput(body),
        );
        return jsonResponse({ fundingRound }, 201);
      });
    },

    update(request: Request, context: RouteContext): Promise<Response> {
      return handle(async () => {
        if (!isSameOriginRequest(request)) {
          return jsonResponse({ error: "This request could not be verified." }, 403);
        }
        const { fundingRoundId } = await context.params;
        if (!isFundingRoundId(fundingRoundId)) {
          throw new FundingRoundValidationError({
            fundingRoundId: "Enter a valid funding round ID.",
          });
        }
        const body = await readInput(request);
        if (body instanceof Response) return body;
        if (!isRecord(body)) {
          throw new FundingRoundValidationError({
            form: "Enter funding round details.",
          });
        }
        const fundingRound = await dependencies.service.update(
          fundingRoundId,
          parseFundingRoundInput(body),
        );
        return fundingRound
          ? jsonResponse({ fundingRound })
          : jsonResponse({ error: "Funding round not found." }, 404);
      });
    },
  };
}
