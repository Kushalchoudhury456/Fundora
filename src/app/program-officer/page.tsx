import { Suspense } from "react";
import { UserRole } from "@/generated/prisma/enums";
import { requirePageRole } from "@/lib/auth/page-auth";
import { DashboardShell } from "@/app/_components/dashboard-shell";
import { ConflictNotificationSection } from "@/app/_components/conflict-notification-section";
import Link from "next/link";
import { reviewService } from "@/lib/reviews/runtime";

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
  const notifications =
    await reviewService.listProgramOfficerNotifications(user.id);
  return (
    <DashboardShell activeItem="overview" user={user}>
      <div className="space-y-6">
        <section>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-primary">
            Program Officer workspace
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            Welcome back, {user.displayName}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Review conflict notifications and continue managing your applications.
          </p>
          <Link
            className="button-primary mt-4 inline-flex min-h-11 items-center px-4"
            href="/program-officer/applications"
          >
            View applications
          </Link>
        </section>
        <ConflictNotificationSection initialNotifications={notifications} />
      </div>
    </DashboardShell>
  );
}
