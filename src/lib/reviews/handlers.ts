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
  DuplicateConflictDeclarationError,
  ReviewAlreadyCompletedError,
  ReviewAssignmentNotFoundError,
  ReviewCompletionValidationError,
  ReviewConflictAccessError,
  ReviewExportProgramOfficerRequiredError,
  ReviewExportTooLargeError,
} from "./service";
import { serializeCsv } from "./csv";
import {
  isNotificationId,
  isReviewApplicationId,
  parseConflictDeclarationInput,
  parseReviewCompletionInput,
  parseReviewDraftInput,
  parseReviewerAssignmentListQuery,
  ReviewInputValidationError,
} from "./validation";
import type { ReviewerAssignmentListQuery } from "./validation";
import type {
  CompletedReviewExportRow,
  CompletedReviewForOwner,
  CompletedReviewForReviewer,
  ProgramOfficerNotification,
  ReviewerReview,
  ReviewerAssignment,
  ReviewerAssignmentPage,
} from "./service";

const REVIEW_BODY_MAX_BYTES = 24 * 1024;
const COI_BODY_MAX_BYTES = 8 * 1024;
const SMALL_BODY_MAX_BYTES = 1024;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" };

export type ReviewHandlerService = {
  listReviewerAssignments: (
    reviewerId: string,
    query: ReviewerAssignmentListQuery,
  ) => Promise<ReviewerAssignmentPage>;
  getReviewerAssignment: (
    applicationId: string,
    reviewerId: string,
  ) => Promise<ReviewerAssignment | null>;
  listReviewerCompletedReviews: (
    reviewerId: string,
  ) => Promise<CompletedReviewForReviewer[]>;
  saveDraft: (
    reviewerId: string,
    applicationId: string,
    input: ReturnType<typeof parseReviewDraftInput>,
  ) => Promise<ReviewerReview>;
  completeReview: (
    reviewerId: string,
    applicationId: string,
    input: ReturnType<typeof parseReviewCompletionInput>,
  ) => Promise<ReviewerReview>;
  declareConflict: (
    reviewerId: string,
    applicationId: string,
    reason: string,
  ) => Promise<{ conflictDeclarationId: string; assignmentRemoved: boolean }>;
  listOwnedApplicationCompletedReviews: (
    applicationId: string,
    programOfficerId: string,
  ) => Promise<CompletedReviewForOwner[] | null>;
  listProgramOfficerNotifications: (
    programOfficerId: string,
  ) => Promise<ProgramOfficerNotification[]>;
  markProgramOfficerNotificationRead: (
    notificationId: string,
    programOfficerId: string,
  ) => Promise<ProgramOfficerNotification | null>;
  exportCompletedReviews: (
    programOfficerId: string,
    fundingRoundId?: string,
  ) => Promise<CompletedReviewExportRow[]>;
};

export type ReviewHandlerDependencies = {
  requireReviewer: () => Promise<AuthenticatedUser>;
  requireProgramOfficer: () => Promise<AuthenticatedUser>;
  service: ReviewHandlerService;
  now?: () => Date;
};

const EXPORT_HEADERS = [
  "Funding Round",
  "Application ID",
  "Organization",
  "Reviewer",
  "Impact Score",
  "Feasibility Score",
  "Budget Justification Score",
  "Comments",
  "Completed At",
];

