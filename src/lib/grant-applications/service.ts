import {
  ApplicationStatus,
  DecisionOutcome,
  TimelineEventType,
} from "@/generated/prisma/enums";
import type {
  ApplicationInput,
  ApplicationListQuery,
  ApplicationPatch,
  ApplicationStatusTransitionInput,
} from "./validation";

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type FundingRoundOption = {
  id: string;
  name: string;
};

export type GrantApplicationRecord = {
  id: string;
  organizationName: string;
  contactEmail: string;
  amountRequested: string;
  submissionDate: string;
  fundingRoundId: string;
  fundingRound: FundingRoundOption;
  status: ApplicationStatus;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  decisionOutcome: string | null;
  decidedAt: string | null;
  decisionRationale: string | null;
};

export type GrantApplicationSummary = Pick<
  GrantApplicationRecord,
  | "id"
  | "organizationName"
  | "contactEmail"
  | "amountRequested"
  | "submissionDate"
  | "fundingRoundId"
  | "fundingRound"
  | "status"
  | "archivedAt"
  | "updatedAt"
>;

export type ApplicationListResult = {
  applications: GrantApplicationSummary[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

export type ApplicationCreateData = ApplicationInput & { ownerId: string };
export type ApplicationTimelineEvent = {
  applicationId: string;
  actorId: string;
  eventType: TimelineEventType;
  payload: { [key: string]: JsonValue };
};

export type ApplicationLifecycleTransition =
  | { status: typeof ApplicationStatus.ASSIGNED }
  | { status: typeof ApplicationStatus.UNDER_REVIEW }
  | {
      status: typeof ApplicationStatus.DECIDED;
      decisionOutcome: DecisionOutcome;
      decisionRationale: string | null;
    };

export type ApplicationStatusUpdate = {
  status: ApplicationStatus;
  decisionOutcome: DecisionOutcome | null;
  decidedAt: string | null;
  decidedById: string | null;
  decisionRationale: string | null;
};

export interface ApplicationLifecycleTransaction {
  lockApplication(id: string): Promise<void>;
  findOwnedApplication(
    id: string,
    ownerId: string,
  ): Promise<GrantApplicationRecord | null>;
  countCompletedReviews(applicationId: string): Promise<number>;
  updateOwnedApplicationStatus(
    id: string,
    ownerId: string,
    expectedStatus: ApplicationStatus,
    data: ApplicationStatusUpdate,
  ): Promise<GrantApplicationRecord | null>;
  createTimelineEvent(event: ApplicationTimelineEvent): Promise<void>;
}

export interface ApplicationTransaction extends ApplicationLifecycleTransaction {
  findFundingRound(id: string): Promise<FundingRoundOption | null>;
  createApplication(data: ApplicationCreateData): Promise<GrantApplicationRecord>;
  updateOwnedApplication(
    id: string,
    ownerId: string,
    data: ApplicationPatch,
  ): Promise<GrantApplicationRecord | null>;
  setArchiveStateIfCurrent(
    id: string,
    ownerId: string,
    expectedArchived: boolean,
    archivedAt: string | null,
  ): Promise<boolean>;
}

export interface ApplicationRepository {
  listFundingRounds(): Promise<FundingRoundOption[]>;
  listApplications(
    ownerId: string,
    query: ApplicationListQuery,
    currentUtcDate: string,
  ): Promise<{ applications: GrantApplicationSummary[]; total: number }>;
  findOwnedApplication(
    id: string,
    ownerId: string,
  ): Promise<GrantApplicationRecord | null>;
  transaction<T>(
    work: (transaction: ApplicationTransaction) => Promise<T>,
  ): Promise<T>;
}

export class ApplicationNotFoundError extends Error {
  constructor() {
    super("Application not found.");
    this.name = "ApplicationNotFoundError";
  }
}

export class FundingRoundNotFoundError extends Error {
  constructor() {
    super("Funding round not found.");
    this.name = "FundingRoundNotFoundError";
  }
}

export class InvalidApplicationStatusTransitionError extends Error {
  constructor() {
    super("The application cannot move to the requested status.");
    this.name = "InvalidApplicationStatusTransitionError";
  }
}

export class ArchivedApplicationTransitionError extends Error {
  constructor() {
    super("Archived applications cannot change workflow status.");
    this.name = "ArchivedApplicationTransitionError";
  }
}

export class CompletedReviewThresholdError extends Error {
  constructor() {
    super("At least three completed reviews are required to decide an application.");
    this.name = "CompletedReviewThresholdError";
  }
}

function isAllowedApplicationTransition(
  from: ApplicationStatus,
  to: ApplicationStatus,
): boolean {
  return (
    (from === ApplicationStatus.SUBMITTED &&
      to === ApplicationStatus.ASSIGNED) ||
    (from === ApplicationStatus.ASSIGNED &&
      to === ApplicationStatus.UNDER_REVIEW) ||
    (from === ApplicationStatus.UNDER_REVIEW &&
      to === ApplicationStatus.DECIDED)
  );
}

export async function transitionApplicationStatusInTransaction(
  transaction: ApplicationLifecycleTransaction,
  actorId: string,
  applicationId: string,
  transition: ApplicationLifecycleTransition,
): Promise<GrantApplicationRecord> {
  await transaction.lockApplication(applicationId);
  const current = await transaction.findOwnedApplication(
    applicationId,
    actorId,
  );
  if (!current) {
    throw new ApplicationNotFoundError();
  }
  if (current.archivedAt) {
    throw new ArchivedApplicationTransitionError();
  }
  if (!isAllowedApplicationTransition(current.status, transition.status)) {
    throw new InvalidApplicationStatusTransitionError();
  }

  if (
    transition.status === ApplicationStatus.DECIDED &&
    (await transaction.countCompletedReviews(applicationId)) < 3
  ) {
    throw new CompletedReviewThresholdError();
  }

  const decidedAt =
    transition.status === ApplicationStatus.DECIDED
      ? new Date().toISOString()
      : null;
  const updated = await transaction.updateOwnedApplicationStatus(
    applicationId,
    actorId,
    current.status,
    {
      status: transition.status,
      decisionOutcome:
        transition.status === ApplicationStatus.DECIDED
          ? transition.decisionOutcome
          : null,
      decidedAt,
      decidedById: decidedAt ? actorId : null,
      decisionRationale:
        transition.status === ApplicationStatus.DECIDED
          ? transition.decisionRationale
          : null,
    },
  );
  if (!updated) {
    throw new InvalidApplicationStatusTransitionError();
  }

  await transaction.createTimelineEvent({
    applicationId,
    actorId,
    eventType: TimelineEventType.STATUS_CHANGED,
    payload: {
      from: current.status,
      to: transition.status,
      ...(transition.status === ApplicationStatus.DECIDED && {
        decisionOutcome: transition.decisionOutcome,
      }),
    },
  });
  return updated;
}

function normalizedAmount(amount: string): string {
  const [whole, fraction = ""] = amount.split(".");
  const normalizedWhole = whole.replace(/^0+(?=\d)/, "");
  return `${normalizedWhole}.${fraction.padEnd(2, "0")}`;
}

function updateChanges(
  current: GrantApplicationRecord,
  patch: ApplicationPatch,
): {
  patch: ApplicationPatch;
  changedFields: string[];
  changes: { [key: string]: JsonValue };
} {
  const changed: ApplicationPatch = {};
  const changedFields: string[] = [];
  const changes: { [key: string]: JsonValue } = {};

  for (const [field, value] of Object.entries(patch) as [
    keyof ApplicationPatch,
    string,
  ][]) {
    const before = current[field];
    const isSame =
      field === "amountRequested"
        ? normalizedAmount(before as string) === normalizedAmount(value)
        : before === value;
    if (isSame) {
      continue;
    }

    changed[field] = value;
    changedFields.push(field);
    changes[field] =
      field === "contactEmail"
        ? { changed: true }
        : { before: before as string, after: value };
  }

  return { patch: changed, changedFields, changes };
}

export function createApplicationService(
  repository: ApplicationRepository,
  now: () => Date = () => new Date(),
) {
  return {
    listFundingRounds: () => repository.listFundingRounds(),

    async listApplications(
      ownerId: string,
      query: ApplicationListQuery,
    ): Promise<ApplicationListResult> {
      const { applications, total } = await repository.listApplications(
        ownerId,
        query,
        now().toISOString().slice(0, 10),
      );
      return {
        applications,
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          total,
          totalPages: Math.ceil(total / query.pageSize),
        },
      };
    },

    getApplication(ownerId: string, id: string) {
      return repository.findOwnedApplication(id, ownerId);
    },

    createApplication(actorId: string, input: ApplicationInput) {
      return repository.transaction(async (transaction) => {
        const fundingRound = await transaction.findFundingRound(
          input.fundingRoundId,
        );
        if (!fundingRound) {
          throw new FundingRoundNotFoundError();
        }

        const application = await transaction.createApplication({
          ...input,
          ownerId: actorId,
        });
        await transaction.createTimelineEvent({
          applicationId: application.id,
          actorId,
          eventType: TimelineEventType.APPLICATION_CREATED,
          payload: {
            fields: [
              "organizationName",
              "contactEmail",
              "amountRequested",
              "submissionDate",
              "fundingRoundId",
            ],
          },
        });
        return application;
      });
    },

    updateApplication(
      actorId: string,
      id: string,
      patch: ApplicationPatch,
    ) {
      return repository.transaction(async (transaction) => {
        const current = await transaction.findOwnedApplication(id, actorId);
        if (!current) {
          throw new ApplicationNotFoundError();
        }

        if (
          patch.fundingRoundId &&
          patch.fundingRoundId !== current.fundingRoundId &&
          !(await transaction.findFundingRound(patch.fundingRoundId))
        ) {
          throw new FundingRoundNotFoundError();
        }

        const changes = updateChanges(current, patch);
        if (changes.changedFields.length === 0) {
          return current;
        }

        const updated = await transaction.updateOwnedApplication(
          id,
          actorId,
          changes.patch,
        );
        if (!updated) {
          throw new ApplicationNotFoundError();
        }

        await transaction.createTimelineEvent({
          applicationId: id,
          actorId,
          eventType: TimelineEventType.APPLICATION_UPDATED,
          payload: {
            changedFields: changes.changedFields,
            changes: changes.changes,
          },
        });
        return updated;
      });
    },

    archiveApplication(actorId: string, id: string) {
      return transitionArchiveState(repository, actorId, id, true);
    },

    restoreApplication(actorId: string, id: string) {
      return transitionArchiveState(repository, actorId, id, false);
    },

    transitionApplicationStatus(
      actorId: string,
      id: string,
      transition: ApplicationStatusTransitionInput,
    ) {
      return repository.transaction((transaction) =>
        transitionApplicationStatusInTransaction(
          transaction,
          actorId,
          id,
          transition,
        ),
      );
    },
  };
}

async function transitionArchiveState(
  repository: ApplicationRepository,
  actorId: string,
  id: string,
  archived: boolean,
): Promise<GrantApplicationRecord> {
  return repository.transaction(async (transaction) => {
    const current = await transaction.findOwnedApplication(id, actorId);
    if (!current) {
      throw new ApplicationNotFoundError();
    }

    if (Boolean(current.archivedAt) === archived) {
      return current;
    }

    const archivedAt = archived ? new Date().toISOString() : null;
    const changed = await transaction.setArchiveStateIfCurrent(
      id,
      actorId,
      Boolean(current.archivedAt),
      archivedAt,
    );
    if (!changed) {
      const latest = await transaction.findOwnedApplication(id, actorId);
      if (!latest) {
        throw new ApplicationNotFoundError();
      }
      return latest;
    }

    const updated = await transaction.findOwnedApplication(id, actorId);
    if (!updated) {
      throw new ApplicationNotFoundError();
    }

    await transaction.createTimelineEvent({
      applicationId: id,
      actorId,
      eventType: archived
        ? TimelineEventType.APPLICATION_ARCHIVED
        : TimelineEventType.APPLICATION_RESTORED,
      payload: archived
        ? { archivedAt: updated.archivedAt }
        : { restoredAt: new Date().toISOString() },
    });
    return updated;
  });
}
