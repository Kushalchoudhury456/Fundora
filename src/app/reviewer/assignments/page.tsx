import { Suspense } from "react";
import { UserRole } from "@/generated/prisma/enums";
import { DashboardShell } from "@/app/_components/dashboard-shell";
import { ReviewerAssignmentControls } from "@/app/_components/reviewer-assignment-controls";
import { ReviewerAssignmentList } from "@/app/_components/reviewer-assignment-list";
import { requirePageRole } from "@/lib/auth/page-auth";
import { reviewService } from "@/lib/reviews/runtime";
import {
  parseReviewerAssignmentListQuery,
  ReviewInputValidationError,
  type ReviewerAssignmentListQuery,
} from "@/lib/reviews/validation";

type SearchParams = Record<string, string | string[] | undefined>;

function toURLSearchParams(values: SearchParams): URLSearchParams {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "string") {
      searchParams.append(key, value);
    } else if (Array.isArray(value)) {
      for (const entry of value) {
        searchParams.append(key, entry);
      }
    }
  }
  return searchParams;
}

export default function ReviewerAssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-background p-6">
          <p className="text-sm font-medium text-muted">Loading assignments…</p>
        </main>
      }
    >
      <ReviewerAssignmentsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ReviewerAssignmentsContent({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requirePageRole(UserRole.REVIEWER);
  let query: ReviewerAssignmentListQuery = parseReviewerAssignmentListQuery(
    new URLSearchParams(),
  );
  let filterError: string | undefined;
  try {
    query = parseReviewerAssignmentListQuery(
      toURLSearchParams(await searchParams),
    );
  } catch (error) {
    if (!(error instanceof ReviewInputValidationError)) {
      throw error;
    }
    filterError = "Some filters are invalid, so the default view is shown.";
  }
  const { assignments, total, fundingRounds } =
    await reviewService.listReviewerAssignments(user.id, query);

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
        <ReviewerAssignmentControls
          filterError={filterError}
          fundingRounds={fundingRounds}
          query={query}
          total={total}
        />
        <ReviewerAssignmentList assignments={assignments} />
      </div>
    </DashboardShell>
  );
}
