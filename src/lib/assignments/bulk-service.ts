import { ApplicationNotFoundError } from "@/lib/grant-applications/service";
import { ConflictPreventsAssignmentError } from "@/lib/reviews/assignment-eligibility";
import { parseBulkAssignmentInput } from "./bulk-validation";
import {
  ApplicationNotAssignableError,
  ArchivedApplicationAssignmentError,
  assignReviewerInTransaction,
  DuplicateActiveAssignmentError,
  ProgramOfficerRequiredError,
  ReviewerAlreadyReviewedError,
  ReviewerAssignmentCapacityError,
  ReviewerNotEligibleError,
  type AssignmentRepository,
} from "./service";
import { assertAssignmentIdentifier } from "./validation";

export const MAX_BULK_ASSIGNMENT_APPLICATIONS = 50;

export type BulkRefusalReason =
  | "conflict"
  | "duplicate"
  | "capacity"
  | "reviewer_ineligible"
  | "already_reviewed"
  | "not_assignable"
  | "application_not_found"
  | "unexpected_error";

export type BulkAssignmentPairResult =
  | {
      applicationId: string;
      reviewerId: string;
      outcome: "assigned";
      assignmentId: string;
    }
  | {
      applicationId: string;
      reviewerId: string;
      outcome: "refused";
      reason: BulkRefusalReason;
    };

export type BulkAssignmentResult = {
  fundingRoundId: string;
  applicationCount: number;
  results: BulkAssignmentPairResult[];
  summary: { assigned: number; refused: number };
};

export interface BulkAssignmentRepository extends AssignmentRepository {
  /**
   * Ids of the Program Officer's non-archived applications in the round whose
   * status accepts assignments. Implementations must honour `limit`.
   */
  listEligibleRoundApplicationIds(
    programOfficerId: string,
    fundingRoundId: string,
    limit: number,
  ): Promise<string[]>;
}

export class BulkAssignmentTooLargeError extends Error {
  constructor() {
    super(
      `A bulk assignment can cover at most ${MAX_BULK_ASSIGNMENT_APPLICATIONS} applications.`,
    );
    this.name = "BulkAssignmentTooLargeError";
  }
}

export type BulkAssignmentServiceOptions = {
  now?: () => Date;
  // Receives only the operation name and the error; callers decide what to log.
  reportUnexpectedError?: (operation: string, error: unknown) => void;
};

function defaultReportUnexpectedError(operation: string, error: unknown) {
  console.error("[assignments] Unexpected error", {
    operation,
    errorName: error instanceof Error ? error.name : typeof error,
  });
}

// Domain errors map to fixed, non-descriptive reasons (no COI text, no messages).
function refusalReason(error: unknown): BulkRefusalReason | null {
  if (error instanceof ConflictPreventsAssignmentError) return "conflict";
  if (error instanceof DuplicateActiveAssignmentError) return "duplicate";
  if (error instanceof ReviewerAssignmentCapacityError) return "capacity";
  if (error instanceof ReviewerNotEligibleError) return "reviewer_ineligible";
  if (error instanceof ReviewerAlreadyReviewedError) return "already_reviewed";
  if (
    error instanceof ApplicationNotAssignableError ||
    error instanceof ArchivedApplicationAssignmentError
  ) {
    return "not_assignable";
  }
  if (error instanceof ApplicationNotFoundError) return "application_not_found";
  return null;
}

export function createBulkAssignmentService(
  repository: BulkAssignmentRepository,
  options: BulkAssignmentServiceOptions = {},
) {
  const now = options.now ?? (() => new Date());
  const report = options.reportUnexpectedError ?? defaultReportUnexpectedError;

  return {
    async bulkAssign(
      programOfficerId: string,
      input: unknown,
    ): Promise<BulkAssignmentResult> {
      assertAssignmentIdentifier(programOfficerId, "programOfficerId");
      const parsed = parseBulkAssignmentInput(input, now());

      const programOfficer = await repository.findUser(programOfficerId);
      if (
        programOfficer?.role !== "PROGRAM_OFFICER" ||
        programOfficer.disabledAt !== null
      ) {
        throw new ProgramOfficerRequiredError();
      }

      // Fetch one extra row so an oversized set is rejected, never truncated.
      const found = await repository.listEligibleRoundApplicationIds(
        programOfficerId,
        parsed.fundingRoundId,
        MAX_BULK_ASSIGNMENT_APPLICATIONS + 1,
      );
      const applicationIds = [...new Set(found)].sort();
      if (applicationIds.length > MAX_BULK_ASSIGNMENT_APPLICATIONS) {
        throw new BulkAssignmentTooLargeError();
      }

      const reviewerIds = [...parsed.reviewerIds].sort();
      const results: BulkAssignmentPairResult[] = [];

      // Sequential on purpose: one transaction per pair, application then
      // reviewer lock inside each, so capacity is re-read after every commit.
      for (const applicationId of applicationIds) {
        for (const reviewerId of reviewerIds) {
          try {
            const assignment = await repository.transaction((transaction) =>
              assignReviewerInTransaction(
                transaction,
                programOfficerId,
                applicationId,
                { reviewerId, dueDate: parsed.dueDate },
                now,
              ),
            );
            results.push({
              applicationId,
              reviewerId,
              outcome: "assigned",
              assignmentId: assignment.id,
            });
          } catch (error) {
            if (error instanceof ProgramOfficerRequiredError) {
              throw error;
            }
            const reason = refusalReason(error);
            if (reason === null) {
              try {
                report("bulkAssign", error);
              } catch {
                // Diagnostics must never change the outcome.
              }
            }
            results.push({
              applicationId,
              reviewerId,
              outcome: "refused",
              reason: reason ?? "unexpected_error",
            });
          }
        }
      }

      const assigned = results.filter((r) => r.outcome === "assigned").length;
      return {
        fundingRoundId: parsed.fundingRoundId,
        applicationCount: applicationIds.length,
        results,
        summary: { assigned, refused: results.length - assigned },
      };
    },
  };
}
