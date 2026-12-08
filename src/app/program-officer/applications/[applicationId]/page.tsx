import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApplicationStatus, UserRole } from "@/generated/prisma/enums";
import { ApplicationTimeline } from "@/app/_components/application-timeline";
import { GrantApplicationStateControl } from "@/app/_components/grant-application-state-control";
import { GrantApplicationStatusControl } from "@/app/_components/grant-application-status-control";
import {
  formatApplicationDate,
} from "@/app/_components/grant-application-format";
import { CurrencyAmount } from "@/app/_components/currency-amount";
import { ProgramOfficerAssignmentManager } from "@/app/_components/program-officer-assignment-manager";
import { MAX_ACTIVE_REVIEWER_ASSIGNMENTS } from "@/lib/assignments/service";
import { applicationTimelineService } from "@/lib/application-timeline/runtime";
import { requirePageRole } from "@/lib/auth/page-auth";
import { applicationService } from "@/lib/grant-applications/runtime";
import { isApplicationId } from "@/lib/grant-applications/validation";
import { prisma } from "@/lib/prisma";
import { reviewService } from "@/lib/reviews/runtime";
import ApplicationsLoading from "../loading";

const statusLabels: Record<ApplicationStatus, string> = {
  [ApplicationStatus.SUBMITTED]: "Submitted",
  [ApplicationStatus.ASSIGNED]: "Assigned",
  [ApplicationStatus.UNDER_REVIEW]: "Under review",
  [ApplicationStatus.DECIDED]: "Decided",
};

function DetailField({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="border-b border-border py-4 last:border-b-0">
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
        {label}
      </dt>
      <dd className="mt-1.5 break-words text-sm font-medium text-foreground">
        {value}
      </dd>
    </div>
  );
}

export default function ApplicationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ applicationId: string }>;
  searchParams: Promise<{ saved?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<ApplicationsLoading />}>
      <ApplicationDetailPageContent
        params={params}
        searchParams={searchParams}
      />
    </Suspense>
  );
}

