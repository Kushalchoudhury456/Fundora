import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { ReviewStatus } from "@/generated/prisma/enums";
import type {
  ApplicationCreateData,
  ApplicationRepository,
  ApplicationStatusUpdate,
  ApplicationTimelineEvent,
  ApplicationTransaction,
  FundingRoundOption,
  GrantApplicationRecord,
  GrantApplicationSummary,
} from "./service";
import { buildApplicationOrderBy } from "./list-order";
import type {
  ApplicationListQuery,
  ApplicationPatch,
} from "./validation";
import { prisma } from "@/lib/prisma";

const applicationSelect = {
  id: true,
  organizationName: true,
  contactEmail: true,
  amountRequested: true,
  submissionDate: true,
  fundingRoundId: true,
  status: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  decisionOutcome: true,
  decidedAt: true,
  decisionRationale: true,
  fundingRound: {
    select: {
      id: true,
      name: true,
    },
  },
} satisfies Prisma.GrantApplicationSelect;

type DatabaseApplication = Prisma.GrantApplicationGetPayload<{
  select: typeof applicationSelect;
}>;

function toApplicationRecord(
  application: DatabaseApplication,
): GrantApplicationRecord {
  return {
    id: application.id,
    organizationName: application.organizationName,
    contactEmail: application.contactEmail,
    amountRequested: application.amountRequested.toFixed(2),
    submissionDate: application.submissionDate.toISOString().slice(0, 10),
    fundingRoundId: application.fundingRoundId,
    fundingRound: application.fundingRound,
    status: application.status,
    archivedAt: application.archivedAt?.toISOString() ?? null,
    createdAt: application.createdAt.toISOString(),
    updatedAt: application.updatedAt.toISOString(),
    decisionOutcome: application.decisionOutcome,
    decidedAt: application.decidedAt?.toISOString() ?? null,
    decisionRationale: application.decisionRationale,
  };
}