function formatCompletedAt(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

type ApplicationRouteContext = {
  params: Promise<{ applicationId: string }>;
};
type NotificationRouteContext = {
  params: Promise<{ notificationId: string }>;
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
  const authentication = authErrorResponse(error);
  if (authentication) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Authentication required." },
      authentication.status,
    );
  }
  if (error instanceof ReviewExportProgramOfficerRequiredError) {
    return jsonResponse({ error: "Program Officer access is required." }, 403);
  }
  if (error instanceof ReviewExportTooLargeError) {
    return jsonResponse(
      {
        error: `This export has more than ${error.maxRows} completed reviews. Filter by funding round and try again.`,
      },
      422,
    );
  }
  if (error instanceof ReviewInputValidationError) {
    return badRequest("Review the highlighted fields.", error.fieldErrors);
  }
  if (error instanceof ReviewAssignmentNotFoundError) {
    return jsonResponse({ error: "Assigned application not found." }, 404);
  }
  if (error instanceof ReviewConflictAccessError) {
    return jsonResponse({ error: "Access to this application is blocked." }, 403);
  }
  if (error instanceof ReviewAlreadyCompletedError) {
    return jsonResponse({ error: "Completed reviews cannot be changed." }, 409);
  }
  if (error instanceof DuplicateConflictDeclarationError) {
    return jsonResponse(
      { error: "A conflict has already been declared for this application." },
      409,
    );
  }
  if (error instanceof ReviewCompletionValidationError) {
    return badRequest("Complete all scores and comments before submitting.", {
      form: "All scores and nonblank comments are required.",
    });
  }
  return null;
}

function parseApplicationId(value: string): string {
  if (!isReviewApplicationId(value)) {
    throw new ReviewInputValidationError({
      applicationId: "Enter a valid application ID.",
    });
  }
  return value;
}

async function readJson(
  request: Request,
  maxBytes: number,
  contentTypeMessage: string,
): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  const result = await readBoundedJsonBody(
    request,
    maxBytes,
    contentTypeMessage,
  );
  return result.ok
    ? result
    : {
        ok: false,
        response: jsonResponse({ error: result.message }, result.status),
      };
}

