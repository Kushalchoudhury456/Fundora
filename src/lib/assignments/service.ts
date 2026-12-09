import {
  ApplicationStatus,
  TimelineEventType,
  UserRole,
} from "@/generated/prisma/enums";
import {
  ApplicationNotFoundError,
  type ApplicationLifecycleTransaction,
  transitionApplicationStatusInTransaction,
} from "@/lib/grant-applications/service";
import {
  assertNoConflictForAssignment,
  type ReviewerConflictTransaction,
} from "@/lib/reviews/assignment-eligibility";
import {
  assertAssignmentIdentifier,
  parseCreateAssignmentInput,
  type CreateAssignmentInput,
  parseUpdateAssignmentDueDateInput,
} from "./validation";

export const MAX_ACTIVE_REVIEWER_ASSIGNMENTS = 5;

export type AssignmentUser = {
  id: string;
  displayName: string;
  role: UserRole;
  disabledAt: string | null;
};

export type AssignmentRecord = {
  id: string;
  applicationId: string;
  reviewerId: string;
  reviewerName: string;
  assignedById: string;
  dueDate: string;
  dueDateRevision: number;
  assignedAt: string;
  removedAt: string | null;
  completedAt: string | null;
};

export type OwnedAssignmentDueDateRecord = AssignmentRecord & {
  applicationArchivedAt: string | null;
};

export type AssignmentTimelineEvent = {
  applicationId: string;
  actorId: string;
  assignmentEpisodeId: string;
  eventType: typeof TimelineEventType.REVIEWER_ASSIGNED;
  payload: { reviewerId: string; dueDate: string };
};

export type AssignmentDueDateTimelineEvent = {
  applicationId: string;
  actorId: string;
  assignmentEpisodeId: string;
  eventType: typeof TimelineEventType.DUE_DATE_CHANGED;
  payload: {
    previousDueDate: string;
    newDueDate: string;
    dueDateRevision: number;
  };
};

export type AssignmentRemovalTimelineEvent = {
  applicationId: string;
  actorId: string;
  assignmentEpisodeId: string;
  eventType: typeof TimelineEventType.REVIEWER_REMOVED;
  payload: { reason: "program_officer" };
};

export type AssignmentCreateData = {
  applicationId: string;
  reviewerId: string;
  assignedById: string;
  dueDate: string;
};

export type AssignmentDueDateUpdateData = {
  applicationId: string;
  assignmentEpisodeId: string;
  expectedRevision: number;
  dueDate: string;
};

export type AssignmentRemovalData = {
  applicationId: string;
  assignmentEpisodeId: string;
  removedAt: string;
};

export type AssignmentAlertDismissalData = {
  assignmentEpisodeId: string;
  programOfficerId: string;
  dismissedRevision: number;
};

export interface AssignmentTransaction
  extends ApplicationLifecycleTransaction,
    ReviewerConflictTransaction {
  findUser(id: string): Promise<AssignmentUser | null>;
  findOwnedAssignmentForDismissal(
    assignmentEpisodeId: string,
    programOfficerId: string,
  ): Promise<OwnedAssignmentDueDateRecord | null>;
  findOwnedAssignment(
    applicationId: string,
    assignmentEpisodeId: string,
    programOfficerId: string,
  ): Promise<OwnedAssignmentDueDateRecord | null>;
  hasActiveAssignment(applicationId: string, reviewerId: string): Promise<boolean>;
  hasCompletedReview(applicationId: string, reviewerId: string): Promise<boolean>;
  countActiveAssignments(reviewerId: string): Promise<number>;
  createAssignment(data: AssignmentCreateData): Promise<AssignmentRecord>;
  updateAssignmentDueDate(
    data: AssignmentDueDateUpdateData,
  ): Promise<AssignmentRecord | null>;
  removeActiveAssignment(
    data: AssignmentRemovalData,
  ): Promise<AssignmentRecord | null>;
  createAssignmentTimelineEvent(event: AssignmentTimelineEvent): Promise<void>;
  createAssignmentDueDateTimelineEvent(
    event: AssignmentDueDateTimelineEvent,
  ): Promise<void>;
  createAssignmentRemovalTimelineEvent(
    event: AssignmentRemovalTimelineEvent,
  ): Promise<void>;
  createAlertDismissal(data: AssignmentAlertDismissalData): Promise<void>;
}

