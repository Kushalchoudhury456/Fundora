import {
  ApplicationStatus,
  ReviewStatus,
  TimelineEventType,
} from "@/generated/prisma/enums";
import {
  assertNoConflictForAssignment,
  ConflictPreventsAssignmentError,
  lockApplicationAndReviewer,
  type ConflictDeclarationReader,
} from "./assignment-eligibility";
import {
  isReviewApplicationId,
  ReviewInputValidationError,
  type ReviewCompletionInput,
  type ReviewDraftInput,
  type ReviewerAssignmentListQuery,
} from "./validation";
import {
  formatApplicationReference,
  redactReviewerVisibleText,
} from "./identity-masking";

export type ReviewRecord = {
  id: string;
  applicationId: string;
  reviewerId: string;
  impactScore: number | null;
  feasibilityScore: number | null;
  budgetJustificationScore: number | null;
  comments: string | null;
  status: ReviewStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
};

export type ReviewApplication = {
  id: string;
  organizationName: string;
  contactEmail: string;
  amountRequested: string;
  submissionDate: string;
  status: ApplicationStatus;
  archivedAt: string | null;
  ownerId: string;
  fundingRound: {
    id: string;
    name: string;
    blindReviewEnabled: boolean;
  };
};

export type AssignmentRecord = {
  id: string;
  applicationId: string;
  reviewerId: string;
  dueDate: string;
  assignedAt: string;
  removedAt: string | null;
  completedAt: string | null;
  application: ReviewApplication;
};

export type ReviewerReview = Omit<ReviewRecord, "reviewerId">;

export type ReviewerApplicationView = Omit<
  ReviewApplication,
  "ownerId" | "organizationName" | "contactEmail" | "fundingRound"
> & {
  reference: string;
  fundingRound: { id: string; name: string };
  organizationName?: string;
  contactEmail?: string;
};

export type ReviewerAssignment = Omit<
  AssignmentRecord,
  "reviewerId" | "application"
> & {
  application: ReviewerApplicationView;
  review: ReviewerReview | null;
};

export type ReviewerAssignmentPage = {
  assignments: ReviewerAssignment[];
  total: number;
  fundingRounds: Array<{ id: string; name: string }>;
};

export type CompletedReviewForReviewer = ReviewerReview & {
  application: Pick<
    ReviewerApplicationView,
    | "id"
    | "reference"
    | "archivedAt"
    | "fundingRound"
    | "organizationName"
    | "contactEmail"
  >;
};

type ReviewApplicantIdentity = Pick<
  ReviewApplication,
  "organizationName" | "contactEmail"
> &
  Pick<ReviewApplication, "fundingRound">;

export function toReviewerApplicationView(
  application: ReviewApplication,
): ReviewerApplicationView {
  return {
    id: application.id,
    amountRequested: application.amountRequested,
    submissionDate: application.submissionDate,
    status: application.status,
    archivedAt: application.archivedAt,
    fundingRound: {
      id: application.fundingRound.id,
      name: application.fundingRound.name,
    },
    reference: formatApplicationReference(application.id),
    ...(!application.fundingRound.blindReviewEnabled
      ? {
          organizationName: application.organizationName,
          contactEmail: application.contactEmail,
        }
      : {}),
  };
}

export function toReviewerReview(
  review: ReviewRecord,
  application: ReviewApplicantIdentity,
  author?: { displayName?: string | null; email?: string | null },
): ReviewerReview {
  return {
    id: review.id,
    applicationId: review.applicationId,
    impactScore: review.impactScore,
    feasibilityScore: review.feasibilityScore,
    budgetJustificationScore: review.budgetJustificationScore,
    status: review.status,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
    completedAt: review.completedAt,
    comments:
      review.comments === null
        ? null
        : redactReviewerVisibleText(
            review.comments,
            {
              organizationName: application.organizationName,
              contactEmail: application.contactEmail,
            },
            author ?? {},
            application.fundingRound.blindReviewEnabled,
          ),
  };
}

export function toReviewerAssignment(
  assignment: AssignmentRecord,
  review: ReviewRecord | null,
): ReviewerAssignment {
  return {
    id: assignment.id,
    applicationId: assignment.applicationId,
    dueDate: assignment.dueDate,
    assignedAt: assignment.assignedAt,
    removedAt: assignment.removedAt,
    completedAt: assignment.completedAt,
    application: toReviewerApplicationView(assignment.application),
    review: review ? toReviewerReview(review, assignment.application) : null,
  };
}

