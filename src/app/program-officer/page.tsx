import { Suspense } from "react";
import { UserRole } from "@/generated/prisma/enums";
import { requirePageRole } from "@/lib/auth/page-auth";
import { DashboardShell } from "@/app/_components/dashboard-shell";
import { RoleLanding } from "@/app/_components/role-landing";

export default function ProgramOfficerPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-[#f3f5f2] p-6">
          <p className="text-sm font-medium text-slate-600">
            Loading your workspace…
          </p>
        </main>
      }
    >
      <ProgramOfficerContent />
    </Suspense>
  );
}

async function ProgramOfficerContent() {
  const user = await requirePageRole(UserRole.PROGRAM_OFFICER);
  return (
    <DashboardShell activeItem="overview" user={user}>
      <RoleLanding displayName={user.displayName} roleLabel="Program Officer" />
    </DashboardShell>
  );
}
