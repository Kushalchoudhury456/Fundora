import { Suspense } from "react";
import { UserRole } from "@/generated/prisma/enums";
import { DashboardShell } from "@/app/_components/dashboard-shell";
import { ProgramOfficerOverdueAlerts } from "@/app/_components/program-officer-overdue-alerts";
import { requirePageRole } from "@/lib/auth/page-auth";

export default function ProgramOfficerOverdueAlertsPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-[#f3f5f2] p-6">
          <p className="text-sm font-medium text-slate-600">
            Loading overdue alerts…
          </p>
        </main>
      }
    >
      <ProgramOfficerOverdueAlertsContent />
    </Suspense>
  );
}

async function ProgramOfficerOverdueAlertsContent() {
  const user = await requirePageRole(UserRole.PROGRAM_OFFICER);

  return (
    <DashboardShell activeItem="overdue-alerts" user={user}>
      <ProgramOfficerOverdueAlerts />
    </DashboardShell>
  );
}
