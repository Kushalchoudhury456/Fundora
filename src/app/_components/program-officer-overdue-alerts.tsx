"use client";

import Link from "next/link";
import type { OverdueAssignmentAlert } from "@/lib/assignments/service";
import { formatApplicationDate } from "./grant-application-format";
import { useProgramOfficerOverdueAlerts } from "./program-officer-overdue-alerts-provider";

type ProgramOfficerOverdueAlertsViewProps = {
  alerts: OverdueAssignmentAlert[] | null;
  isLoading: boolean;
  loadError: string;
  dismissingId: string | null;
  actionError: string;
  actionStatus: string;
  onDismiss: (assignmentEpisodeId: string) => void;
  onRetry: () => void;
};

export function ProgramOfficerOverdueAlertsView({
  alerts,
  isLoading,
  loadError,
  dismissingId,
  actionError,
  actionStatus,
  onDismiss,
  onRetry,
}: ProgramOfficerOverdueAlertsViewProps) {
  return (
    <section
      aria-busy={isLoading}
      aria-labelledby="overdue-assignment-alerts-heading"
      className="surface-card space-y-4 p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <h2
            className="text-lg font-semibold"
            id="overdue-assignment-alerts-heading"
          >
            Overdue reviewer assignments
          </h2>
          <p className="mt-1 text-sm text-muted">
            Active assignments with due dates before today&apos;s UTC date.
          </p>
        </div>
        {alerts ? (
          <span
            aria-label={`${alerts.length} overdue ${alerts.length === 1 ? "alert" : "alerts"}`}
            className="rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-brand-primary"
          >
            {alerts.length} overdue
          </span>
        ) : null}
      </div>

      {isLoading && alerts === null ? (
        <p aria-live="polite" className="py-5 text-sm text-muted" role="status">
          Loading overdue alerts…
        </p>
      ) : null}

      {isLoading && alerts !== null ? (
        <p aria-live="polite" className="text-sm text-muted" role="status">
          Refreshing overdue alerts…
        </p>
      ) : null}

      {loadError ? (
        <div
          aria-live="assertive"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          role="alert"
        >
          <p>{loadError}</p>
          <button
            className="button-secondary mt-3 min-h-10 px-3"
            disabled={isLoading}
            onClick={onRetry}
            type="button"
          >
            {isLoading ? "Retrying…" : "Retry loading alerts"}
          </button>
        </div>
      ) : null}

      {alerts?.length === 0 ? (
        <p className="py-5 text-sm text-muted">
          There are no overdue reviewer assignments right now.
        </p>
      ) : null}

      {alerts && alerts.length > 0 ? (
        <ul className="divide-y divide-border">
          {alerts.map((alert) => (
            <li
              className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between"
              key={alert.assignmentEpisodeId}
            >
              <div className="min-w-0">
                <h3 className="font-semibold">
                  <Link
                    className="text-brand-primary underline-offset-4 hover:underline"
                    href={`/program-officer/applications/${encodeURIComponent(alert.applicationId)}`}
                  >
                    {alert.organizationName}
                  </Link>
                </h3>
                <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="inline text-muted">Reviewer: </dt>
                    <dd className="inline font-medium">{alert.reviewerName}</dd>
                  </div>
                  <div>
                    <dt className="inline text-muted">Due date: </dt>
                    <dd className="inline font-medium">
                      {formatApplicationDate(alert.dueDate)}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline text-muted">Due-date revision: </dt>
                    <dd className="inline font-medium">
                      {alert.dueDateRevision}
                    </dd>
                  </div>
                </dl>
              </div>
              <button
                aria-busy={dismissingId === alert.assignmentEpisodeId}
                className="button-secondary min-h-10 shrink-0 px-3"
                disabled={dismissingId !== null}
                onClick={() => onDismiss(alert.assignmentEpisodeId)}
                type="button"
              >
                {dismissingId === alert.assignmentEpisodeId
                  ? "Dismissing…"
                  : "Dismiss alert"}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {actionError ? (
        <p
          aria-live="assertive"
          className="text-sm text-rose-700"
          role="alert"
        >
          {actionError}
        </p>
      ) : null}
      {actionStatus ? (
        <p
          aria-live="polite"
          className="text-sm text-emerald-900"
          role="status"
        >
          {actionStatus}
        </p>
      ) : null}
    </section>
  );
}

export function ProgramOfficerOverdueAlerts() {
  const {
    alerts,
    isLoading,
    loadError,
    dismissingId,
    actionError,
    actionStatus,
    dismissAlert,
    refreshAlerts,
  } = useProgramOfficerOverdueAlerts();

  return (
    <div className="space-y-6">
      <section>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-primary">
          Program Officer workspace
        </p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          Overdue alerts
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          Review overdue assignments for applications you own. Alert eligibility
          is determined by the server.
        </p>
      </section>
      <ProgramOfficerOverdueAlertsView
        actionError={actionError}
        actionStatus={actionStatus}
        alerts={alerts}
        dismissingId={dismissingId}
        isLoading={isLoading}
        loadError={loadError}
        onDismiss={(assignmentEpisodeId) => void dismissAlert(assignmentEpisodeId)}
        onRetry={() => void refreshAlerts()}
      />
    </div>
  );
}