function toSummary(
  application: DatabaseApplication,
): GrantApplicationSummary {
  const record = toApplicationRecord(application);
  return {
    id: record.id,
    organizationName: record.organizationName,
    contactEmail: record.contactEmail,
    amountRequested: record.amountRequested,
    submissionDate: record.submissionDate,
    fundingRoundId: record.fundingRoundId,
    fundingRound: record.fundingRound,
    status: record.status,
    archivedAt: record.archivedAt,
    updatedAt: record.updatedAt,
  };
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function toDatabasePatch(patch: ApplicationPatch) {
  return {
    ...(patch.organizationName !== undefined && {
      organizationName: patch.organizationName,
    }),
    ...(patch.contactEmail !== undefined && {
      contactEmail: patch.contactEmail,
    }),
    ...(patch.amountRequested !== undefined && {
      amountRequested: new Prisma.Decimal(patch.amountRequested),
    }),
    ...(patch.submissionDate !== undefined && {
      submissionDate: dateOnly(patch.submissionDate),
    }),
    ...(patch.fundingRoundId !== undefined && {
      fundingRoundId: patch.fundingRoundId,
    }),
    updatedAt: new Date(),
  };
}

export function createApplicationTransaction(
  transaction: Prisma.TransactionClient,
): ApplicationTransaction {
  async function findOwnedApplication(
    id: string,
    ownerId: string,
  ): Promise<GrantApplicationRecord | null> {
    const application = await transaction.grantApplication.findFirst({
      where: { id, ownerId },
      select: applicationSelect,
    });
    return application ? toApplicationRecord(application) : null;
  }

  return {
    async lockApplication(id: string): Promise<void> {
      await transaction.$queryRaw(
        Prisma.sql`SELECT "id" FROM "grant_applications" WHERE "id" = ${id}::uuid FOR UPDATE`,
      );
    },
    async findFundingRound(id: string): Promise<FundingRoundOption | null> {
      return transaction.fundingRound.findUnique({
        where: { id },
        select: { id: true, name: true },
      });
    },
    findOwnedApplication,
    async countCompletedReviews(applicationId: string): Promise<number> {
      return transaction.review.count({
        where: { applicationId, status: ReviewStatus.COMPLETED },
      });
    },
    async updateOwnedApplicationStatus(
      id: string,
      ownerId: string,
      expectedStatus: GrantApplicationRecord["status"],
      data: ApplicationStatusUpdate,
    ): Promise<GrantApplicationRecord | null> {
      const result = await transaction.grantApplication.updateMany({
        where: {
          id,
          ownerId,
          status: expectedStatus,
          archivedAt: null,
        },
        data: {
          status: data.status,
          decisionOutcome: data.decisionOutcome,
          decidedAt: data.decidedAt ? new Date(data.decidedAt) : null,
          decidedById: data.decidedById,
          decisionRationale: data.decisionRationale,
          updatedAt: new Date(),
        },
      });
      return result.count === 1 ? findOwnedApplication(id, ownerId) : null;
    },
    async createApplication(
      data: ApplicationCreateData,
    ): Promise<GrantApplicationRecord> {
      const application = await transaction.grantApplication.create({
        data: {
          organizationName: data.organizationName,
          contactEmail: data.contactEmail,
          amountRequested: new Prisma.Decimal(data.amountRequested),
          submissionDate: dateOnly(data.submissionDate),
          fundingRoundId: data.fundingRoundId,
          ownerId: data.ownerId,
        },
        select: applicationSelect,
      });
      return toApplicationRecord(application);
    },
    async updateOwnedApplication(
      id: string,
      ownerId: string,
      patch: ApplicationPatch,
    ): Promise<GrantApplicationRecord | null> {
      const result = await transaction.grantApplication.updateMany({
        where: { id, ownerId },
        data: toDatabasePatch(patch),
      });
      return result.count === 0
        ? null
        : findOwnedApplication(id, ownerId);
    },
    async setArchiveStateIfCurrent(
      id: string,
      ownerId: string,
      expectedArchived: boolean,
      archivedAt: string | null,
    ): Promise<boolean> {
      const result = await transaction.grantApplication.updateMany({
        where: {
          id,
          ownerId,
          archivedAt: expectedArchived ? { not: null } : null,
        },
        data: {
          archivedAt: archivedAt ? new Date(archivedAt) : null,
          updatedAt: new Date(),
        },
      });
      return result.count === 1;
    },
    async createTimelineEvent(
      event: ApplicationTimelineEvent,
    ): Promise<void> {
      await transaction.timelineEvent.create({
        data: {
          applicationId: event.applicationId,
          actorId: event.actorId,
          eventType: event.eventType,
          payload: event.payload,
        },
      });
    },
  };
}

export const applicationRepository: ApplicationRepository = {
  async listFundingRounds(): Promise<FundingRoundOption[]> {
    return prisma.fundingRound.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
  },

  async listApplications(
    ownerId: string,
    query: ApplicationListQuery,
  ): Promise<{ applications: GrantApplicationSummary[]; total: number }> {
    const where = {
      ownerId,
      archivedAt: query.view === "active" ? null : { not: null },
      ...(query.status && { status: query.status }),
      ...(query.fundingRoundId && { fundingRoundId: query.fundingRoundId }),
      ...(query.search && {
        OR: [
          { organizationName: { contains: query.search, mode: "insensitive" as const } },
          { contactEmail: { contains: query.search, mode: "insensitive" as const } },
        ],
      }),
    };
    const [applications, total] = await prisma.$transaction([
      prisma.grantApplication.findMany({
        where,
        orderBy: buildApplicationOrderBy(query),
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: applicationSelect,
      }),
      prisma.grantApplication.count({ where }),
    ]);

    return {
      applications: applications.map(toSummary),
      total,
    };
  },

  async findOwnedApplication(
    id: string,
    ownerId: string,
  ): Promise<GrantApplicationRecord | null> {
    const application = await prisma.grantApplication.findFirst({
      where: { id, ownerId },
      select: applicationSelect,
    });
    return application ? toApplicationRecord(application) : null;
  },

  transaction<T>(
    work: (transaction: ApplicationTransaction) => Promise<T>,
  ): Promise<T> {
    return prisma.$transaction(
      (transaction) => work(createApplicationTransaction(transaction)),
      { maxWait: 10_000, timeout: 15_000 },
    );
  },
};
