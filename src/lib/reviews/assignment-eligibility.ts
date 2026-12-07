import "server-only";

export interface ConflictDeclarationReader {
  hasConflictDeclaration(
    applicationId: string,
    reviewerId: string,
  ): Promise<boolean>;
}

export interface ReviewerConflictTransaction extends ConflictDeclarationReader {
  lockApplication(applicationId: string): Promise<void>;
  lockReviewer(reviewerId: string): Promise<void>;
}

export class ConflictPreventsAssignmentError extends Error {
  constructor() {
    super("A declared conflict prevents this reviewer from being assigned.");
    this.name = "ConflictPreventsAssignmentError";
  }
}

export async function assertNoConflictForAssignment(
  reader: ConflictDeclarationReader,
  applicationId: string,
  reviewerId: string,
): Promise<void> {
  if (await reader.hasConflictDeclaration(applicationId, reviewerId)) {
    throw new ConflictPreventsAssignmentError();
  }
}

export async function lockApplicationAndReviewer(
  transaction: ReviewerConflictTransaction,
  applicationId: string,
  reviewerId: string,
): Promise<void> {
  await transaction.lockApplication(applicationId);
  await transaction.lockReviewer(reviewerId);
}
