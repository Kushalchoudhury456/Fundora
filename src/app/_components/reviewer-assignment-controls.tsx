import Link from "next/link";
import { ApplicationStatus } from "@/generated/prisma/enums";
import {
  ASSIGNMENT_SORT_DIRECTIONS,
  ASSIGNMENT_SORT_FIELDS,
  ASSIGNMENT_STATUS_FILTERS,
  isReviewApplicationId,
  type AssignmentSortDirection,
  type AssignmentSortField,
  type ReviewerAssignmentListQuery,
} from "@/lib/reviews/validation";
import { formatApplicationReference } from "@/lib/reviews/identity-masking";

const ASSIGNMENTS_PATH = "/reviewer/assignments";

const sortLabels: Record<AssignmentSortField, string> = {
  applicationReference: "Application reference",
  organizationName: "Organization name",
  dueDate: "Due date",
  assignedAt: "Assignment date",
  status: "Application status",
};
const directionLabels: Record<AssignmentSortDirection, string> = {
  asc: "Ascending",
  desc: "Descending",
};
const statusLabels: Record<(typeof ASSIGNMENT_STATUS_FILTERS)[number], string> = {
  [ApplicationStatus.ASSIGNED]: "Assigned",
  [ApplicationStatus.UNDER_REVIEW]: "Under review",
};

// Carries search, filters, sort and page size so every link keeps the current view.
export function reviewerAssignmentsHref(
  query: ReviewerAssignmentListQuery,
  page: number,
): string {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("pageSize", String(query.pageSize));
  params.set("sort", query.sort);
  params.set("direction", query.direction);
  if (query.search) {
    params.set(
      "search",
      isReviewApplicationId(query.search)
        ? formatApplicationReference(query.search)
        : query.search,
    );
  }
  if (query.fundingRoundId) {
    params.set("fundingRoundId", query.fundingRoundId);
  }
  if (query.status) {
    params.set("status", query.status);
  }
  return `${ASSIGNMENTS_PATH}?${params.toString()}`;
}

export function ReviewerAssignmentControls({
  query,
  fundingRounds,
  total,
  filterError,
}: {
  query: ReviewerAssignmentListQuery;
  fundingRounds: Array<{ id: string; name: string }>;
  total: number;
  filterError?: string;
}) {
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  const fieldClass =
    "w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10";
  const labelClass = "mb-1.5 block text-xs font-semibold text-muted";

  return (
    <div className="space-y-3">
      {filterError ? (
        <p className="rounded-lg bg-amber-100 px-4 py-3 text-sm text-amber-900" role="alert">
          {filterError}
        </p>
      ) : null}
      <form
        action={ASSIGNMENTS_PATH}
        className="surface-card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3"
        method="get"
      >
        <input name="pageSize" type="hidden" value={query.pageSize} />
        <div>
          <label className={labelClass} htmlFor="assignment-search">
            Search assignments
          </label>
          <input
            className={fieldClass}
            defaultValue={
              query.search && isReviewApplicationId(query.search)
                ? formatApplicationReference(query.search)
                : query.search
            }
            id="assignment-search"
            maxLength={100}
            name="search"
            type="search"
          />
          <p className="mt-1 text-xs leading-5 text-muted">
            Search by reference, organization, or contact email. Identity searches only match rounds without blind review; mixed blind-review results sort by application reference.
          </p>
        </div>
        <div>
          <label className={labelClass} htmlFor="assignment-round">
            Funding round
          </label>
          <select
            className={fieldClass}
            defaultValue={query.fundingRoundId ?? ""}
            id="assignment-round"
            name="fundingRoundId"
          >
            <option value="">All funding rounds</option>
            {fundingRounds.map((round) => (
              <option key={round.id} value={round.id}>
                {round.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="assignment-status">
            Application status
          </label>
          <select
            className={fieldClass}
            defaultValue={query.status ?? ""}
            id="assignment-status"
            name="status"
          >
            <option value="">All statuses</option>
            {ASSIGNMENT_STATUS_FILTERS.map((status) => (
              <option key={status} value={status}>
                {statusLabels[status]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="assignment-sort">
            Sort by
          </label>
          <select
            className={fieldClass}
            defaultValue={query.sort}
            id="assignment-sort"
            name="sort"
          >
            {ASSIGNMENT_SORT_FIELDS.map((field) => (
              <option key={field} value={field}>
                {sortLabels[field]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="assignment-direction">
            Order
          </label>
          <select
            className={fieldClass}
            defaultValue={query.direction}
            id="assignment-direction"
            name="direction"
          >
            {ASSIGNMENT_SORT_DIRECTIONS.map((direction) => (
              <option key={direction} value={direction}>
                {directionLabels[direction]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end gap-3">
          <button className="button-primary px-4 py-2.5 text-sm" type="submit">
            Apply
          </button>
          <Link
            className="text-sm font-semibold text-brand-primary underline-offset-4 hover:underline"
            href={`${ASSIGNMENTS_PATH}?pageSize=${query.pageSize}`}
          >
            Clear
          </Link>
        </div>
      </form>
      <nav
        aria-label="Assignment pagination"
        className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted"
      >
        <p>
          {total} {total === 1 ? "assignment" : "assignments"} · Page {query.page} of{" "}
          {totalPages}
        </p>
        <div className="flex gap-3">
          {query.page > 1 ? (
            <Link
              className="font-semibold text-brand-primary hover:underline"
              href={reviewerAssignmentsHref(query, query.page - 1)}
            >
              Previous
            </Link>
          ) : null}
          {query.page < totalPages ? (
            <Link
              className="font-semibold text-brand-primary hover:underline"
              href={reviewerAssignmentsHref(query, query.page + 1)}
            >
              Next
            </Link>
          ) : null}
        </div>
      </nav>
    </div>
  );
}
