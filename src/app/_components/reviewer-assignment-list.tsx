import Link from "next/link";
import { formatApplicationDate } from "./grant-application-format";
import type { ReviewerAssignment } from "@/lib/reviews/service";

export function ReviewerAssignmentList({
  assignments,
}: {
  assignments: ReviewerAssignment[];
}) {
  if (assignments.length === 0) {
    return (
      <section className="surface-card p-6 sm:p-8">
        <h2 className="text-lg font-semibold">No active assignments</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          Applications assigned to you will appear here.
        </p>
      </section>
    );
  }

  return (
    <>
      <div className="space-y-3 md:hidden">
        {assignments.map((assignment) => (
          <article className="surface-card p-5" key={assignment.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="break-words font-semibold">
                  {assignment.application.organizationName ??
                    assignment.application.reference}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {assignment.application.organizationName
                    ? assignment.application.reference
                    : assignment.application.fundingRound.name}
                </p>
              </div>
              {assignment.application.archivedAt ? (
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                  Archived
                </span>
              ) : null}
            </div>
            <p className="mt-4 text-sm text-muted">
              Due {formatApplicationDate(assignment.dueDate)}
              <span aria-hidden="true"> · </span>
              {assignment.review ? "Draft saved" : "Not started"}
            </p>
            <Link
              className="button-primary mt-4 min-h-11 w-full px-4"
              href={`/reviewer/assignments/${encodeURIComponent(assignment.applicationId)}`}
            >
              Open review
            </Link>
          </article>
        ))}
      </div>

      <div className="surface-card hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="border-b border-border bg-surface-muted text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-5 py-4 font-semibold" scope="col">
                  Application
                </th>
                <th className="px-5 py-4 font-semibold" scope="col">
                  Funding round
                </th>
                <th className="px-5 py-4 font-semibold" scope="col">
                  Due date
                </th>
                <th className="px-5 py-4 font-semibold" scope="col">
                  Review
                </th>
                <th className="px-5 py-4 font-semibold" scope="col">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {assignments.map((assignment) => (
                <tr key={assignment.id}>
                  <th className="px-5 py-4 font-semibold" scope="row">
                    <span className="block">
                      {assignment.application.organizationName ??
                        assignment.application.reference}
                    </span>
                    {assignment.application.organizationName ? (
                      <span className="mt-1 block text-xs font-normal text-muted">
                        {assignment.application.reference}
                      </span>
                    ) : null}
                    {assignment.application.archivedAt ? (
                      <span className="mt-1 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                        Archived
                      </span>
                    ) : null}
                  </th>
                  <td className="px-5 py-4 text-muted">
                    {assignment.application.fundingRound.name}
                  </td>
                  <td className="px-5 py-4 text-muted">
                    {formatApplicationDate(assignment.dueDate)}
                  </td>
                  <td className="px-5 py-4 text-muted">
                    {assignment.review ? "Draft saved" : "Not started"}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Link
                      className="font-semibold text-brand-primary underline-offset-4 hover:underline"
                      href={`/reviewer/assignments/${encodeURIComponent(assignment.applicationId)}`}
                    >
                      Open review
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
