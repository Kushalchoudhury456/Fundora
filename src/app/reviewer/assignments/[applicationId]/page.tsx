import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { UserRole } from "@/generated/prisma/enums";
import { ApplicationTimeline } from "@/app/_components/application-timeline";
import { formatApplicationDate } from "@/app/_components/grant-application-format";
import { CurrencyAmount } from "@/app/_components/currency-amount";
import { ReviewWorkspaceForm } from "@/app/_components/review-workspace-form";
import { DashboardShell } from "@/app/_components/dashboard-shell";
import { applicationTimelineService } from "@/lib/application-timeline/runtime";
import { ApplicationTimelineAccessDeniedError } from "@/lib/application-timeline/service";
import type { TimelinePage } from "@/lib/application-timeline/types";
import { requirePageRole } from "@/lib/auth/page-auth";
import { reviewService } from "@/lib/reviews/runtime";
import { isReviewApplicationId } from "@/lib/reviews/validation";

export default function ReviewerAssignmentPage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-background p-6">
          <p className="text-sm font-medium text-muted">Loading assignment…</p>
        </main>
      }
    >
      <ReviewerAssignmentContent params={params} />
    </Suspense>
  );
}

async function ReviewerAssignmentContent({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const user = await requirePageRole(UserRole.REVIEWER);
  const { applicationId } = await params;
  if (!isReviewApplicationId(applicationId)) {
    notFound();
  }
  const assignment = await reviewService.getReviewerAssignment(
    applicationId,
    user.id,
  );
  if (!assignment) {
    notFound();
  }

  let timelinePage: TimelinePage;
  try {
    timelinePage = await applicationTimelineService.getTimeline(
      user,
      applicationId,
      null,
    );
  } catch (error) {
    if (error instanceof ApplicationTimelineAccessDeniedError) {
      notFound();
    }
    throw error;
  }

  const application = assignment.application;
  return (
    <DashboardShell activeItem="my-assignments" user={user}>
      <div className="mx-auto max-w-5xl space-y-6">
        <Link
          className="text-sm font-semibold text-brand-primary underline-offset-4 hover:underline"
          href="/reviewer/assignments"
        >
          ← My assignments
        </Link>

        <section className="surface-card p-5 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
            <div className="min-w-0">
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-brand-primary">
                  {application.status === "UNDER_REVIEW" ? "Under review" : "Assigned"}
                </span>
                {application.archivedAt ? (
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                    Archived
                  </span>
                ) : null}
              </div>
              <h2 className="mt-3 break-words text-2xl font-semibold tracking-tight sm:text-3xl">
                {application.reference}
              </h2>
              <p className="mt-2 text-sm text-muted">
                {application.fundingRound.name}
              </p>
            </div>
            <p className="text-sm text-muted">
              Due {formatApplicationDate(assignment.dueDate)}
            </p>
          </div>
          <dl className="grid gap-x-10 md:grid-cols-2">
            {application.organizationName ? (
              <>
                <div className="border-b border-border py-4">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Applicant organization
                  </dt>
                  <dd className="mt-1.5 break-words text-sm font-medium">
                    {application.organizationName}
                  </dd>
                </div>
                <div className="border-b border-border py-4">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Applicant contact email
                  </dt>
                  <dd className="mt-1.5 break-words text-sm font-medium">
                    {application.contactEmail}
                  </dd>
                </div>
              </>
            ) : null}
            <div className="border-b border-border py-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                Amount requested (USD)
              </dt>
              <dd className="mt-1.5 text-sm font-medium">
                <CurrencyAmount amount={application.amountRequested} />
              </dd>
            </div>
            <div className="border-b border-border py-4 md:col-span-2">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                Submission date
              </dt>
              <dd className="mt-1.5 text-sm font-medium">
                {formatApplicationDate(application.submissionDate)}
              </dd>
            </div>
          </dl>
        </section>

        <ApplicationTimeline
          applicationId={application.id}
          initialPage={timelinePage}
        />

        <ReviewWorkspaceForm
          applicationId={application.id}
          initialReview={assignment.review}
        />
      </div>
    </DashboardShell>
  );
}