async function ApplicationDetailPageContent({
  params,
  searchParams,
}: {
  params: Promise<{ applicationId: string }>;
  searchParams: Promise<{ saved?: string | string[] }>;
}) {
  const user = await requirePageRole(UserRole.PROGRAM_OFFICER);
  const { applicationId } = await params;
  if (!isApplicationId(applicationId)) {
    notFound();
  }
  const application = await applicationService.getApplication(
    user.id,
    applicationId,
  );
  if (!application) {
    notFound();
  }
  const [
    completedReviews,
    reviewerUsers,
    activeReviewerAssignments,
    timelinePage,
  ] =
    await Promise.all([
      reviewService.listOwnedApplicationCompletedReviews(applicationId, user.id),
      prisma.user.findMany({
        where: {
          role: UserRole.REVIEWER,
          disabledAt: null,
        },
        orderBy: { displayName: "asc" },
        select: { id: true, displayName: true },
      }),
      prisma.reviewerAssignmentEpisode.groupBy({
        by: ["reviewerId"],
        where: { removedAt: null, completedAt: null },
        _count: { _all: true },
      }),
      applicationTimelineService.getTimeline(user, applicationId, null),
    ]);
  if (!completedReviews) {
    notFound();
  }
  const reviewerAssignmentCounts = new Map(
    activeReviewerAssignments.map(({ reviewerId, _count }) => [
      reviewerId,
      _count._all,
    ]),
  );
  const reviewerOptions = reviewerUsers.map((reviewer) => ({
    ...reviewer,
    activeAssignmentCount: reviewerAssignmentCounts.get(reviewer.id) ?? 0,
  }));
  const minimumDueDate = new Date();
  minimumDueDate.setUTCDate(minimumDueDate.getUTCDate() + 1);
  const minimumDueDateValue = minimumDueDate.toISOString().slice(0, 10);
  const query = await searchParams;
  const saved = query.saved === "1";
  const archived = application.archivedAt !== null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <Link
            className="text-sm font-semibold text-brand-primary underline-offset-4 hover:underline"
            href={`/program-officer/applications?view=${archived ? "archived" : "active"}`}
          >
            ← {archived ? "Archived" : "Active"} applications
          </Link>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="inline-flex rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-brand-primary">
              {statusLabels[application.status]}
            </span>
            {archived ? (
              <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                Archived
              </span>
            ) : null}
          </div>
          <h2 className="mt-3 break-words text-2xl font-semibold tracking-tight sm:text-3xl">
            {application.organizationName}
          </h2>
          <p className="mt-2 text-sm text-muted">
            {application.fundingRound.name}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:min-w-40">
          <Link
            className="button-primary min-h-11 px-4"
            href={`/program-officer/applications/${encodeURIComponent(application.id)}/edit`}
          >
            Edit application
          </Link>
          <GrantApplicationStateControl
            applicationId={application.id}
            archived={archived}
            organizationName={application.organizationName}
          />
        </div>
      </div>

      <GrantApplicationStatusControl
        applicationId={application.id}
        archived={archived}
        currentStatus={application.status}
      />

      {saved ? (
        <p
          aria-live="polite"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          role="status"
        >
          Application saved successfully.
        </p>
      ) : null}

      <section aria-labelledby="application-details-heading" className="surface-card p-5 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
          <div>
            <h3 className="text-lg font-semibold" id="application-details-heading">
              Application details
            </h3>
            <p className="mt-1 text-sm text-muted">
              Reference information and current workflow state.
            </p>
          </div>
          <p className="text-xs text-muted">
            Updated {formatApplicationDate(application.updatedAt)}
          </p>
        </div>
        <dl className="grid gap-x-10 md:grid-cols-2">
          <DetailField
            label="Organization"
            value={application.organizationName}
          />
          <DetailField label="Contact email" value={application.contactEmail} />
          <DetailField
            label="Amount requested (USD)"
            value={<CurrencyAmount amount={application.amountRequested} />}
          />
          <DetailField
            label="Submission date"
            value={formatApplicationDate(application.submissionDate)}
          />
          <DetailField
            label="Funding round"
            value={application.fundingRound.name}
          />
          <DetailField label="Application status" value={statusLabels[application.status]} />
          <DetailField
            label="Created"
            value={formatApplicationDate(application.createdAt)}
          />
          {application.decisionOutcome ? (
            <DetailField
              label="Decision outcome"
              value={application.decisionOutcome}
            />
          ) : null}
          {application.decidedAt ? (
            <DetailField
              label="Decision date"
              value={formatApplicationDate(application.decidedAt)}
            />
          ) : null}
          {application.decisionRationale ? (
            <div className="border-b border-border py-4 md:col-span-2">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                Decision rationale
              </dt>
              <dd className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-foreground">
                {application.decisionRationale}
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      {archived ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
          This application is archived and hidden from active lists. Existing
          assignments and review history are preserved; assigned reviewers can
          continue their work.
        </p>
      ) : null}

      <ProgramOfficerAssignmentManager
        applicationId={application.id}
        archived={archived}
        maxActiveAssignments={MAX_ACTIVE_REVIEWER_ASSIGNMENTS}
        reviewers={reviewerOptions}
        minimumDueDate={minimumDueDateValue}
      />

      <ApplicationTimeline
        applicationId={application.id}
        initialPage={timelinePage}
      />

      <section
        aria-labelledby="completed-reviews-heading"
        className="surface-card p-5 sm:p-8"
      >
        <div className="border-b border-border pb-4">
          <h3 className="text-lg font-semibold" id="completed-reviews-heading">
            Completed reviews
          </h3>
          <p className="mt-1 text-sm text-muted">
            Reviews submitted for this application.
          </p>
        </div>
        {completedReviews.length === 0 ? (
          <p className="py-5 text-sm text-muted">
            No completed reviews have been submitted.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {completedReviews.map((review) => (
              <article className="py-5 last:pb-0" key={review.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h4 className="font-semibold">{review.reviewerName}</h4>
                  <p className="text-xs text-muted">
                    Completed{" "}
                    {review.completedAt
                      ? formatApplicationDate(review.completedAt)
                      : "—"}
                  </p>
                </div>
                <dl className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                      Impact
                    </dt>
                    <dd className="mt-1 text-sm font-semibold">
                      {review.impactScore} / 5
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                      Feasibility
                    </dt>
                    <dd className="mt-1 text-sm font-semibold">
                      {review.feasibilityScore} / 5
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                      Budget Justification
                    </dt>
                    <dd className="mt-1 text-sm font-semibold">
                      {review.budgetJustificationScore} / 5
                    </dd>
                  </div>
                </dl>
                <p className="mt-4 whitespace-pre-wrap text-sm leading-6">
                  {review.comments}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