export function toReviewerCompletedReview(
  review: ReviewRecord,
  application: ReviewApplicantIdentity &
    Pick<ReviewApplication, "id" | "archivedAt">,
): CompletedReviewForReviewer {
  return {
    ...toReviewerReview(review, application),
    application: {
      id: application.id,
      reference: formatApplicationReference(application.id),
      archivedAt: application.archivedAt,
      fundingRound: {
        id: application.fundingRound.id,
        name: application.fundingRound.name,
      },
      ...(!application.fundingRound.blindReviewEnabled
        ? {
            organizationName: application.organizationName,
            contactEmail: application.contactEmail,
          }
        : {}),
    },
  };
}

export type CompletedReviewForOwner = Omit<
  ReviewRecord,
  "applicationId" | "reviewerId" | "status" | "createdAt" | "updatedAt"
> & {
  reviewerName: string;
};

export const MAX_EXPORT_ROWS = 5000;

export type CompletedReviewExportRow = {
  applicationId: string;
  organizationName: string;
  fundingRoundName: string;
  reviewerName: string;
  impactScore: number | null;
  feasibilityScore: number | null;
  budgetJustificationScore: number | null;
  comments: string | null;
  completedAt: string | null;
};

export type ProgramOfficerNotification = {
  id: string;
  applicationId: string;
  message: string;
  createdAt: string;
  readAt: string | null;
  application: { organizationName: string };
};

export type TimelineEventInput = {
  applicationId: string;
  actorId: string;
  assignmentEpisodeId: string | null;
  eventType: TimelineEventType;
  payload: Record<string, string | boolean>;
};

export interface ReviewTransaction extends ConflictDeclarationReader {
  lockApplication(applicationId: string): Promise<void>;
  lockReviewer(reviewerId: string): Promise<void>;
  findActiveAssignment(
    applicationId: string,
    reviewerId: string,
  ): Promise<AssignmentRecord | null>;
  findCompletedAssignment(
    applicationId: string,
    reviewerId: string,
  ): Promise<AssignmentRecord | null>;
  findReview(
    applicationId: string,
    reviewerId: string,
  ): Promise<ReviewRecord | null>;
  createReview(
    applicationId: string,
    reviewerId: string,
    data: ReviewDraftInput,
    status?: ReviewStatus,
    completedAt?: string,
  ): Promise<ReviewRecord>;
  updateDraftReview(
    reviewId: string,
    data: ReviewDraftInput,
  ): Promise<ReviewRecord>;
  updateDraftAsCompleted(
    reviewId: string,
    data: ReviewCompletionInput,
    completedAt: string,
  ): Promise<ReviewRecord>;
  completeAssignment(
    assignmentEpisodeId: string,
    completedAt: string,
  ): Promise<boolean>;
  removeActiveAssignment(
    assignmentEpisodeId: string,
    removedAt: string,
  ): Promise<boolean>;
  createConflictDeclaration(data: {
    applicationId: string;
    reviewerId: string;
    reason: string;
  }): Promise<{ id: string; createdAt: string }>;
  createTimelineEvent(event: TimelineEventInput): Promise<void>;
  createNotification(data: {
    programOfficerId: string;
    applicationId: string;
    conflictDeclarationId: string;
    message: string;
  }): Promise<ProgramOfficerNotification>;
}

export interface ReviewRepository {
  listReviewerAssignments(
    reviewerId: string,
    query: ReviewerAssignmentListQuery,
  ): Promise<ReviewerAssignmentPage>;
  getReviewerAssignment(
    applicationId: string,
    reviewerId: string,
  ): Promise<ReviewerAssignment | null>;
  listReviewerCompletedReviews(
    reviewerId: string,
  ): Promise<CompletedReviewForReviewer[]>;
  listOwnedApplicationCompletedReviews(
    applicationId: string,
    programOfficerId: string,
  ): Promise<CompletedReviewForOwner[] | null>;
  isActiveProgramOfficer(programOfficerId: string): Promise<boolean>;
  listCompletedReviewsForExport(
    programOfficerId: string,
    options: { fundingRoundId?: string; limit: number },
  ): Promise<CompletedReviewExportRow[]>;
  listProgramOfficerNotifications(
    programOfficerId: string,
  ): Promise<ProgramOfficerNotification[]>;
  markProgramOfficerNotificationRead(
    notificationId: string,
    programOfficerId: string,
    readAt: string,
  ): Promise<ProgramOfficerNotification | null>;
  transaction<T>(
    work: (transaction: ReviewTransaction) => Promise<T>,
  ): Promise<T>;
}

export class ReviewAssignmentNotFoundError extends Error {
  constructor() {
    super("The assigned application is not available.");
    this.name = "ReviewAssignmentNotFoundError";
  }
}

export class ReviewConflictAccessError extends Error {
  constructor() {
    super("Access is blocked for this conflict declaration.");
    this.name = "ReviewConflictAccessError";
  }
}

export class ReviewAlreadyCompletedError extends Error {
  constructor() {
    super("Completed reviews cannot be changed.");
    this.name = "ReviewAlreadyCompletedError";
  }
}

