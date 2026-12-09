import { Suspense } from "react";
import { UserRole } from "@/generated/prisma/enums";
import { ConflictDeclarationForm } from "@/app/_components/conflict-declaration-form";
import { formatApplicationDate } from "@/app/_components/grant-application-format";
import { DashboardShell } from "@/app/_components/dashboard-shell";
import { requirePageRole } from "@/lib/auth/page-auth";
import { reviewService } from "@/lib/reviews/runtime";

export default function ReviewerCompletedReviewsPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-background p-6">
          <p className="text-sm font-medium text-muted">Loading completed reviews…</p>
        </main>
      }
    >
      <CompletedReviewsContent />
    </Suspense>
  );
}

async function CompletedReviewsContent() {
  const user = await requirePageRole(UserRole.REVIEWER);
  const reviews = await reviewService.listReviewerCompletedReviews(user.id);

  return (
    <DashboardShell activeItem="completed-reviews" user={user}>
      <div className="space-y-6">
        <section>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Completed reviews
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Your completed reviews are read-only. Other reviewers&apos; reviews are not shown.
          </p>
        </section>

        {reviews.length === 0 ? (
          <section className="surface-card p-6 sm:p-8">
            <h3 className="text-lg font-semibold">No completed reviews</h3>
            <p className="mt-2 text-sm leading-6 text-muted">
              Reviews you complete will appear here.
            </p>
          </section>
        ) : (
          <div className="space-y-4">
            {reviews.map((review) => (
              <article className="surface-card p-5 sm:p-7" key={review.id}>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <h3 className="text-lg font-semibold">
                      {review.application.organizationName ??
                        review.application.reference}
                    </h3>
                    <p className="mt-1 text-sm text-muted">
                      {review.application.organizationName
                        ? `${review.application.reference} · `
                        : ""}
                      {review.application.fundingRound.name}
                      {review.application.archivedAt ? " · Archived" : ""}
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900">
                    Completed
                  </span>
                </div>
                <dl className="grid gap-4 py-4 sm:grid-cols-3">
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
                <div className="border-t border-border pt-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Comments
                  </h4>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6">
                    {review.comments}
                  </p>
                  <p className="mt-3 text-xs text-muted">
                    Completed {review.completedAt ? formatApplicationDate(review.completedAt) : "—"}
                  </p>
                </div>
                <div className="mt-5">
                  <ConflictDeclarationForm
                    applicationId={review.applicationId}
                  />
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