export type ReviewerOption = {
  id: string;
  displayName: string;
  activeAssignmentCount: number;
};

export type OverdueAssignmentAlert = {
  assignmentEpisodeId: string;
  applicationId: string;
  organizationName: string;
  reviewerName: string;
  dueDate: string;
  dueDateRevision: number;
};

export interface AssignmentRepository {
  findUser(id: string): Promise<AssignmentUser | null>;
  /** Active reviewers only, ordered by displayName then id. */
  listActiveReviewerOptions(): Promise<ReviewerOption[]>;
  listOwnedApplicationAssignments(
    applicationId: string,
    programOfficerId: string,
  ): Promise<AssignmentRecord[] | null>;
  listOverdueAssignmentAlerts(
    programOfficerId: string,
    currentUtcDate: string,
  ): Promise<OverdueAssignmentAlert[]>;
  transaction<T>(
    work: (transaction: AssignmentTransaction) => Promise<T>,
  ): Promise<T>;
}

export class ProgramOfficerRequiredError extends Error {
  constructor() {
    super("An active Program Officer account is required.");
    this.name = "ProgramOfficerRequiredError";
  }
}

export class ArchivedApplicationAssignmentError extends Error {
  constructor() {
    super("Archived applications cannot receive or modify reviewer assignments.");
    this.name = "ArchivedApplicationAssignmentError";
  }
}

export class ApplicationNotAssignableError extends Error {
  constructor() {
    super("The application is not in a state that accepts reviewer assignments.");
    this.name = "ApplicationNotAssignableError";
  }
}

export class ReviewerNotEligibleError extends Error {
  constructor() {
    super("The selected user is not an active reviewer.");
    this.name = "ReviewerNotEligibleError";
  }
}

export class DuplicateActiveAssignmentError extends Error {
  constructor() {
    super("This reviewer already has an active assignment for the application.");
    this.name = "DuplicateActiveAssignmentError";
  }
}

export class ReviewerAssignmentCapacityError extends Error {
  constructor() {
    super(
      `A reviewer cannot have more than ${MAX_ACTIVE_REVIEWER_ASSIGNMENTS} active assignments.`,
    );
    this.name = "ReviewerAssignmentCapacityError";
  }
}

export class ReviewerAlreadyReviewedError extends Error {
  constructor() {
    super("This reviewer has already completed a review for the application.");
    this.name = "ReviewerAlreadyReviewedError";
  }
}

export class AssignmentNotFoundError extends Error {
  constructor() {
    super("The assignment is not available.");
    this.name = "AssignmentNotFoundError";
  }
}

export class AssignmentNotActiveError extends Error {
  constructor() {
    super("Only active assignments can have their due date changed.");
    this.name = "AssignmentNotActiveError";
  }
}

export class AssignmentNotOverdueError extends Error {
  constructor() {
    super("Only overdue assignments can have alerts dismissed.");
    this.name = "AssignmentNotOverdueError";
  }
}

export class AssignmentNotDismissibleError extends Error {
  constructor() {
    super(
      "Only active assignments on non-archived applications can have overdue alerts dismissed.",
    );
    this.name = "AssignmentNotDismissibleError";
  }
}

export class AssignmentNotRemovableError extends Error {
  constructor() {
    super("Only active, incomplete assignments can be removed.");
    this.name = "AssignmentNotRemovableError";
  }
}

export class AssignmentDueDateUpdateConflictError extends Error {
  constructor() {
    super("The assignment changed before its due date could be updated.");
    this.name = "AssignmentDueDateUpdateConflictError";
  }
}

export class AssignmentRemovalConflictError extends Error {
  constructor() {
    super("The assignment changed before it could be removed.");
    this.name = "AssignmentRemovalConflictError";
  }
}

