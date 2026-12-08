import type { ApplicationStatus } from "@/generated/prisma/enums";

export type DashboardApplicationStatusGroup = {
  status: ApplicationStatus;
  count: number;
};

export type DashboardFundingRoundGroup = {
  fundingRoundId: string;
  fundingRoundName: string;
  count: number;
};

export type DashboardApplicationBreakdowns = {
  statuses: DashboardApplicationStatusGroup[];
  fundingRounds: DashboardFundingRoundGroup[];
};

export type WeeklyDecisionCount = {
  weekStart: string;
  count: number;
};

export type DashboardAnalyticsRepository = {
  getActiveApplicationBreakdowns(
    ownerId: string,
  ): Promise<DashboardApplicationBreakdowns>;
  countOverdueApplications(ownerId: string, before: Date): Promise<number>;
  getDecisionAndWeeklyCounts(
    ownerId: string,
    firstWeekStart: Date,
    nextWeekStart: Date,
  ): Promise<{
    decisionReadyCount: number;
    weeklyDecisions: WeeklyDecisionCount[];
  }>;
  sumRequestedAmount(
    ownerId: string,
    monthStart: Date,
    nextMonthStart: Date,
  ): Promise<string>;
};
