import { UserRole } from "@/generated/prisma/enums";
import { ProgramOfficerAnalyticsDashboard } from "@/app/_components/program-officer-analytics-dashboard";
import { DashboardShell } from "@/app/_components/dashboard-shell";
import { requirePageRole } from "@/lib/auth/page-auth";
import { getProgramOfficerDashboardAnalyticsForUser } from "@/lib/dashboard-analytics/runtime";

export default async function ProgramOfficerAnalyticsPage() {
  const user = await requirePageRole(UserRole.PROGRAM_OFFICER);
  const analytics = await getProgramOfficerDashboardAnalyticsForUser(user);

  return (
    <DashboardShell activeItem="analytics" user={user}>
      <ProgramOfficerAnalyticsDashboard analytics={analytics} />
    </DashboardShell>
  );
}
