"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ReviewerReview } from "@/lib/reviews/service";
import { ConflictDeclarationForm } from "./conflict-declaration-form";

type ReviewWorkspaceFormProps = {
  applicationId: string;
  initialReview: ReviewerReview | null;
};

type ReviewFormState = {
  impactScore: number | null;
  feasibilityScore: number | null;
  budgetJustificationScore: number | null;
  comments: string;
};

type ErrorPayload = {
  error?: string;
  fields?: Record<string, string>;
};

function toFormState(review: ReviewerReview | null): ReviewFormState {
  return {
    impactScore: review?.impactScore ?? null,
    feasibilityScore: review?.feasibilityScore ?? null,
    budgetJustificationScore: review?.budgetJustificationScore ?? null,
    comments: review?.comments ?? "",
  };
}

function readErrorPayload(value: unknown): ErrorPayload {
  if (typeof value !== "object" || value === null) {
    return { error: "The review could not be saved. Please try again." };
  }
  const record = value as Record<string, unknown>;
  return {
    error:
      typeof record.error === "string"
        ? record.error
        : "The review could not be saved. Please try again.",
    fields:
      typeof record.fields === "object" &&
      record.fields !== null &&
      !Array.isArray(record.fields)
        ? (record.fields as Record<string, string>)
        : undefined,
  };
}

export function ReviewWorkspaceForm({
  applicationId,
  initialReview,
}: ReviewWorkspaceFormProps) {
  const router = useRouter();
  const [form, setForm] = useState(() => toFormState(initialReview));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  function updateScore(
    field: "impactScore" | "feasibilityScore" | "budgetJustificationScore",
    raw: string,
  ) {
    setForm((current) => ({
      ...current,
      [field]: raw ? Number(raw) : null,
    }));
    setFieldErrors((current) => ({ ...current, [field]: "" }));
  }

  async function submit(action: "draft" | "complete") {
    setError("");
    setStatus("");
    setFieldErrors({});

    if (
      action === "complete" &&
      !window.confirm(
        "Complete this review? Completed reviews cannot be edited.",
      )
    ) {
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(
        action === "draft"
          ? `/api/reviewer/assignments/${encodeURIComponent(applicationId)}/review`
          : `/api/reviewer/assignments/${encodeURIComponent(applicationId)}/review/complete`,
        {
          method: action === "draft" ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...form,
            comments: form.comments,
          }),
        },
      );
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const failure = readErrorPayload(payload);
        setError(failure.error ?? "The review could not be saved.");
        setFieldErrors(failure.fields ?? {});
        return;
      }

      if (action === "complete") {
        router.push("/reviewer/completed-reviews");
        router.refresh();
        return;
      }
      setStatus("Draft saved.");
      router.refresh();
    } catch {
      setError("We couldn't connect. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const scores = [
    ["impactScore", "Impact"],
    ["feasibilityScore", "Feasibility"],
    ["budgetJustificationScore", "Budget Justification"],
  ] as const;

  return (
    <div className="space-y-5">
      <section aria-labelledby="review-form-heading" className="surface-card p-5 sm:p-8">
        <div className="border-b border-border pb-4">
          <h2 className="text-lg font-semibold" id="review-form-heading">
            {initialReview ? "Your draft review" : "Start your review"}
          </h2>
          <p className="mt-1 text-sm text-muted">
            Score each criterion from 1 to 5. Drafts can be saved before all fields are complete.
          </p>
        </div>

        <div className="grid gap-5 py-5 sm:grid-cols-3">
          {scores.map(([field, label]) => (
            <div key={field}>
              <label className="block text-sm font-semibold" htmlFor={field}>
                {label}
              </label>
              <select
                aria-describedby={`${field}-error`}
                aria-invalid={Boolean(fieldErrors[field])}
                className="form-input mt-2 min-h-11 w-full"
                id={field}
                onChange={(event) => updateScore(field, event.target.value)}
                value={form[field] ?? ""}
              >
                <option value="">Not scored</option>
                {[1, 2, 3, 4, 5].map((score) => (
                  <option key={score} value={score}>
                    {score}
                  </option>
                ))}
              </select>
              {fieldErrors[field] ? (
                <p className="mt-1 text-sm text-rose-700" id={`${field}-error`}>
                  {fieldErrors[field]}
                </p>
              ) : null}
            </div>
          ))}
        </div>

        <label className="block text-sm font-semibold" htmlFor="review-comments">
          Reviewer comments
        </label>
        <textarea
          aria-describedby="comments-error"
          aria-invalid={Boolean(fieldErrors.comments)}
          className="form-input mt-2 min-h-40 w-full"
          id="review-comments"
          maxLength={5000}
          onChange={(event) => {
            setForm((current) => ({ ...current, comments: event.target.value }));
            setFieldErrors((current) => ({ ...current, comments: "" }));
          }}
          value={form.comments}
        />
        <p className="mt-2 text-sm leading-6 text-muted">
          Do not include applicant names, organization names, contact details, or other identifying information in comments.
        </p>
        {fieldErrors.comments ? (
          <p className="mt-1 text-sm text-rose-700" id="comments-error">
            {fieldErrors.comments}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <button
            aria-busy={isSubmitting}
            className="button-secondary min-h-11 px-4"
            disabled={isSubmitting}
            onClick={() => submit("draft")}
            type="button"
          >
            {isSubmitting ? "Saving…" : "Save Draft"}
          </button>
          <button
            aria-busy={isSubmitting}
            className="button-primary min-h-11 px-4"
            disabled={isSubmitting}
            onClick={() => submit("complete")}
            type="button"
          >
            {isSubmitting ? "Submitting…" : "Complete Review"}
          </button>
        </div>
        {error ? (
          <p aria-live="assertive" className="mt-3 text-sm text-rose-700" role="alert">
            {error}
          </p>
        ) : null}
        {status ? (
          <p aria-live="polite" className="mt-3 text-sm text-emerald-800" role="status">
            {status}
          </p>
        ) : null}
      </section>

      <ConflictDeclarationForm applicationId={applicationId} />
    </div>
  );
}
