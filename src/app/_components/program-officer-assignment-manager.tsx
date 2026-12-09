"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import type { AssignmentRecord } from "@/lib/assignments/service";
import { formatApplicationDate } from "./grant-application-format";
import { notifyOverdueAlertsChanged } from "./overdue-assignment-alerts-client";

export type AssignmentReviewerOption = {
  id: string;
  displayName: string;
  activeAssignmentCount: number;
};

type ProgramOfficerAssignmentManagerProps = {
  applicationId: string;
  archived: boolean;
  reviewers: AssignmentReviewerOption[];
  maxActiveAssignments: number;
  minimumDueDate: string;
};

type AssignmentHistoryViewProps = {
  assignments: AssignmentRecord[] | null;
  isLoading: boolean;
  loadError: string;
  archived: boolean;
  mutationKey: string | null;
  fieldErrors: Record<string, string>;
  onReload: () => void;
  onUpdateDueDate: (
    event: FormEvent<HTMLFormElement>,
    assignmentId: string,
  ) => void;
  onRemove: (assignment: AssignmentRecord) => void;
};

type AssignmentCreationFormProps = {
  archived: boolean;
  reviewers: AssignmentReviewerOption[];
  maxActiveAssignments: number;
  minimumDueDate: string;
  mutationKey: string | null;
  fieldErrors: Record<string, string>;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

type AssignmentActionFeedbackProps = {
  error: string;
  help: string;
  status: string;
};

type AssignmentStatus = "Active" | "Completed" | "Removed";

type AssignmentMutationBody =
  | { reviewerId: string; dueDate: string }
  | { dueDate: string }
  | Record<string, never>;

// Removal sends an explicit empty JSON object; the episode ID stays in the URL path.
export function buildAssignmentMutationInit(
  method: "POST" | "PATCH" | "DELETE",
  body: AssignmentMutationBody,
): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAssignmentRecord(value: unknown): value is AssignmentRecord {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.applicationId === "string" &&
    typeof value.reviewerId === "string" &&
    typeof value.reviewerName === "string" &&
    typeof value.assignedById === "string" &&
    typeof value.dueDate === "string" &&
    typeof value.dueDateRevision === "number" &&
    typeof value.assignedAt === "string" &&
    (typeof value.removedAt === "string" || value.removedAt === null) &&
    (typeof value.completedAt === "string" || value.completedAt === null)
  );
}

function getAssignmentStatus(assignment: AssignmentRecord): AssignmentStatus {
  if (assignment.removedAt !== null) {
    return "Removed";
  }
  if (assignment.completedAt !== null) {
    return "Completed";
  }
  return "Active";
}

function getErrorMessage(value: unknown): string {
  if (isRecord(value) && typeof value.error === "string") {
    return value.error;
  }
  return "The assignment request could not be completed. Please try again.";
}

