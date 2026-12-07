import { Suspense } from "react";
import { UserRole } from "@/generated/prisma/enums";
import { requirePageRole } from "@/lib/auth/page-auth";
import { DashboardShell } from "@/app/_components/dashboard-shell";
import { RoleLanding } from "@/app/_components/role-landing";

export default function ReviewerPage() {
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
      <ReviewerContent />
    </Suspense>
  );
}

async function ReviewerContent() {
  const user = await requirePageRole(UserRole.REVIEWER);
  return (
    <DashboardShell activeItem="overview" user={user}>
      <RoleLanding displayName={user.displayName} roleLabel="Reviewer" />
    </DashboardShell>
  );
}
