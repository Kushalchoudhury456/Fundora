"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import type {
  BulkAssignmentPairResult,
  BulkAssignmentResult,
  BulkRefusalReason,
} from "@/lib/assignments/bulk-service";
import { MAX_BULK_ASSIGNMENT_REVIEWERS } from "@/lib/assignments/bulk-validation";
import type { FundingRoundOption } from "@/lib/grant-applications/service";
import {
  AssignmentActionFeedback,
  type AssignmentReviewerOption,
} from "./program-officer-assignment-manager";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const GENERIC_ERROR =
  "The bulk assignment request could not be completed. Please try again.";
const NETWORK_ERROR =
  "We couldn't connect. Check your connection and try again.";

const refusalLabels: Record<BulkRefusalReason, string> = {
  conflict: "Conflict of interest",
  duplicate: "Already actively assigned",
  capacity: "Reviewer is at the active-assignment limit",
  reviewer_ineligible: "Reviewer is not eligible",
  already_reviewed: "Reviewer already completed a review",
  not_assignable: "Application can't be assigned in its current status",
  application_not_found: "Application is no longer available",
  unexpected_error: "Unexpected error; this pair was not assigned",
};

function isBulkRefusalReason(value: string): value is BulkRefusalReason {
  return Object.hasOwn(refusalLabels, value);
}

export type BulkAssignmentFormValues = {
  fundingRoundId: string;
  reviewerIds: string[];
  dueDate: string;
};

export type BulkAssignmentSubmitOutcome =
  | { kind: "success"; result: BulkAssignmentResult }
  | { kind: "error"; message: string; fields: Record<string, string> };

type ProgramOfficerBulkAssignmentPanelProps = {
  fundingRounds: FundingRoundOption[];
  reviewers: AssignmentReviewerOption[];
  maxActiveAssignments: number;
  minimumDueDate: string;
};

type BulkAssignmentPanelViewProps = ProgramOfficerBulkAssignmentPanelProps & {
  values: BulkAssignmentFormValues;
  isSubmitting: boolean;
  fieldErrors: Record<string, string>;
  error: string;
  result: BulkAssignmentResult | null;
  onFundingRoundChange: (value: string) => void;
  onToggleReviewer: (reviewerId: string) => void;
  onDueDateChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPairResult(value: unknown): value is BulkAssignmentPairResult {
  if (
    !isRecord(value) ||
    typeof value.applicationId !== "string" ||
    typeof value.reviewerId !== "string"
  ) {
    return false;
  }
  if (value.outcome === "assigned") {
    return typeof value.assignmentId === "string";
  }
  return (
    value.outcome === "refused" &&
    typeof value.reason === "string" &&
    isBulkRefusalReason(value.reason)
  );
}

function isBulkResult(value: unknown): value is BulkAssignmentResult {
  return (
    isRecord(value) &&
    typeof value.fundingRoundId === "string" &&
    typeof value.applicationCount === "number" &&
    Array.isArray(value.results) &&
    value.results.every(isPairResult) &&
    isRecord(value.summary) &&
    typeof value.summary.assigned === "number" &&
    typeof value.summary.refused === "number"
  );
}

function getErrorMessage(value: unknown): string {
  if (isRecord(value) && typeof value.error === "string") {
    return value.error;
  }
  return GENERIC_ERROR;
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

export function toggleReviewerSelection(
  selected: string[],
  reviewerId: string,
): string[] {
  if (selected.includes(reviewerId)) {
    return selected.filter((id) => id !== reviewerId);
  }
  if (selected.length >= MAX_BULK_ASSIGNMENT_REVIEWERS) {
    return selected;
  }
  return [...selected, reviewerId];
}

export function validateBulkAssignmentForm(
  values: BulkAssignmentFormValues,
  context: {
    fundingRounds: FundingRoundOption[];
    reviewers: AssignmentReviewerOption[];
    maxActiveAssignments: number;
    minimumDueDate: string;
  },
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!context.fundingRounds.some((round) => round.id === values.fundingRoundId)) {
    errors.fundingRoundId = "Select a funding round.";
  }
  const eligibleIds = new Set(
    context.reviewers
      .filter(
        (reviewer) =>
          reviewer.activeAssignmentCount < context.maxActiveAssignments,
      )
      .map((reviewer) => reviewer.id),
  );
  if (values.reviewerIds.length === 0) {
    errors.reviewerIds = "Select at least one reviewer.";
  } else if (values.reviewerIds.length > MAX_BULK_ASSIGNMENT_REVIEWERS) {
    errors.reviewerIds = `Select no more than ${MAX_BULK_ASSIGNMENT_REVIEWERS} reviewers.`;
  } else if (!values.reviewerIds.every((id) => eligibleIds.has(id))) {
    errors.reviewerIds = "Select only reviewers who are below the limit.";
  }
  if (
    !DATE_PATTERN.test(values.dueDate) ||
    values.dueDate < context.minimumDueDate
  ) {
    errors.dueDate = `Choose a due date on or after ${context.minimumDueDate}.`;
  }
  return errors;
}

export async function submitBulkAssignment(
  values: BulkAssignmentFormValues,
  fetchImpl: typeof fetch = fetch,
): Promise<BulkAssignmentSubmitOutcome> {
  try {
    const response = await fetchImpl("/api/applications/bulk-assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fundingRoundId: values.fundingRoundId,
        reviewerIds: values.reviewerIds,
        dueDate: values.dueDate,
      }),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      return {
        kind: "error",
        message: getErrorMessage(payload),
        fields: getFieldErrors(payload),
      };
    }
    if (!isRecord(payload) || !isBulkResult(payload.result)) {
      return {
        kind: "error",
        message: "The bulk assignment response was invalid.",
        fields: {},
      };
    }
    return { kind: "success", result: payload.result };
  } catch {
    return { kind: "error", message: NETWORK_ERROR, fields: {} };
  }
}

