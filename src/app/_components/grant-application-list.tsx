import Link from "next/link";
import type { ReactNode } from "react";
import { ApplicationStatus } from "@/generated/prisma/enums";
import type {
  ApplicationListResult,
  FundingRoundOption,
  GrantApplicationSummary,
} from "@/lib/grant-applications/service";
import type { ApplicationListQuery } from "@/lib/grant-applications/validation";
import {
  APPLICATION_SORT_FIELDS,
  type ApplicationSortField,
  type SortDirection,
} from "@/lib/grant-applications/validation";
import {
  formatApplicationDate,
} from "./grant-application-format";
import { CurrencyAmount } from "./currency-amount";

type GrantApplicationListProps = {
  result: ApplicationListResult;
  fundingRounds: FundingRoundOption[];
  currentProgramOfficer: { id: string; displayName: string };
  query: ApplicationListQuery;
  filterError?: string;
  bulkAssignmentPanel?: ReactNode;
  exportPanel?: ReactNode;
};

const sortLabels: Record<ApplicationSortField, string> = {
  createdAt: "Date created",
  submissionDate: "Submission date",
  amountRequested: "Amount requested (USD)",
  organizationName: "Organization",
  status: "Status",
};

const directionLabels: Record<SortDirection, string> = {
  asc: "Ascending",
  desc: "Descending",
};

const statusLabels: Record<ApplicationStatus, string> = {
  [ApplicationStatus.SUBMITTED]: "Submitted",
  [ApplicationStatus.ASSIGNED]: "Assigned",
  [ApplicationStatus.UNDER_REVIEW]: "Under review",
  [ApplicationStatus.DECIDED]: "Decided",
};

function listHref(
  query: ApplicationListQuery,
  page: number,
  view = query.view,
): string {
  const params = new URLSearchParams();
  params.set("view", view);
  params.set("page", String(page));
  params.set("pageSize", String(query.pageSize));
  params.set("sort", query.sort);
  params.set("direction", query.direction);
  if (query.search) {
    params.set("search", query.search);
  }
  if (query.fundingRoundId) {
    params.set("fundingRoundId", query.fundingRoundId);
  }
  if (query.status) {
    params.set("status", query.status);
  }
  if (query.programOfficerId) {
    params.set("programOfficerId", query.programOfficerId);
  }
  if (query.overdue) {
    params.set("overdue", "true");
  }
  return `/program-officer/applications?${params.toString()}`;
}

function ApplicationStatusBadge({
  status,
}: {
  status: ApplicationStatus;
}) {
  return (
    <span className="inline-flex rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-brand-primary">
      {statusLabels[status]}
    </span>
  );
}

function ApplicationLink({
  application,
}: {
  application: GrantApplicationSummary;
}) {
  return (
    <Link
      className="font-semibold text-brand-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
      href={`/program-officer/applications/${encodeURIComponent(application.id)}`}
    >
      {application.organizationName}
    </Link>
  );
}

function ApplicationCard({
  application,
}: {
  application: GrantApplicationSummary;
}) {
  return (
    <article className="surface-card space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <ApplicationLink application={application} />
          <p className="mt-1 break-all text-sm text-muted">
            {application.contactEmail}
          </p>
        </div>
        <ApplicationStatusBadge status={application.status} />
      </div>
      <dl className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <dt className="text-muted">Requested (USD)</dt>
          <dd className="mt-1 font-semibold">
            <CurrencyAmount amount={application.amountRequested} />
          </dd>
        </div>
        <div>
          <dt className="text-muted">Submitted</dt>
          <dd className="mt-1 font-medium">
            {formatApplicationDate(application.submissionDate)}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-muted">Funding round</dt>
          <dd className="mt-1 font-medium">{application.fundingRound.name}</dd>
        </div>
      </dl>
    </article>
  );
}

