import { Suspense } from "react";
import Link from "next/link";
import { UserRole } from "@/generated/prisma/enums";
import { DashboardShell } from "@/app/_components/dashboard-shell";
import { ReviewerAssignmentList } from "@/app/_components/reviewer-assignment-list";
import { requirePageRole } from "@/lib/auth/page-auth";
import { reviewService } from "@/lib/reviews/runtime";
import { parseReviewerAssignmentListQuery } from "@/lib/reviews/validation";

export default function ReviewerPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-background p-6">
          <p className="text-sm font-medium text-muted">Loading your reviews…</p>
        </main>
      }
    >
      <ReviewerDashboard />
    </Suspense>
  );
}

async function ReviewerDashboard() {
  const user = await requirePageRole(UserRole.REVIEWER);
  const { assignments } = await reviewService.listReviewerAssignments(
    user.id,
    // The dashboard keeps its previous behaviour: soonest-due first, up to 100 rows.
    parseReviewerAssignmentListQuery(new URLSearchParams({ pageSize: "100" })),
  );

  return (
    <DashboardShell activeItem="overview" user={user}>
      <div className="space-y-6">
        <section>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-primary">
            Reviewer workspace
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            Your assigned applications
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Open an assignment to continue a draft or complete your review.
          </p>
          <Link
            className="mt-4 inline-flex min-h-10 items-center font-semibold text-brand-primary underline-offset-4 hover:underline"
            href="/reviewer/completed-reviews"
          >
            View completed reviews
          </Link>
        </section>
        <ReviewerAssignmentList assignments={assignments} />
      </div>
    </DashboardShell>
  );
}
