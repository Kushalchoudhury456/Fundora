import {
  ApplicationStatus,
  TimelineEventType,
} from "@/generated/prisma/enums";
import type {
  ApplicationInput,
  ApplicationListQuery,
  ApplicationPatch,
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

export interface ApplicationTransaction {
  findFundingRound(id: string): Promise<FundingRoundOption | null>;
  findOwnedApplication(
    id: string,
    ownerId: string,
  ): Promise<GrantApplicationRecord | null>;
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
  createTimelineEvent(event: ApplicationTimelineEvent): Promise<void>;
}

export interface ApplicationRepository {
  listFundingRounds(): Promise<FundingRoundOption[]>;
  listApplications(
    ownerId: string,
    query: ApplicationListQuery,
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

export function createApplicationService(repository: ApplicationRepository) {
  return {
    listFundingRounds: () => repository.listFundingRounds(),

    async listApplications(
      ownerId: string,
      query: ApplicationListQuery,
    ): Promise<ApplicationListResult> {
      const { applications, total } = await repository.listApplications(
        ownerId,
        query,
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