function getFieldErrors(value: unknown): Record<string, string> {
  if (!isRecord(value) || !isRecord(value.fields)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value.fields).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

async function fetchAssignmentHistory(
  path: string,
): Promise<{ assignments: AssignmentRecord[] | null; error: string }> {
  try {
    const response = await fetch(path, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      return { assignments: null, error: getErrorMessage(payload) };
    }
    if (
      !isRecord(payload) ||
      !Array.isArray(payload.assignments) ||
      !payload.assignments.every(isAssignmentRecord)
    ) {
      return {
        assignments: null,
        error: "The assignment history response was invalid.",
      };
    }
    return { assignments: payload.assignments, error: "" };
  } catch {
    return {
      assignments: null,
      error: "We couldn't connect. Check your connection and try again.",
    };
  }
}

function getConflictHelp(action: "create" | "update" | "remove"): string {
  switch (action) {
    case "create":
      return "The server checks application status, duplicate assignments, conflicts of interest, reviewer status, and the five-active-assignment limit. Confirm those conditions and try again.";
    case "update":
      return "The server may have found that this application is archived or this assignment is no longer active.";
    case "remove":
      return "The server may have found that this assignment was already removed or completed.";
  }
}

export function AssignmentHistoryView({
  assignments,
  isLoading,
  loadError,
  archived,
  mutationKey,
  fieldErrors,
  onReload,
  onUpdateDueDate,
  onRemove,
}: AssignmentHistoryViewProps) {
  if (assignments === null) {
    if (isLoading) {
      return (
        <p aria-live="polite" className="py-5 text-sm text-muted" role="status">
          Loading assignment history…
        </p>
      );
    }

    return (
      <div className="space-y-3 py-5">
        <p className="text-sm text-rose-700" role="alert">
          {loadError || "Assignment history could not be loaded."}
        </p>
        <button
          className="button-secondary min-h-11 px-4"
          onClick={onReload}
          type="button"
        >
          Retry loading history
        </button>
      </div>
    );
  }

  if (assignments.length === 0) {
    return (
      <>
        {loadError ? (
          <div className="space-y-2 py-4">
            <p className="text-sm text-rose-700" role="alert">
              {loadError}
            </p>
            <button
              className="button-secondary min-h-11 px-4"
              onClick={onReload}
              type="button"
            >
              Retry loading history
            </button>
          </div>
        ) : null}
        <p className="py-5 text-sm text-muted">
          No assignment episodes have been created for this application.
        </p>
      </>
    );
  }

  return (
    <>
      {loadError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <p className="text-sm text-rose-700" role="alert">
            {loadError}
          </p>
          <button
            className="button-secondary min-h-11 px-4"
            onClick={onReload}
            type="button"
          >
            Retry loading history
          </button>
        </div>
      ) : null}
      <div className="divide-y divide-border">
        {assignments.map((assignment) => {
          const status = getAssignmentStatus(assignment);
          const isActive = status === "Active";
          const dueDateError = fieldErrors[`${assignment.id}.dueDate`];

          return (
            <article className="py-5 last:pb-0" key={assignment.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h4 className="break-words font-semibold">
                  {assignment.reviewerName}
                </h4>
                <p className="mt-1 text-xs text-muted">
                  Assigned {formatApplicationDate(assignment.assignedAt)}
                </p>
              </div>
              <span
                className={
                  status === "Active"
                    ? "rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-brand-primary"
                    : status === "Completed"
                      ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-900"
                      : "rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"
                }
              >
                {status}
              </span>
            </div>

            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Due date
                </dt>
                <dd className="mt-1 text-sm font-medium">
                  {formatApplicationDate(assignment.dueDate)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Due-date revision
                </dt>
                <dd className="mt-1 text-sm font-medium">
                  {assignment.dueDateRevision}
                </dd>
              </div>
              {assignment.completedAt ? (
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Completed
                  </dt>
                  <dd className="mt-1 text-sm font-medium">
                    {formatApplicationDate(assignment.completedAt)}
                  </dd>
                </div>
              ) : null}
              {assignment.removedAt ? (
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Removed
                  </dt>
                  <dd className="mt-1 text-sm font-medium">
                    {formatApplicationDate(assignment.removedAt)}
                  </dd>
                </div>
              ) : null}
            </dl>

            {isActive && !archived ? (
              <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-end">
                <form
                  className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-end"
                  onSubmit={(event) =>
                    onUpdateDueDate(event, assignment.id)
                  }
                >
                  <div className="min-w-0 flex-1">
                    <label
                      className="mb-1.5 block text-sm font-semibold"
                      htmlFor={`assignment-due-date-${assignment.id}`}
                    >
                      Change due date
                    </label>
                    <input
                      aria-describedby={
                        dueDateError
                          ? `assignment-due-date-error-${assignment.id}`
                          : undefined
                      }
                      aria-invalid={Boolean(dueDateError)}
                      className="w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm"
                      defaultValue={assignment.dueDate}
                      id={`assignment-due-date-${assignment.id}`}
                      key={`${assignment.id}-${assignment.dueDateRevision}`}
                      name="dueDate"
                      required
                      type="date"
                    />
                    {dueDateError ? (
                      <p
                        className="mt-1 text-sm text-rose-700"
                        id={`assignment-due-date-error-${assignment.id}`}
                      >
                        {dueDateError}
                      </p>
                    ) : null}
                  </div>
                  <button
                    aria-busy={mutationKey === assignment.id}
                    className="button-secondary min-h-11 px-4"
                    disabled={mutationKey !== null}
                    type="submit"
                  >
                    {mutationKey === assignment.id
                      ? "Saving…"
                      : "Update due date"}
                  </button>
                </form>
                <button
                  aria-busy={mutationKey === `remove:${assignment.id}`}
                  aria-label={`Remove assignment for ${assignment.reviewerName}`}
                  className="button-secondary min-h-11 px-4 text-rose-800"
                  disabled={mutationKey !== null}
                  onClick={() => onRemove(assignment)}
                  type="button"
                >
                  {mutationKey === `remove:${assignment.id}`
                    ? "Removing…"
                    : "Remove assignment"}
                </button>
              </div>
            ) : null}
            </article>
          );
        })}
      </div>
    </>
  );
}

export function AssignmentCreationForm({
  archived,
  reviewers,
  maxActiveAssignments,
  minimumDueDate,
  mutationKey,
  fieldErrors,
  onSubmit,
}: AssignmentCreationFormProps) {
  const reviewerCapacityAvailable = reviewers.some(
    (reviewer) => reviewer.activeAssignmentCount < maxActiveAssignments,
  );

  if (archived) {
    return (
      <p
        className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        role="status"
      >
        Assignment management is unavailable while this application is
        archived.
      </p>
    );
  }

  return (
    <form
      className="space-y-3"
      onSubmit={onSubmit}
    >
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(12rem,0.65fr)_auto] lg:items-end">
        <div className="min-w-0">
          <label
            className="mb-1.5 block text-sm font-semibold"
            htmlFor="assignment-reviewer"
          >
            Reviewer
          </label>
          <select
            aria-describedby={
              fieldErrors.reviewerId
                ? "assignment-reviewer-error"
                : "assignment-reviewer-help"
            }
            aria-invalid={Boolean(fieldErrors.reviewerId)}
            className="w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm"
            disabled={!reviewerCapacityAvailable || mutationKey !== null}
            id="assignment-reviewer"
            name="reviewerId"
            required
          >
            <option value="">Select a reviewer</option>
            {reviewers.map((reviewer) => {
              const atCapacity =
                reviewer.activeAssignmentCount >= maxActiveAssignments;
              return (
                <option
                  disabled={atCapacity}
                  key={reviewer.id}
                  value={reviewer.id}
                >
                  {reviewer.displayName} — {reviewer.activeAssignmentCount}/
                  {maxActiveAssignments} active
                  {atCapacity ? " (at capacity)" : ""}
                </option>
              );
            })}
          </select>
        </div>

        <div className="min-w-0">
          <label
            className="mb-1.5 block text-sm font-semibold"
            htmlFor="assignment-due-date"
          >
            Due date
          </label>
          <input
            aria-describedby={
              fieldErrors.dueDate ? "assignment-due-date-error" : undefined
            }
            aria-invalid={Boolean(fieldErrors.dueDate)}
            className="w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm"
            id="assignment-due-date"
            min={minimumDueDate}
            name="dueDate"
            required
            type="date"
          />
        </div>

        <button
          aria-busy={mutationKey === "create"}
          className="button-primary min-h-11 w-full px-4 sm:col-span-2 lg:col-span-1 lg:w-auto"
          disabled={
            !reviewerCapacityAvailable ||
            mutationKey !== null ||
            reviewers.length === 0
          }
          type="submit"
        >
          {mutationKey === "create" ? "Assigning…" : "Create assignment"}
        </button>
      </div>

      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(12rem,0.65fr)_auto]">
        <div className="min-w-0">
          {fieldErrors.reviewerId ? (
            <p
              className="text-sm text-rose-700"
              id="assignment-reviewer-error"
            >
              {fieldErrors.reviewerId}
            </p>
          ) : null}
          {reviewers.length === 0 ? (
            <p className="text-sm text-amber-800" role="status">
              No active reviewer accounts are available.
            </p>
          ) : null}
          {reviewers.length > 0 && !reviewerCapacityAvailable ? (
            <p className="text-sm text-amber-800" role="status">
              All listed reviewers are currently at the active-assignment limit.
              Refresh the page if capacity has changed.
            </p>
          ) : null}
          <p
            className="mt-1.5 text-xs text-muted"
            id="assignment-reviewer-help"
          >
            Only active reviewer accounts are listed. COI and other eligibility
            checks remain server-enforced.
          </p>
        </div>
        <div className="min-w-0">
          {fieldErrors.dueDate ? (
            <p
              className="text-sm text-rose-700"
              id="assignment-due-date-error"
            >
              {fieldErrors.dueDate}
            </p>
          ) : null}
        </div>
      </div>
    </form>
  );
}

