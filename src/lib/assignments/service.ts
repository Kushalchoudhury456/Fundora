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

export type AssignmentTimelineEvent = {
  applicationId: string;
  actorId: string;
  assignmentEpisodeId: string;
  eventType: typeof TimelineEventType.REVIEWER_ASSIGNED;
  payload: { reviewerId: string; dueDate: string };
};

export type AssignmentCreateData = {
  applicationId: string;
  reviewerId: string;
  assignedById: string;
  dueDate: string;
};

export interface AssignmentTransaction
  extends ApplicationLifecycleTransaction,
    ReviewerConflictTransaction {
  findUser(id: string): Promise<AssignmentUser | null>;
  hasActiveAssignment(applicationId: string, reviewerId: string): Promise<boolean>;
  countActiveAssignments(reviewerId: string): Promise<number>;
  createAssignment(data: AssignmentCreateData): Promise<AssignmentRecord>;
  createAssignmentTimelineEvent(event: AssignmentTimelineEvent): Promise<void>;
}

export interface AssignmentRepository {
  findUser(id: string): Promise<AssignmentUser | null>;
  listOwnedApplicationAssignments(
    applicationId: string,
    programOfficerId: string,
  ): Promise<AssignmentRecord[] | null>;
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
    super("Archived applications cannot receive reviewer assignments.");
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

function isActiveProgramOfficer(user: AssignmentUser | null): boolean {
  return (
    user?.role === UserRole.PROGRAM_OFFICER && user.disabledAt === null
  );
}

function isActiveReviewer(user: AssignmentUser | null): boolean {
  return user?.role === UserRole.REVIEWER && user.disabledAt === null;
}

function isAssignableStatus(status: ApplicationStatus): boolean {
  return (
    status === ApplicationStatus.SUBMITTED ||
    status === ApplicationStatus.ASSIGNED ||
    status === ApplicationStatus.UNDER_REVIEW
  );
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

      return repository.transaction(async (transaction) => {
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
          await transaction.hasActiveAssignment(
            applicationId,
            parsedInput.reviewerId,
          )
        ) {
          throw new DuplicateActiveAssignmentError();
        }
        if (
          (await transaction.countActiveAssignments(parsedInput.reviewerId)) >=
          MAX_ACTIVE_REVIEWER_ASSIGNMENTS
        ) {
          throw new ReviewerAssignmentCapacityError();
        }

        const validatedInput = parseCreateAssignmentInput(
          parsedInput,
          now(),
        );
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
      });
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
  };
}
