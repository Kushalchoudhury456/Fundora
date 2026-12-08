import "server-only";

import { UserRole } from "@/generated/prisma/enums";
import type { AuthenticatedUser } from "@/lib/auth/authorization";
import { requireRole } from "@/lib/auth/authorization";
import { dashboardAnalyticsRepository } from "./prisma-repository";
import { createDashboardAnalyticsService } from "./service";

const dashboardAnalyticsService = createDashboardAnalyticsService(
  dashboardAnalyticsRepository,
);

export async function getProgramOfficerDashboardAnalytics() {
  const principal = await requireRole(UserRole.PROGRAM_OFFICER);
  return dashboardAnalyticsService.getForProgramOfficer(principal);
}

export async function getProgramOfficerDashboardAnalyticsForUser(
  user: AuthenticatedUser,
) {
  return dashboardAnalyticsService.getForProgramOfficer(user);
}