export function createReviewHandlers(
  dependencies: ReviewHandlerDependencies,
) {
  async function handle(
    role: "reviewer" | "programOfficer",
    action: (user: AuthenticatedUser) => Promise<Response>,
  ): Promise<Response> {
    try {
      const user =
        role === "reviewer"
          ? await dependencies.requireReviewer()
          : await dependencies.requireProgramOfficer();
      return await action(user);
    } catch (error) {
      return (
        getErrorResponse(error) ??
        jsonResponse({ error: "The review request could not be completed." }, 500)
      );
    }
  }

  function requireSameOrigin(request: Request): Response | null {
    return isSameOriginRequest(request)
      ? null
      : jsonResponse({ error: "Invalid request origin." }, 403);
  }

  return {
    listAssignments(request: Request): Promise<Response> {
      return handle("reviewer", async (user) => {
        const query = parseReviewerAssignmentListQuery(
          new URL(request.url).searchParams,
        );
        const { assignments, total } =
          await dependencies.service.listReviewerAssignments(user.id, query);
        return jsonResponse({
          assignments,
          pagination: {
            page: query.page,
            pageSize: query.pageSize,
            total,
            totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
          },
        });
      });
    },

    getAssignment(
      _request: Request,
      context: ApplicationRouteContext,
    ): Promise<Response> {
      return handle("reviewer", async (user) => {
        const { applicationId: rawId } = await context.params;
        const applicationId = parseApplicationId(rawId);
        const assignment = await dependencies.service.getReviewerAssignment(
          applicationId,
          user.id,
        );
        return assignment
          ? jsonResponse({ assignment })
          : jsonResponse({ error: "Assigned application not found." }, 404);
      });
    },

    listCompletedReviews(): Promise<Response> {
      return handle("reviewer", async (user) =>
        jsonResponse({
          reviews: await dependencies.service.listReviewerCompletedReviews(
            user.id,
          ),
        }),
      );
    },

    saveDraft(
      request: Request,
      context: ApplicationRouteContext,
    ): Promise<Response> {
      return handle("reviewer", async (user) => {
        const originError = requireSameOrigin(request);
        if (originError) {
          return originError;
        }
        const { applicationId: rawId } = await context.params;
        const applicationId = parseApplicationId(rawId);
        const body = await readJson(
          request,
          REVIEW_BODY_MAX_BYTES,
          "Send review details as JSON.",
        );
        if (!body.ok) {
          return body.response;
        }
        const input = parseReviewDraftInput(body.value);
        const review = await dependencies.service.saveDraft(
          user.id,
          applicationId,
          input,
        );
        return jsonResponse({ review });
      });
    },

    completeReview(
      request: Request,
      context: ApplicationRouteContext,
    ): Promise<Response> {
      return handle("reviewer", async (user) => {
        const originError = requireSameOrigin(request);
        if (originError) {
          return originError;
        }
        const { applicationId: rawId } = await context.params;
        const applicationId = parseApplicationId(rawId);
        const body = await readJson(
          request,
          REVIEW_BODY_MAX_BYTES,
          "Send review details as JSON.",
        );
        if (!body.ok) {
          return body.response;
        }
        const input = parseReviewCompletionInput(body.value);
        const review = await dependencies.service.completeReview(
          user.id,
          applicationId,
          input,
        );
        return jsonResponse({ review });
      });
    },

    declareConflict(
      request: Request,
      context: ApplicationRouteContext,
    ): Promise<Response> {
      return handle("reviewer", async (user) => {
        const originError = requireSameOrigin(request);
        if (originError) {
          return originError;
        }
        const { applicationId: rawId } = await context.params;
        const applicationId = parseApplicationId(rawId);
        const body = await readJson(
          request,
          COI_BODY_MAX_BYTES,
          "Send conflict details as JSON.",
        );
        if (!body.ok) {
          return body.response;
        }
        const input = parseConflictDeclarationInput(body.value);
        const result = await dependencies.service.declareConflict(
          user.id,
          applicationId,
          input.reason,
        );
        return jsonResponse(result, 201);
      });
    },

    listNotifications(): Promise<Response> {
      return handle("programOfficer", async (user) =>
        jsonResponse({
          notifications:
            await dependencies.service.listProgramOfficerNotifications(user.id),
        }),
      );
    },

    exportCompletedReviews(request: Request): Promise<Response> {
      return handle("programOfficer", async (user) => {
        const values = new URL(request.url).searchParams.getAll("fundingRoundId");
        if (values.length > 1 || (values.length === 1 && !isReviewApplicationId(values[0]))) {
          throw new ReviewInputValidationError({
            fundingRoundId: "Choose a valid funding round.",
          });
        }
        const rows = await dependencies.service.exportCompletedReviews(
          user.id,
          values[0],
        );
        const csv = serializeCsv(
          EXPORT_HEADERS,
          rows.map((row) => [
            row.fundingRoundName,
            row.applicationId,
            row.organizationName,
            row.reviewerName,
            row.impactScore,
            row.feasibilityScore,
            row.budgetJustificationScore,
            row.comments,
            formatCompletedAt(row.completedAt),
          ]),
        );
        const date = (dependencies.now?.() ?? new Date())
          .toISOString()
          .slice(0, 10);
        return new Response(csv, {
          status: 200,
          headers: {
            ...PRIVATE_HEADERS,
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="completed-reviews-${date}.csv"`,
            "X-Content-Type-Options": "nosniff",
          },
        });
      });
    },

    markNotificationRead(
      request: Request,
      context: NotificationRouteContext,
    ): Promise<Response> {
      return handle("programOfficer", async (user) => {
        const originError = requireSameOrigin(request);
        if (originError) {
          return originError;
        }
        const { notificationId } = await context.params;
        if (!isNotificationId(notificationId)) {
          return badRequest("Enter a valid notification ID.", {
            notificationId: "Enter a valid notification ID.",
          });
        }
        const body = await readJson(
          request,
          SMALL_BODY_MAX_BYTES,
          "Send notification state as JSON.",
        );
        if (!body.ok) {
          return body.response;
        }
        if (
          !isRecord(body.value) ||
          Object.keys(body.value).length !== 1 ||
          body.value.read !== true
        ) {
          return badRequest("Mark the notification as read.");
        }
        const notification =
          await dependencies.service.markProgramOfficerNotificationRead(
            notificationId,
            user.id,
          );
        return notification
          ? jsonResponse({ notification })
          : jsonResponse({ error: "Notification not found." }, 404);
      });
    },
  };
}