function shortId(id: string): string {
  return id.slice(0, 8);
}

export function BulkAssignmentResultView({
  result,
  reviewers,
}: {
  result: BulkAssignmentResult;
  reviewers: AssignmentReviewerOption[];
}) {
  const names = new Map(
    reviewers.map((reviewer) => [reviewer.id, reviewer.displayName]),
  );
  const refusals = result.results.filter(
    (entry): entry is Extract<BulkAssignmentPairResult, { outcome: "refused" }> =>
      entry.outcome === "refused",
  );

  return (
    <section
      aria-label="Bulk assignment results"
      className="space-y-3"
      role="status"
    >
      <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
        {result.applicationCount === 0
          ? "No eligible applications were found in this funding round. No assignments were made."
          : `Processed ${result.applicationCount} ${
              result.applicationCount === 1 ? "application" : "applications"
            }: ${result.summary.assigned} assigned, ${result.summary.refused} refused.`}
      </p>
      {refusals.length > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p className="font-semibold">Refused assignments</p>
          <ul className="mt-2 space-y-1">
            {refusals.map((entry) => (
              <li key={`${entry.applicationId}:${entry.reviewerId}`}>
                Application {shortId(entry.applicationId)} /{" "}
                {names.get(entry.reviewerId) ??
                  `reviewer ${shortId(entry.reviewerId)}`}
                : {refusalLabels[entry.reason]}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

export function BulkAssignmentPanelView({
  fundingRounds,
  reviewers,
  maxActiveAssignments,
  minimumDueDate,
  values,
  isSubmitting,
  fieldErrors,
  error,
  result,
  onFundingRoundChange,
  onToggleReviewer,
  onDueDateChange,
  onSubmit,
}: BulkAssignmentPanelViewProps) {
  const selectionFull =
    values.reviewerIds.length >= MAX_BULK_ASSIGNMENT_REVIEWERS;
  const formErrors = validateBulkAssignmentForm(values, {
    fundingRounds,
    reviewers,
    maxActiveAssignments,
    minimumDueDate,
  });
  const canSubmit = Object.keys(formErrors).length === 0 && !isSubmitting;

  return (
    <section
      aria-labelledby="bulk-assignment-heading"
      className="surface-card space-y-4 p-5"
    >
      <div>
        <h2 className="text-lg font-semibold" id="bulk-assignment-heading">
          Bulk reviewer assignment
        </h2>
        <p className="mt-1 text-sm text-muted">
          Assign up to {MAX_BULK_ASSIGNMENT_REVIEWERS} reviewers to every
          eligible application you own in one funding round. This ignores the
          filters, sorting and page below. Conflicts, duplicates and reviewer
          limits are checked by the server for each application.
        </p>
      </div>

      <form className="space-y-4" onSubmit={onSubmit}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label
              className="mb-1.5 block text-sm font-semibold"
              htmlFor="bulk-funding-round"
            >
              Funding round
            </label>
            <select
              aria-describedby={
                fieldErrors.fundingRoundId
                  ? "bulk-funding-round-error"
                  : undefined
              }
              aria-invalid={Boolean(fieldErrors.fundingRoundId)}
              className="w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm"
              disabled={isSubmitting}
              id="bulk-funding-round"
              name="fundingRoundId"
              onChange={(event) => onFundingRoundChange(event.target.value)}
              required
              value={values.fundingRoundId}
            >
              <option value="">Select a funding round</option>
              {fundingRounds.map((round) => (
                <option key={round.id} value={round.id}>
                  {round.name}
                </option>
              ))}
            </select>
            {fieldErrors.fundingRoundId ? (
              <p
                className="mt-1.5 text-sm text-rose-700"
                id="bulk-funding-round-error"
              >
                {fieldErrors.fundingRoundId}
              </p>
            ) : null}
          </div>

          <div>
            <label
              className="mb-1.5 block text-sm font-semibold"
              htmlFor="bulk-due-date"
            >
              Due date
            </label>
            <input
              aria-describedby={
                fieldErrors.dueDate ? "bulk-due-date-error" : undefined
              }
              aria-invalid={Boolean(fieldErrors.dueDate)}
              className="w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm"
              disabled={isSubmitting}
              id="bulk-due-date"
              min={minimumDueDate}
              name="dueDate"
              onChange={(event) => onDueDateChange(event.target.value)}
              required
              type="date"
              value={values.dueDate}
            />
            {fieldErrors.dueDate ? (
              <p
                className="mt-1.5 text-sm text-rose-700"
                id="bulk-due-date-error"
              >
                {fieldErrors.dueDate}
              </p>
            ) : null}
          </div>
        </div>

        <fieldset
          aria-describedby={
            fieldErrors.reviewerIds
              ? "bulk-reviewers-error"
              : "bulk-reviewers-help"
          }
          className="space-y-2"
          disabled={isSubmitting}
        >
          <legend className="mb-1.5 text-sm font-semibold">
            Reviewers ({values.reviewerIds.length}/
            {MAX_BULK_ASSIGNMENT_REVIEWERS} selected)
          </legend>
          {reviewers.length === 0 ? (
            <p className="text-sm text-amber-800" role="status">
              No active reviewer accounts are available.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {reviewers.map((reviewer) => {
                const checked = values.reviewerIds.includes(reviewer.id);
                const atCapacity =
                  reviewer.activeAssignmentCount >= maxActiveAssignments;
                const inputId = `bulk-reviewer-${reviewer.id}`;
                return (
                  <label
                    className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-white px-3 py-2 text-sm"
                    htmlFor={inputId}
                    key={reviewer.id}
                  >
                    <input
                      checked={checked}
                      disabled={
                        atCapacity || (selectionFull && !checked) || isSubmitting
                      }
                      id={inputId}
                      name="reviewerIds"
                      onChange={() => onToggleReviewer(reviewer.id)}
                      type="checkbox"
                      value={reviewer.id}
                    />
                    <span>
                      {reviewer.displayName} — {reviewer.activeAssignmentCount}/
                      {maxActiveAssignments} active
                      {atCapacity ? " (at capacity)" : ""}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          {fieldErrors.reviewerIds ? (
            <p
              className="text-sm text-rose-700"
              id="bulk-reviewers-error"
            >
              {fieldErrors.reviewerIds}
            </p>
          ) : null}
          <p className="text-xs text-muted" id="bulk-reviewers-help">
            Reviewers at the active-assignment limit can&apos;t be selected.
            Final eligibility checks remain server-enforced.
          </p>
        </fieldset>

        <button
          aria-busy={isSubmitting}
          className="button-primary min-h-11 px-4"
          disabled={!canSubmit}
          type="submit"
        >
          {isSubmitting ? "Assigning…" : "Assign reviewers"}
        </button>
      </form>

      <AssignmentActionFeedback error={error} help="" status="" />
      {result ? (
        <BulkAssignmentResultView result={result} reviewers={reviewers} />
      ) : null}
    </section>
  );
}

export function ProgramOfficerBulkAssignmentPanel(
  props: ProgramOfficerBulkAssignmentPanelProps,
) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [values, setValues] = useState<BulkAssignmentFormValues>({
    fundingRoundId: "",
    reviewerIds: [],
    dueDate: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [result, setResult] = useState<BulkAssignmentResult | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) {
      return;
    }
    const errors = validateBulkAssignmentForm(values, props);
    setFieldErrors(errors);
    setError("");
    setResult(null);
    if (Object.keys(errors).length > 0) {
      return;
    }

    inFlight.current = true;
    setIsSubmitting(true);
    try {
      const outcome = await submitBulkAssignment(values);
      if (outcome.kind === "success") {
        setResult(outcome.result);
        router.refresh();
      } else {
        setError(outcome.message);
        setFieldErrors(outcome.fields);
      }
    } finally {
      inFlight.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <BulkAssignmentPanelView
      {...props}
      error={error}
      fieldErrors={fieldErrors}
      isSubmitting={isSubmitting}
      onDueDateChange={(dueDate) =>
        setValues((current) => ({ ...current, dueDate }))
      }
      onFundingRoundChange={(fundingRoundId) =>
        setValues((current) => ({ ...current, fundingRoundId }))
      }
      onSubmit={handleSubmit}
      onToggleReviewer={(reviewerId) =>
        setValues((current) => ({
          ...current,
          reviewerIds: toggleReviewerSelection(current.reviewerIds, reviewerId),
        }))
      }
      result={result}
      values={values}
    />
  );
}
