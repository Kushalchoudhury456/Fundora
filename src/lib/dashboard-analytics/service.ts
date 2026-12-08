import {
  ApplicationStatus,
  UserRole,
} from "@/generated/prisma/enums";
import type { DashboardAnalyticsRepository } from "./types";

export type ProgramOfficerPrincipal = {
  id: string;
  role: UserRole;
};

export class ProgramOfficerDashboardAnalyticsForbiddenError extends Error {
  constructor() {
    super("A Program Officer account is required.");
    this.name = "ProgramOfficerDashboardAnalyticsForbiddenError";
  }
}

export type DashboardAnalytics = {
  openApplicationCount: number;
  overdueApplicationCount: number;
  decisionReadyApplicationCount: number;
  amountRequestedThisMonth: string;
  statusBreakdown: Array<{
    status: ApplicationStatus;
    count: number;
  }>;
  fundingRoundBreakdown: Array<{
    fundingRoundId: string;
    fundingRoundName: string;
    count: number;
  }>;
  weeklyDecisions: Array<{
    weekStart: string;
    count: number;
  }>;
};

export type DashboardAnalyticsWindow = {
  todayStart: Date;
  monthStart: Date;
  nextMonthStart: Date;
  firstWeekStart: Date;
  nextWeekStart: Date;
};

const APPLICATION_STATUS_ORDER = [
  ApplicationStatus.SUBMITTED,
  ApplicationStatus.ASSIGNED,
  ApplicationStatus.UNDER_REVIEW,
  ApplicationStatus.DECIDED,
] as const;

const OPEN_APPLICATION_STATUSES = [
  ApplicationStatus.SUBMITTED,
  ApplicationStatus.ASSIGNED,
  ApplicationStatus.UNDER_REVIEW,
] as const;

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MILLISECONDS_PER_DAY);
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function compareStrings(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

export function createDashboardAnalyticsWindow(
  now: Date,
): DashboardAnalyticsWindow {
  if (!Number.isFinite(now.getTime())) {
    throw new RangeError("A valid current date is required.");
  }

  const todayStart = startOfUtcDay(now);
  const dayOfWeek = todayStart.getUTCDay();
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  const currentWeekStart = addUtcDays(todayStart, -daysSinceMonday);

  return {
    todayStart,
    monthStart: new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    ),
    nextMonthStart: new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
    ),
    firstWeekStart: addUtcDays(currentWeekStart, -7 * 7),
    nextWeekStart: addUtcDays(currentWeekStart, 7),
  };
}

export function createDashboardAnalyticsService(
  repository: DashboardAnalyticsRepository,
) {
  return {
    async getForProgramOfficer(
      principal: ProgramOfficerPrincipal,
      now = new Date(),
    ): Promise<DashboardAnalytics> {
      if (principal.role !== UserRole.PROGRAM_OFFICER) {
        throw new ProgramOfficerDashboardAnalyticsForbiddenError();
      }

      const window = createDashboardAnalyticsWindow(now);
      const [
        applicationBreakdowns,
        overdueApplicationCount,
        decisionData,
        amount,
      ] =
        await Promise.all([
          repository.getActiveApplicationBreakdowns(principal.id),
          repository.countOverdueApplications(principal.id, window.todayStart),
          repository.getDecisionAndWeeklyCounts(
            principal.id,
            window.firstWeekStart,
            window.nextWeekStart,
          ),
          repository.sumRequestedAmount(
            principal.id,
            window.monthStart,
            window.nextMonthStart,
          ),
        ]);

      const statusCounts = new Map(
        APPLICATION_STATUS_ORDER.map((status) => [status, 0]),
      );
      for (const group of applicationBreakdowns.statuses) {
        statusCounts.set(
          group.status,
          (statusCounts.get(group.status) ?? 0) + group.count,
        );
      }

      const weeklyCounts = new Map(
        decisionData.weeklyDecisions.map((week) => [week.weekStart, week.count]),
      );
      const weeklyDecisions: DashboardAnalytics["weeklyDecisions"] = [];
      for (let offset = -7; offset <= 0; offset += 1) {
        const weekStart = dateOnly(
          addUtcDays(
            addUtcDays(window.nextWeekStart, -7),
            offset * 7,
          ),
        );
        weeklyDecisions.push({
          weekStart,
          count: weeklyCounts.get(weekStart) ?? 0,
        });
      }

      return {
        openApplicationCount: OPEN_APPLICATION_STATUSES.reduce(
          (total, status) => total + (statusCounts.get(status) ?? 0),
          0,
        ),
        overdueApplicationCount,
        decisionReadyApplicationCount: decisionData.decisionReadyCount,
        amountRequestedThisMonth: amount,
        statusBreakdown: APPLICATION_STATUS_ORDER.map((status) => ({
          status,
          count: statusCounts.get(status) ?? 0,
        })),
        fundingRoundBreakdown: applicationBreakdowns.fundingRounds
          .map((round) => ({
            fundingRoundId: round.fundingRoundId,
            fundingRoundName: round.fundingRoundName,
            count: round.count,
          }))
          .sort(
            (left, right) =>
              compareStrings(left.fundingRoundName, right.fundingRoundName) ||
              compareStrings(left.fundingRoundId, right.fundingRoundId),
          ),
        weeklyDecisions,
      };
    },
  };
}