function isActiveProgramOfficer(user: AssignmentUser | null): boolean {
  return (
    user?.role === UserRole.PROGRAM_OFFICER && user.disabledAt === null
  );
}

function isActiveReviewer(user: AssignmentUser | null): boolean {
  return user?.role === UserRole.REVIEWER && user.disabledAt === null;
}

function toAssignmentRecord(
  assignment: OwnedAssignmentDueDateRecord,
): AssignmentRecord {
  return {
    id: assignment.id,
    applicationId: assignment.applicationId,
    reviewerId: assignment.reviewerId,
    reviewerName: assignment.reviewerName,
    assignedById: assignment.assignedById,
    dueDate: assignment.dueDate,
    dueDateRevision: assignment.dueDateRevision,
    assignedAt: assignment.assignedAt,
    removedAt: assignment.removedAt,
    completedAt: assignment.completedAt,
  };
}

export const ASSIGNABLE_APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  ApplicationStatus.SUBMITTED,
  ApplicationStatus.ASSIGNED,
  ApplicationStatus.UNDER_REVIEW,
];

function isAssignableStatus(status: ApplicationStatus): boolean {
  return ASSIGNABLE_APPLICATION_STATUSES.includes(status);
}

/**
 * Shared per-application/reviewer assignment logic. Must run inside a single
 * repository transaction. Lock order: application first, reviewer second.
 */
export async function assignReviewerInTransaction(
  transaction: AssignmentTransaction,
  programOfficerId: string,
  applicationId: string,
  parsedInput: CreateAssignmentInput,
  now: () => Date,
): Promise<AssignmentRecord> {
  await transaction.lockApplication(applicationId);
  const application = await transaction.findOwnedApplication(
    applicationId,
    programOfficerId,
  );
  if (!application) {
    throw new ApplicationNotFoundError();
  }

  const programOfficer = await transaction.findUser(programOfficerId);
  if (!isActiveProgramOfficer(programOfficer)) {
    throw new ProgramOfficerRequiredError();
  }
  if (application.archivedAt) {
    throw new ArchivedApplicationAssignmentError();
  }
  if (!isAssignableStatus(application.status)) {
    throw new ApplicationNotAssignableError();
  }

  if (application.status === ApplicationStatus.SUBMITTED) {
    await transitionApplicationStatusInTransaction(
      transaction,
      programOfficerId,
      applicationId,
      { status: ApplicationStatus.ASSIGNED },
    );
  }

  await transaction.lockReviewer(parsedInput.reviewerId);
  const reviewer = await transaction.findUser(parsedInput.reviewerId);
  if (!isActiveReviewer(reviewer)) {
    throw new ReviewerNotEligibleError();
  }

  await assertNoConflictForAssignment(
    transaction,
    applicationId,
    parsedInput.reviewerId,
  );
  if (
    await transaction.hasActiveAssignment(applicationId, parsedInput.reviewerId)
  ) {
    throw new DuplicateActiveAssignmentError();
  }
  // Completed reviews are immutable and reviews are unique per (application,
  // reviewer), so a new episode could never be used. Drafts stay resumable.
  if (
    await transaction.hasCompletedReview(applicationId, parsedInput.reviewerId)
  ) {
    throw new ReviewerAlreadyReviewedError();
  }
  if (
    (await transaction.countActiveAssignments(parsedInput.reviewerId)) >=
    MAX_ACTIVE_REVIEWER_ASSIGNMENTS
  ) {
    throw new ReviewerAssignmentCapacityError();
  }

  const validatedInput = parseCreateAssignmentInput(parsedInput, now());
  const assignment = await transaction.createAssignment({
    applicationId,
    reviewerId: validatedInput.reviewerId,
    assignedById: programOfficerId,
    dueDate: validatedInput.dueDate,
  });
  await transaction.createAssignmentTimelineEvent({
    applicationId,
    actorId: programOfficerId,
    assignmentEpisodeId: assignment.id,
    eventType: TimelineEventType.REVIEWER_ASSIGNED,
    payload: {
      reviewerId: validatedInput.reviewerId,
      dueDate: validatedInput.dueDate,
    },
  });
  return assignment;
}