export class DuplicateConflictDeclarationError extends Error {
  constructor() {
    super("A conflict has already been declared for this application.");
    this.name = "DuplicateConflictDeclarationError";
  }
}

export class ReviewCompletionValidationError extends Error {
  constructor() {
    super("All scores and nonblank comments are required to complete a review.");
    this.name = "ReviewCompletionValidationError";
  }
}

export class ReviewExportProgramOfficerRequiredError extends Error {
  constructor() {
    super("An active Program Officer account is required.");
    this.name = "ReviewExportProgramOfficerRequiredError";
  }
}

export class ReviewExportTooLargeError extends Error {
  constructor(readonly maxRows: number = MAX_EXPORT_ROWS) {
    super(`The export exceeds ${maxRows} rows.`);
    this.name = "ReviewExportTooLargeError";
  }
}

function isReviewableApplication(status: ApplicationStatus): boolean {
  return (
    status === ApplicationStatus.ASSIGNED ||
    status === ApplicationStatus.UNDER_REVIEW
  );
}

function assertCompletionInput(input: ReviewCompletionInput): void {
  const scores = [
    input.impactScore,
    input.feasibilityScore,
    input.budgetJustificationScore,
  ];
  if (
    scores.some(
      (score) =>
        !Number.isInteger(score) || score < 1 || score > 5,
    ) ||
    typeof input.comments !== "string" ||
    !input.comments.trim()
  ) {
    throw new ReviewCompletionValidationError();
  }
}

function asDraftInput(input: ReviewCompletionInput): ReviewDraftInput {
  return {
    impactScore: input.impactScore,
    feasibilityScore: input.feasibilityScore,
    budgetJustificationScore: input.budgetJustificationScore,
    comments: input.comments.trim(),
  };
}

