import { Suspense } from "react";
import { UserRole } from "@/generated/prisma/enums";
import { DashboardShell } from "@/app/_components/dashboard-shell";
import { ReviewerAssignmentList } from "@/app/_components/reviewer-assignment-list";
import { requirePageRole } from "@/lib/auth/page-auth";
import { reviewService } from "@/lib/reviews/runtime";

export default function ReviewerAssignmentsPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-background p-6">
          <p className="text-sm font-medium text-muted">Loading assignments…</p>
        </main>
      }
    >
      <ReviewerAssignmentsContent />
    </Suspense>
  );
}

async function ReviewerAssignmentsContent() {
  const user = await requirePageRole(UserRole.REVIEWER);
  const assignments = await reviewService.listReviewerAssignments(user.id);

  return (
    <DashboardShell activeItem="my-assignments" user={user}>
      <div className="space-y-6">
        <section>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            My assignments
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Applications currently assigned to you.
          </p>
        </section>
        <ReviewerAssignmentList assignments={assignments} />
      </div>
    </DashboardShell>
  );
}