export function createAssignmentService(
  repository: AssignmentRepository,
  now: () => Date = () => new Date(),
) {
  return {
    createAssignment(
      programOfficerId: string,
      applicationId: string,
      input: unknown,
    ): Promise<AssignmentRecord> {
      assertAssignmentIdentifier(programOfficerId, "programOfficerId");
      assertAssignmentIdentifier(applicationId, "applicationId");
      const parsedInput = parseCreateAssignmentInput(input, now());

      return repository.transaction((transaction) =>
        assignReviewerInTransaction(
          transaction,
          programOfficerId,
          applicationId,
          parsedInput,
          now,
        ),
      );
    },

    updateAssignmentDueDate(
      programOfficerId: string,
      applicationId: string,
      assignmentEpisodeId: string,
      input: unknown,
    ): Promise<AssignmentRecord> {
      assertAssignmentIdentifier(programOfficerId, "programOfficerId");
      assertAssignmentIdentifier(applicationId, "applicationId");
      assertAssignmentIdentifier(assignmentEpisodeId, "assignmentEpisodeId");
      const parsedInput = parseUpdateAssignmentDueDateInput(input);

      return repository.transaction(async (transaction) => {
        await transaction.lockApplication(applicationId);
        const programOfficer = await transaction.findUser(programOfficerId);
        if (!isActiveProgramOfficer(programOfficer)) {
          throw new ProgramOfficerRequiredError();
        }

        const assignment = await transaction.findOwnedAssignment(
          applicationId,
          assignmentEpisodeId,
          programOfficerId,
        );
        if (!assignment) {
          throw new AssignmentNotFoundError();
        }

        await transaction.lockReviewer(assignment.reviewerId);
        if (assignment.applicationArchivedAt !== null) {
          throw new ArchivedApplicationAssignmentError();
        }
        if (assignment.removedAt !== null || assignment.completedAt !== null) {
          throw new AssignmentNotActiveError();
        }

        const validatedInput = parseUpdateAssignmentDueDateInput(parsedInput);
        if (validatedInput.dueDate === assignment.dueDate) {
          return toAssignmentRecord(assignment);
        }

        const updatedAssignment = await transaction.updateAssignmentDueDate({
          applicationId,
          assignmentEpisodeId,
          expectedRevision: assignment.dueDateRevision,
          dueDate: validatedInput.dueDate,
        });
        if (!updatedAssignment) {
          throw new AssignmentDueDateUpdateConflictError();
        }

        await transaction.createAssignmentDueDateTimelineEvent({
          applicationId,
          actorId: programOfficerId,
          assignmentEpisodeId,
          eventType: TimelineEventType.DUE_DATE_CHANGED,
          payload: {
            previousDueDate: assignment.dueDate,
            newDueDate: updatedAssignment.dueDate,
            dueDateRevision: updatedAssignment.dueDateRevision,
          },
        });
        return updatedAssignment;
      });
    },

    removeAssignment(
      programOfficerId: string,
      applicationId: string,
      assignmentEpisodeId: string,
    ): Promise<AssignmentRecord> {
      assertAssignmentIdentifier(programOfficerId, "programOfficerId");
      assertAssignmentIdentifier(applicationId, "applicationId");
      assertAssignmentIdentifier(assignmentEpisodeId, "assignmentEpisodeId");

      return repository.transaction(async (transaction) => {
        await transaction.lockApplication(applicationId);
        const programOfficer = await transaction.findUser(programOfficerId);
        if (!isActiveProgramOfficer(programOfficer)) {
          throw new ProgramOfficerRequiredError();
        }

        const assignment = await transaction.findOwnedAssignment(
          applicationId,
          assignmentEpisodeId,
          programOfficerId,
        );
        if (!assignment) {
          throw new AssignmentNotFoundError();
        }

        await transaction.lockReviewer(assignment.reviewerId);
        if (assignment.applicationArchivedAt !== null) {
          throw new ArchivedApplicationAssignmentError();
        }
        if (assignment.removedAt !== null || assignment.completedAt !== null) {
          throw new AssignmentNotRemovableError();
        }

        const removedAssignment = await transaction.removeActiveAssignment({
          applicationId,
          assignmentEpisodeId,
          removedAt: now().toISOString(),
        });
        if (!removedAssignment) {
          throw new AssignmentRemovalConflictError();
        }

        await transaction.createAssignmentRemovalTimelineEvent({
          applicationId,
          actorId: programOfficerId,
          assignmentEpisodeId,
          eventType: TimelineEventType.REVIEWER_REMOVED,
          payload: { reason: "program_officer" },
        });
        return removedAssignment;
      });
    },

    async listReviewerOptions(
      programOfficerId: string,
    ): Promise<ReviewerOption[]> {
      assertAssignmentIdentifier(programOfficerId, "programOfficerId");
      if (!isActiveProgramOfficer(await repository.findUser(programOfficerId))) {
        throw new ProgramOfficerRequiredError();
      }
      return repository.listActiveReviewerOptions();
    },

    async listApplicationAssignments(
      programOfficerId: string,
      applicationId: string,
    ): Promise<AssignmentRecord[] | null> {
      assertAssignmentIdentifier(programOfficerId, "programOfficerId");
      assertAssignmentIdentifier(applicationId, "applicationId");
      if (!isActiveProgramOfficer(await repository.findUser(programOfficerId))) {
        throw new ProgramOfficerRequiredError();
      }
      return repository.listOwnedApplicationAssignments(
        applicationId,
        programOfficerId,
      );
    },

    async listOverdueAssignmentAlerts(
      programOfficerId: string,
    ): Promise<OverdueAssignmentAlert[]> {
      assertAssignmentIdentifier(programOfficerId, "programOfficerId");
      if (!isActiveProgramOfficer(await repository.findUser(programOfficerId))) {
        throw new ProgramOfficerRequiredError();
      }

      const currentUtcDate = now().toISOString().slice(0, 10);
      return repository.listOverdueAssignmentAlerts(
        programOfficerId,
        currentUtcDate,
      );
    },

    dismissOverdueAssignmentAlert(
      programOfficerId: string,
      assignmentEpisodeId: string,
    ): Promise<void> {
      assertAssignmentIdentifier(programOfficerId, "programOfficerId");
      assertAssignmentIdentifier(assignmentEpisodeId, "assignmentEpisodeId");

      return repository.transaction(async (transaction) => {
        if (!isActiveProgramOfficer(await transaction.findUser(programOfficerId))) {
          throw new ProgramOfficerRequiredError();
        }

        const initialAssignment =
          await transaction.findOwnedAssignmentForDismissal(
            assignmentEpisodeId,
            programOfficerId,
          );
        if (!initialAssignment) {
          throw new AssignmentNotFoundError();
        }

        await transaction.lockApplication(initialAssignment.applicationId);

        if (!isActiveProgramOfficer(await transaction.findUser(programOfficerId))) {
          throw new ProgramOfficerRequiredError();
        }

        const assignment = await transaction.findOwnedAssignmentForDismissal(
          assignmentEpisodeId,
          programOfficerId,
        );
        if (!assignment) {
          throw new AssignmentNotFoundError();
        }

        await transaction.lockReviewer(assignment.reviewerId);
        if (
          assignment.applicationArchivedAt !== null ||
          assignment.removedAt !== null ||
          assignment.completedAt !== null
        ) {
          throw new AssignmentNotDismissibleError();
        }

        const currentUtcDate = now().toISOString().slice(0, 10);
        if (assignment.dueDate >= currentUtcDate) {
          throw new AssignmentNotOverdueError();
        }

        await transaction.createAlertDismissal({
          assignmentEpisodeId,
          programOfficerId,
          dismissedRevision: assignment.dueDateRevision,
        });
      });
    },
  };
}