export function createReviewService(repository: ReviewRepository) {
  return {
    listReviewerAssignments(
      reviewerId: string,
      query: ReviewerAssignmentListQuery,
    ) {
      return repository.listReviewerAssignments(reviewerId, query);
    },

    getReviewerAssignment(applicationId: string, reviewerId: string) {
      return repository.getReviewerAssignment(applicationId, reviewerId);
    },

    listReviewerCompletedReviews(reviewerId: string) {
      return repository.listReviewerCompletedReviews(reviewerId);
    },

    listOwnedApplicationCompletedReviews(
      applicationId: string,
      programOfficerId: string,
    ) {
      return repository.listOwnedApplicationCompletedReviews(
        applicationId,
        programOfficerId,
      );
    },

    async exportCompletedReviews(
      programOfficerId: string,
      fundingRoundId?: string,
    ): Promise<CompletedReviewExportRow[]> {
      if (!(await repository.isActiveProgramOfficer(programOfficerId))) {
        throw new ReviewExportProgramOfficerRequiredError();
      }
      if (fundingRoundId !== undefined && !isReviewApplicationId(fundingRoundId)) {
        throw new ReviewInputValidationError({
          fundingRoundId: "Choose a valid funding round.",
        });
      }
      // One extra row detects overflow so the export is never silently truncated.
      const rows = await repository.listCompletedReviewsForExport(
        programOfficerId,
        { fundingRoundId, limit: MAX_EXPORT_ROWS + 1 },
      );
      if (rows.length > MAX_EXPORT_ROWS) {
        throw new ReviewExportTooLargeError();
      }
      return rows;
    },

    listProgramOfficerNotifications(programOfficerId: string) {
      return repository.listProgramOfficerNotifications(programOfficerId);
    },

    markProgramOfficerNotificationRead(
      notificationId: string,
      programOfficerId: string,
    ) {
      return repository.markProgramOfficerNotificationRead(
        notificationId,
        programOfficerId,
        new Date().toISOString(),
      );
    },

    saveDraft(
      reviewerId: string,
      applicationId: string,
      input: ReviewDraftInput,
    ): Promise<ReviewerReview> {
      return repository.transaction(async (transaction) => {
        await lockApplicationAndReviewer(
          transaction,
          applicationId,
          reviewerId,
        );
        const assignment = await requireActiveAssignment(
          transaction,
          applicationId,
          reviewerId,
        );
        if (!isReviewableApplication(assignment.application.status)) {
          throw new ReviewAssignmentNotFoundError();
        }

        const current = await transaction.findReview(applicationId, reviewerId);
        if (current?.status === ReviewStatus.COMPLETED) {
          throw new ReviewAlreadyCompletedError();
        }
        const savedReview = await (current
          ? transaction.updateDraftReview(current.id, input)
          : transaction.createReview(
              applicationId,
              reviewerId,
              input,
              ReviewStatus.DRAFT,
            ));
        return toReviewerReview(savedReview, assignment.application);
      });
    },

    completeReview(
      reviewerId: string,
      applicationId: string,
      input: ReviewCompletionInput,
    ): Promise<ReviewerReview> {
      assertCompletionInput(input);
      return repository.transaction(async (transaction) => {
        await lockApplicationAndReviewer(
          transaction,
          applicationId,
          reviewerId,
        );
        const assignment = await requireActiveAssignment(
          transaction,
          applicationId,
          reviewerId,
        );
        if (!isReviewableApplication(assignment.application.status)) {
          throw new ReviewAssignmentNotFoundError();
        }

        const current = await transaction.findReview(applicationId, reviewerId);
        if (current?.status === ReviewStatus.COMPLETED) {
          throw new ReviewAlreadyCompletedError();
        }

        const completedAt = new Date().toISOString();
        const review = current
          ? await transaction.updateDraftAsCompleted(
              current.id,
              input,
              completedAt,
            )
          : await transaction.createReview(
              applicationId,
              reviewerId,
              asDraftInput(input),
              ReviewStatus.COMPLETED,
              completedAt,
            );
        const assignmentCompleted = await transaction.completeAssignment(
          assignment.id,
          completedAt,
        );
        if (!assignmentCompleted) {
          throw new ReviewAssignmentNotFoundError();
        }
        return toReviewerReview(review, assignment.application);
      });
    },

    declareConflict(
      reviewerId: string,
      applicationId: string,
      reason: string,
    ) {
      const normalizedReason = reason.trim();
      if (!normalizedReason || normalizedReason.length > 2_000) {
        throw new ReviewInputValidationError({
          reason: "Enter a valid reason for declaring the conflict.",
        });
      }

      return repository.transaction(async (transaction) => {
        await lockApplicationAndReviewer(
          transaction,
          applicationId,
          reviewerId,
        );
        if (
          await transaction.hasConflictDeclaration(applicationId, reviewerId)
        ) {
          throw new DuplicateConflictDeclarationError();
        }

        const activeAssignment = await transaction.findActiveAssignment(
          applicationId,
          reviewerId,
        );
        const completedAssignment = activeAssignment
          ? null
          : await transaction.findCompletedAssignment(
              applicationId,
              reviewerId,
            );
        const assignment = activeAssignment ?? completedAssignment;
        if (!assignment) {
          throw new ReviewAssignmentNotFoundError();
        }

        const review = await transaction.findReview(applicationId, reviewerId);
        if (
          !activeAssignment &&
          (completedAssignment?.completedAt === null ||
            review?.status !== ReviewStatus.COMPLETED)
        ) {
          throw new ReviewAssignmentNotFoundError();
        }

        const declaration = await transaction.createConflictDeclaration({
          applicationId,
          reviewerId,
          reason: normalizedReason,
        });
        await transaction.createTimelineEvent({
          applicationId,
          actorId: reviewerId,
          assignmentEpisodeId: assignment.id,
          eventType: TimelineEventType.CONFLICT_DECLARED,
          payload: { conflictDeclarationId: declaration.id },
        });

        if (
          activeAssignment &&
          review?.status !== ReviewStatus.COMPLETED
        ) {
          const removedAt = new Date().toISOString();
          const removed = await transaction.removeActiveAssignment(
            activeAssignment.id,
            removedAt,
          );
          if (!removed) {
            throw new ReviewAssignmentNotFoundError();
          }
          await transaction.createTimelineEvent({
            applicationId,
            actorId: reviewerId,
            assignmentEpisodeId: activeAssignment.id,
            eventType: TimelineEventType.REVIEWER_REMOVED,
            payload: { reason: "conflict_of_interest" },
          });
        }

        await transaction.createNotification({
          programOfficerId: assignment.application.ownerId,
          applicationId,
          conflictDeclarationId: declaration.id,
          message:
            "A reviewer declared a conflict of interest for this application.",
        });

        return {
          conflictDeclarationId: declaration.id,
          assignmentRemoved:
            activeAssignment !== null &&
            review?.status !== ReviewStatus.COMPLETED,
        };
      });
    },
  };
}

async function requireActiveAssignment(
  transaction: ReviewTransaction,
  applicationId: string,
  reviewerId: string,
): Promise<AssignmentRecord> {
  try {
    await assertNoConflictForAssignment(
      transaction,
      applicationId,
      reviewerId,
    );
  } catch (error) {
    if (error instanceof ConflictPreventsAssignmentError) {
      throw new ReviewConflictAccessError();
    }
    throw error;
  }

  const assignment = await transaction.findActiveAssignment(
    applicationId,
    reviewerId,
  );
  if (!assignment) {
    throw new ReviewAssignmentNotFoundError();
  }
  return assignment;
}