export function GrantApplicationList({
  result,
  fundingRounds,
  currentProgramOfficer,
  query,
  filterError,
  bulkAssignmentPanel,
  exportPanel,
}: GrantApplicationListProps) {
  const { pagination } = result;
  const hasApplications = result.applications.length > 0;
  const activeHref = listHref(query, 1, "active");
  const archivedHref = listHref(query, 1, "archived");

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold text-brand-primary">
            Program workspace
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Applications
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Manage your grant applications, keep details current, and archive
            records without losing their review history.
          </p>
        </div>
        <Link
          className="button-primary min-h-11 px-5"
          href="/program-officer/applications/new"
        >
          <span aria-hidden="true">+</span>
          New application
        </Link>
      </div>

      <nav
        aria-label="Application archive views"
        className="flex gap-2 border-b border-border"
      >
        <Link
          aria-current={query.view === "active" ? "page" : undefined}
          className={`border-b-2 px-3 py-3 text-sm font-semibold ${
            query.view === "active"
              ? "border-brand-primary text-brand-primary"
              : "border-transparent text-muted hover:text-foreground"
          }`}
          href={activeHref}
        >
          Active applications
        </Link>
        <Link
          aria-current={query.view === "archived" ? "page" : undefined}
          className={`border-b-2 px-3 py-3 text-sm font-semibold ${
            query.view === "archived"
              ? "border-brand-primary text-brand-primary"
              : "border-transparent text-muted hover:text-foreground"
          }`}
          href={archivedHref}
        >
          Archived applications
        </Link>
      </nav>

      <form
        action="/program-officer/applications"
        className="surface-card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3"
        method="get"
      >
        <input name="view" type="hidden" value={query.view} />
        <input name="pageSize" type="hidden" value={query.pageSize} />
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-muted" htmlFor="application-search">
            Search applications
          </label>
          <input
            className="w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10"
            defaultValue={query.search}
            id="application-search"
            maxLength={100}
            name="search"
            placeholder="Organization or contact email"
            type="search"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-muted" htmlFor="funding-round-filter">
            Funding round
          </label>
          <select
            className="w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10"
            defaultValue={query.fundingRoundId ?? ""}
            id="funding-round-filter"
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
          <label className="mb-1.5 block text-xs font-semibold text-muted" htmlFor="status-filter">
            Application status
          </label>
          <select
            className="w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10"
            defaultValue={query.status ?? ""}
            id="status-filter"
            name="status"
          >
            <option value="">All statuses</option>
            {Object.values(ApplicationStatus).map((status) => (
              <option key={status} value={status}>
                {statusLabels[status]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-muted" htmlFor="program-officer-filter">
            Owning Program Officer
          </label>
          <select
            className="w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10"
            defaultValue={query.programOfficerId ?? ""}
            id="program-officer-filter"
            name="programOfficerId"
          >
            <option value="">All visible officers</option>
            <option value={currentProgramOfficer.id}>
              {currentProgramOfficer.displayName}
            </option>
          </select>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-muted" htmlFor="overdue-filter">
            Overdue reviews
          </label>
          <select
            className="w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10"
            defaultValue={query.overdue ? "true" : ""}
            id="overdue-filter"
            name="overdue"
          >
            <option value="">Any review status</option>
            <option value="true">Has overdue reviews</option>
          </select>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-muted" htmlFor="sort-field">
            Sort by
          </label>
          <select
            className="w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10"
            defaultValue={query.sort}
            id="sort-field"
            name="sort"
          >
            {APPLICATION_SORT_FIELDS.map((field) => (
              <option key={field} value={field}>
                {sortLabels[field]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-muted" htmlFor="sort-direction">
            Order
          </label>
          <select
            className="w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10"
            defaultValue={query.direction}
            id="sort-direction"
            name="direction"
          >
            {Object.entries(directionLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <button className="button-primary self-end px-4 py-2.5 text-sm" type="submit">
          Apply filters
        </button>
        <Link
          className="button-secondary self-end px-4"
          href={listHref(
            {
              ...query,
              search: "",
              fundingRoundId: undefined,
              status: undefined,
              programOfficerId: undefined,
              overdue: false,
            },
            1,
          )}
        >
          Clear
        </Link>
      </form>

      {filterError ? (
        <p
          aria-live="assertive"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          role="alert"
        >
          {filterError} Showing the active applications without those filters.
        </p>
      ) : null}

      {query.view === "archived" ? null : bulkAssignmentPanel}

      {exportPanel}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          <span className="font-semibold text-foreground">{pagination.total}</span>{" "}
          {pagination.total === 1 ? "application" : "applications"} found
        </p>
        <p className="text-xs text-muted">
          {query.view === "archived"
            ? "Archived records remain available for reference and do not remove reviewer history."
            : "Only active applications are shown by default."}
        </p>
      </div>

      {hasApplications ? (
        <>
          <div className="space-y-3 md:hidden">
            {result.applications.map((application) => (
              <ApplicationCard application={application} key={application.id} />
            ))}
          </div>
          <div className="surface-card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <caption className="sr-only">
                  {query.view === "archived" ? "Archived" : "Active"} grant applications
                </caption>
                <thead className="bg-accent-soft/70 text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-5 py-4 font-semibold" scope="col">Organization</th>
                    <th className="px-5 py-4 font-semibold" scope="col">Funding round</th>
                    <th className="px-5 py-4 font-semibold" scope="col">Requested (USD)</th>
                    <th className="px-5 py-4 font-semibold" scope="col">Submitted</th>
                    <th className="px-5 py-4 font-semibold" scope="col">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {result.applications.map((application) => (
                    <tr className="hover:bg-background/70" key={application.id}>
                      <td className="px-5 py-4">
                        <ApplicationLink application={application} />
                        <p className="mt-1 max-w-64 truncate text-xs text-muted">
                          {application.contactEmail}
                        </p>
                      </td>
                      <td className="px-5 py-4">{application.fundingRound.name}</td>
                      <td className="whitespace-nowrap px-5 py-4 font-semibold">
                        <CurrencyAmount amount={application.amountRequested} />
                      </td>
                      <td className="whitespace-nowrap px-5 py-4">
                        {formatApplicationDate(application.submissionDate)}
                      </td>
                      <td className="px-5 py-4">
                        <ApplicationStatusBadge status={application.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {pagination.totalPages > 1 ? (
            <nav
              aria-label="Application pages"
              className="flex items-center justify-between gap-4"
            >
              <p className="text-sm text-muted">
                Page {pagination.page} of {pagination.totalPages}
              </p>
              <div className="flex gap-2">
                {pagination.page > 1 ? (
                  <Link
                    className="button-secondary px-4"
                    href={listHref(query, pagination.page - 1)}
                  >
                    Previous
                  </Link>
                ) : null}
                {pagination.page < pagination.totalPages ? (
                  <Link
                    className="button-secondary px-4"
                    href={listHref(query, pagination.page + 1)}
                  >
                    Next
                  </Link>
                ) : null}
              </div>
            </nav>
          ) : null}
        </>
      ) : (
        <section className="surface-card px-6 py-12 text-center">
          <p className="text-base font-semibold">
            {query.search ||
            query.status ||
            query.fundingRoundId ||
            query.programOfficerId ||
            query.overdue
              ? "No applications match these filters."
              : query.view === "archived"
                ? "No archived applications."
                : "No active applications yet."}
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
            {query.view === "active"
              ? "Create an application to begin tracking a grant request."
              : "Applications you archive will remain here and can be restored at any time."}
          </p>
          {query.view === "active" ? (
            <Link
              className="button-primary mt-5 min-h-11 px-5"
              href="/program-officer/applications/new"
            >
              Create an application
            </Link>
          ) : null}
        </section>
      )}
    </div>
  );
}
