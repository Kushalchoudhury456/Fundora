import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { ApplicationStatus } from "@/generated/prisma/enums";
import {
  buildActiveApplicationStatusQuery,
  buildActiveFundingRoundBreakdownArgs,
  buildDecisionAndWeeklyCountsQuery,
  buildMonthlyAmountAggregateArgs,
  buildOverdueApplicationsWhere,
  formatRequestedAmount,
} from "./queries";
import type {
  DashboardAnalyticsRepository,
  DashboardApplicationBreakdowns,
} from "./types";

type DecisionAndWeeklyDatabaseRow = {
  decisionReadyCount: string;
  weekStart: string;
  decisionCount: string;
};

type ApplicationStatusDatabaseRow = {
  status: string;
  count: string;
};

export interface DashboardAnalyticsPrismaClient {
  grantApplication: {
    count(args: {
      where: ReturnType<typeof buildOverdueApplicationsWhere>;
    }): Promise<number>;
    aggregate(
      args: ReturnType<typeof buildMonthlyAmountAggregateArgs>,
    ): Promise<{
      _sum?: { amountRequested?: Prisma.Decimal | null };
    }>;
  };
  fundingRound: {
    findMany(
      args: ReturnType<typeof buildActiveFundingRoundBreakdownArgs>,
    ): Promise<
      Array<{
        id: string;
        name: string;
        _count: { applications: number };
      }>
    >;
  };
  queryApplicationStatusGroups(
    query: Prisma.Sql,
  ): Promise<ApplicationStatusDatabaseRow[]>;
  queryDecisionAndWeeklyCounts(
    query: Prisma.Sql,
  ): Promise<DecisionAndWeeklyDatabaseRow[]>;
}

function parseCount(value: string, field: string): number {
  if (!/^(0|[1-9]\d*)$/.test(value)) {
    throw new Error(`Invalid dashboard aggregate for ${field}.`);
  }
  const count = Number(value);
  if (!Number.isSafeInteger(count)) {
    throw new RangeError(`Dashboard aggregate for ${field} exceeds the safe range.`);
  }
  return count;
}

function isApplicationStatus(value: string): value is ApplicationStatus {
  return Object.values(ApplicationStatus).some((status) => status === value);
}

function mapApplicationStatusRows(rows: ApplicationStatusDatabaseRow[]) {
  return rows.map((row) => {
    if (!isApplicationStatus(row.status)) {
      throw new Error("The dashboard query returned an unknown application status.");
    }
    return {
      status: row.status,
      count: parseCount(row.count, "application status"),
    };
  });
}

function mapDecisionAndWeeklyRows(rows: DecisionAndWeeklyDatabaseRow[]) {
  if (rows.length !== 8) {
    throw new Error("The dashboard query did not return eight decision weeks.");
  }

  const decisionReadyCount = parseCount(
    rows[0].decisionReadyCount,
    "decision-ready applications",
  );
  const weeklyDecisions = rows.map((row) => {
    if (row.decisionReadyCount !== rows[0].decisionReadyCount) {
      throw new Error("The dashboard query returned inconsistent decision counts.");
    }
    return {
      weekStart: row.weekStart,
      count: parseCount(row.decisionCount, "weekly decisions"),
    };
  });

  return { decisionReadyCount, weeklyDecisions };
}

export function createDashboardAnalyticsRepository(
  client: DashboardAnalyticsPrismaClient,
): DashboardAnalyticsRepository {
  return {
    async getActiveApplicationBreakdowns(
      ownerId,
    ): Promise<DashboardApplicationBreakdowns> {
      const [statusRows, roundGroups] = await Promise.all([
        client.queryApplicationStatusGroups(
          buildActiveApplicationStatusQuery(ownerId),
        ),
        client.fundingRound.findMany(
          buildActiveFundingRoundBreakdownArgs(ownerId),
        ),
      ]);

      return {
        statuses: mapApplicationStatusRows(statusRows),
        fundingRounds: roundGroups.map((round) => ({
          fundingRoundId: round.id,
          fundingRoundName: round.name,
          count: round._count.applications,
        })),
      };
    },

    countOverdueApplications(ownerId, before) {
      return client.grantApplication.count({
        where: buildOverdueApplicationsWhere(ownerId, before),
      });
    },

    async getDecisionAndWeeklyCounts(
      ownerId,
      firstWeekStart,
      nextWeekStart,
    ) {
      const rows = await client.queryDecisionAndWeeklyCounts(
        buildDecisionAndWeeklyCountsQuery(
          ownerId,
          firstWeekStart,
          nextWeekStart,
        ),
      );
      return mapDecisionAndWeeklyRows(rows);
    },

    async sumRequestedAmount(ownerId, monthStart, nextMonthStart) {
      const result = await client.grantApplication.aggregate(
        buildMonthlyAmountAggregateArgs(ownerId, monthStart, nextMonthStart),
      );
      return formatRequestedAmount(result._sum?.amountRequested ?? null);
    },
  };
}

const prismaClient: DashboardAnalyticsPrismaClient = {
  grantApplication: {
    count: async (args) => {
      const { prisma } = await import("@/lib/prisma");
      return prisma.grantApplication.count(args);
    },
    aggregate: async (args) => {
      const { prisma } = await import("@/lib/prisma");
      return prisma.grantApplication.aggregate(args);
    },
  },
  fundingRound: {
    findMany: async (args) => {
      const { prisma } = await import("@/lib/prisma");
      return prisma.fundingRound.findMany(args);
    },
  },
  queryApplicationStatusGroups: async (query) => {
    const { prisma } = await import("@/lib/prisma");
    return prisma.$queryRaw<ApplicationStatusDatabaseRow[]>(query);
  },
  queryDecisionAndWeeklyCounts: async (query) => {
    const { prisma } = await import("@/lib/prisma");
    return prisma.$queryRaw<DecisionAndWeeklyDatabaseRow[]>(query);
  },
};

export const dashboardAnalyticsRepository =
  createDashboardAnalyticsRepository(prismaClient);
