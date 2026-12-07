"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type ConflictDeclarationFormProps = {
  applicationId: string;
  organizationName: string;
};

function getErrorMessage(value: unknown): string {
  if (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  ) {
    return value.error;
  }
  return "The conflict could not be recorded. Please try again.";
}

export function ConflictDeclarationForm({
  applicationId,
  organizationName,
}: ConflictDeclarationFormProps) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function declareConflict() {
    const normalizedReason = reason.trim();
    if (!normalizedReason) {
      setError("Enter a reason for declaring the conflict.");
      return;
    }
    if (
      !window.confirm(
        `Declare a conflict of interest for "${organizationName}"? You will lose access to this application.`,
      )
    ) {
      return;
    }

    setError("");
    setIsSubmitting(true);
    try {
      const response = await fetch(
        `/api/reviewer/assignments/${encodeURIComponent(applicationId)}/conflict`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: normalizedReason }),
        },
      );
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(getErrorMessage(payload));
        return;
      }

      router.push("/reviewer/assignments");
      router.refresh();
    } catch {
      setError("We couldn't connect. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section aria-labelledby={`conflict-heading-${applicationId}`} className="surface-card p-5 sm:p-6">
      <h3 className="text-base font-semibold" id={`conflict-heading-${applicationId}`}>
        Declare a conflict of interest
      </h3>
      <p className="mt-1 text-sm leading-6 text-muted">
        This will stop your access to this application and notify its Program Officer.
      </p>
      <label
        className="mt-4 block text-sm font-medium text-foreground"
        htmlFor={`conflict-reason-${applicationId}`}
      >
        Reason
      </label>
      <textarea
        className="form-input mt-2 min-h-24 w-full"
        id={`conflict-reason-${applicationId}`}
        maxLength={2000}
        onChange={(event) => setReason(event.target.value)}
        value={reason}
      />
      <button
        aria-busy={isSubmitting}
        className="button-secondary mt-3 min-h-11 px-4"
        disabled={isSubmitting}
        onClick={declareConflict}
        type="button"
      >
        {isSubmitting ? "Submitting…" : "Declare conflict"}
      </button>
      {error ? (
        <p aria-live="assertive" className="mt-2 text-sm text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