export function AssignmentActionFeedback({
  error,
  help,
  status,
}: AssignmentActionFeedbackProps) {
  return (
    <>
      {error ? (
        <div
          aria-live="assertive"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          role="alert"
        >
          <p>{error}</p>
          {help ? <p className="mt-1">{help}</p> : null}
        </div>
      ) : null}
      {status ? (
        <p
          aria-live="polite"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          role="status"
        >
          {status}
        </p>
      ) : null}
    </>
  );
}

export function ProgramOfficerAssignmentManager({
  applicationId,
  archived,
  reviewers,
  maxActiveAssignments,
  minimumDueDate,
}: ProgramOfficerAssignmentManagerProps) {
  const router = useRouter();
  const [assignments, setAssignments] = useState<AssignmentRecord[] | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [mutationKey, setMutationKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [actionHelp, setActionHelp] = useState("");
  const [actionStatus, setActionStatus] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const assignmentsPath = `/api/applications/${encodeURIComponent(applicationId)}/assignments`;

  const refreshAssignments = useCallback(async () => {
    setIsLoading(true);
    setLoadError("");
    const result = await fetchAssignmentHistory(assignmentsPath);
    if (result.assignments) {
      setAssignments(result.assignments);
    } else {
      setLoadError(result.error);
    }
    setIsLoading(false);
    return result.assignments !== null;
  }, [assignmentsPath]);

  useEffect(() => {
    let cancelled = false;
    void fetchAssignmentHistory(assignmentsPath).then((result) => {
      if (cancelled) {
        return;
      }
      if (result.assignments) {
        setAssignments(result.assignments);
      } else {
        setLoadError(result.error);
      }
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [assignmentsPath]);

  async function submitMutation({
    path,
    method,
    body,
    key,
    action,
    successMessage,
    fieldPrefix,
  }: {
    path: string;
    method: "POST" | "PATCH" | "DELETE";
    body: AssignmentMutationBody;
    key: string;
    action: "create" | "update" | "remove";
    successMessage: string;
    fieldPrefix?: string;
  }): Promise<boolean> {
    setMutationKey(key);
    setActionError("");
    setActionHelp("");
    setActionStatus("");
    setFieldErrors({});

    try {
      const response = await fetch(
        path,
        buildAssignmentMutationInit(method, body),
      );
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setActionError(getErrorMessage(payload));
        setFieldErrors(
          Object.fromEntries(
            Object.entries(getFieldErrors(payload)).map(([field, message]) => [
              fieldPrefix ? `${fieldPrefix}.${field}` : field,
              message,
            ]),
          ),
        );
        if (response.status === 409) {
          setActionHelp(getConflictHelp(action));
        }
        return false;
      }
      if (!isRecord(payload) || !isAssignmentRecord(payload.assignment)) {
        setActionError(
          "The server response could not be verified. Reload the assignment history before continuing.",
        );
        return false;
      }

      const refreshed = await refreshAssignments();
      setActionStatus(
        refreshed
          ? successMessage
          : `${successMessage} The assignment history could not be refreshed; use Retry loading history.`,
      );
      notifyOverdueAlertsChanged();
      router.refresh();
      return true;
    } catch {
      setActionError("We couldn't connect. Check your connection and try again.");
      return false;
    } finally {
      setMutationKey(null);
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const reviewerId = String(formData.get("reviewerId") ?? "");
    const dueDate = String(formData.get("dueDate") ?? "");
    const currentUtcDate = new Date().toISOString().slice(0, 10);
    if (dueDate <= currentUtcDate) {
      setActionError("Choose a due date strictly in the future.");
      setFieldErrors({ dueDate: "Choose a due date strictly in the future." });
      return;
    }

    const form = event.currentTarget;
    const created = await submitMutation({
      path: assignmentsPath,
      method: "POST",
      body: { reviewerId, dueDate },
      key: "create",
      action: "create",
      successMessage: "Reviewer assignment created.",
    });
    if (created) {
      form.reset();
    }
  }

  async function handleUpdateDueDate(
    event: FormEvent<HTMLFormElement>,
    assignmentId: string,
  ) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const dueDate = String(formData.get("dueDate") ?? "");

    await submitMutation({
      path: `${assignmentsPath}/${encodeURIComponent(assignmentId)}`,
      method: "PATCH",
      body: { dueDate },
      key: assignmentId,
      action: "update",
      successMessage: "Assignment due date updated.",
      fieldPrefix: assignmentId,
    });
  }

  async function handleRemove(assignment: AssignmentRecord) {
    if (
      !window.confirm(
        `Remove ${assignment.reviewerName} from this application? The assignment history will be preserved.`,
      )
    ) {
      return;
    }

    await submitMutation({
      path: `${assignmentsPath}/${encodeURIComponent(assignment.id)}`,
      method: "DELETE",
      body: {},
      key: `remove:${assignment.id}`,
      action: "remove",
      successMessage: "Reviewer assignment removed.",
    });
  }

  return (
    <section
      aria-labelledby="assignment-management-heading"
      className="surface-card space-y-5 p-5 sm:p-8"
    >
      <div className="border-b border-border pb-4">
        <h3
          className="text-lg font-semibold"
          id="assignment-management-heading"
        >
          Reviewer assignments
        </h3>
        <p className="mt-1 text-sm leading-6 text-muted">
          The limit is {maxActiveAssignments} active assignments per reviewer.
          Counts below are advisory; the server rechecks capacity, application
          status, duplicate assignments, and conflicts of interest when you
          submit.
        </p>
      </div>

      <AssignmentCreationForm
        archived={archived}
        fieldErrors={fieldErrors}
        maxActiveAssignments={maxActiveAssignments}
        mutationKey={mutationKey}
        onSubmit={handleCreate}
        reviewers={reviewers}
        minimumDueDate={minimumDueDate}
      />
      <AssignmentActionFeedback
        error={actionError}
        help={actionHelp}
        status={actionStatus}
      />

      <div>
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-3">
          <div>
            <h4 className="font-semibold">Assignment history</h4>
            <p className="mt-1 text-sm text-muted">
              Active, completed, and removed assignment episodes.
            </p>
          </div>
          {isLoading && assignments !== null ? (
            <span aria-live="polite" className="text-xs text-muted" role="status">
              Refreshing…
            </span>
          ) : null}
        </div>
        <AssignmentHistoryView
          archived={archived}
          assignments={assignments}
          fieldErrors={fieldErrors}
          isLoading={isLoading}
          loadError={loadError}
          mutationKey={mutationKey}
          onReload={() => void refreshAssignments()}
          onRemove={(assignment) => void handleRemove(assignment)}
          onUpdateDueDate={(event, assignmentId) =>
            void handleUpdateDueDate(event, assignmentId)
          }
        />
      </div>
    </section>
  );
}
