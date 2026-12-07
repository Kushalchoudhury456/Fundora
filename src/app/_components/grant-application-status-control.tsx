"use client";

import {
  ApplicationStatus,
  DecisionOutcome,
} from "@/generated/prisma/enums";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

type TransitionRequest =
  | { status: typeof ApplicationStatus.UNDER_REVIEW }
  | {
      status: typeof ApplicationStatus.DECIDED;
      decisionOutcome: DecisionOutcome;
      decisionRationale: string;
    };

type GrantApplicationStatusControlProps = {
  applicationId: string;
  currentStatus: ApplicationStatus;
  archived: boolean;
};

const statusLabels: Record<ApplicationStatus, string> = {
  [ApplicationStatus.SUBMITTED]: "Submitted",
  [ApplicationStatus.ASSIGNED]: "Assigned",
  [ApplicationStatus.UNDER_REVIEW]: "Under review",
  [ApplicationStatus.DECIDED]: "Decided",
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
  return "We couldn't update this application's status. Please try again.";
}

export function GrantApplicationStatusControl({
  applicationId,
  currentStatus,
  archived,
}: GrantApplicationStatusControlProps) {
  const router = useRouter();
  const [decisionOutcome, setDecisionOutcome] = useState<DecisionOutcome | "">("");
  const [decisionRationale, setDecisionRationale] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submitTransition(
    transition: TransitionRequest,
    successMessage: string,
  ) {
    setError("");
    setMessage("");
    setIsSubmitting(true);
    try {
      const response = await fetch(
        `/api/applications/${encodeURIComponent(applicationId)}/status`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(transition),
        },
      );
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(getErrorMessage(payload));
        return;
      }

      setMessage(successMessage);
      router.refresh();
    } catch {
      setError("We couldn't connect. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      decisionOutcome !== DecisionOutcome.FUNDED &&
      decisionOutcome !== DecisionOutcome.REJECTED
    ) {
      setError("Choose Funded or Rejected.");
      return;
    }
    void submitTransition(
      {
        status: ApplicationStatus.DECIDED,
        decisionOutcome,
        decisionRationale,
      },
      `Decision recorded: ${decisionOutcome === DecisionOutcome.FUNDED ? "Funded" : "Rejected"}.`,
    );
  }

  return (
    <section
      aria-labelledby="application-status-control-heading"
      className="surface-card space-y-4 p-5 sm:p-6"
    >
      <div>
        <h3
          className="text-lg font-semibold"
          id="application-status-control-heading"
        >
          Status lifecycle
        </h3>
        <p className="mt-1 text-sm text-muted">
          Current status:{" "}
          <span className="font-semibold text-foreground">
            {statusLabels[currentStatus]}
          </span>
        </p>
      </div>

      {currentStatus === ApplicationStatus.SUBMITTED ? (
        <p className="text-sm leading-6 text-muted">
          Creating a reviewer assignment will move this application to Assigned.
        </p>
      ) : null}

      {currentStatus === ApplicationStatus.ASSIGNED ? (
        <button
          aria-busy={isSubmitting}
          className="button-primary min-h-11 px-4"
          disabled={archived || isSubmitting}
          onClick={() =>
            void submitTransition(
              { status: ApplicationStatus.UNDER_REVIEW },
              "Application moved to Under review.",
            )
          }
          type="button"
        >
          {isSubmitting ? "Starting review…" : "Start review"}
        </button>
      ) : null}

      {currentStatus === ApplicationStatus.UNDER_REVIEW ? (
        <form className="space-y-4" onSubmit={handleDecision}>
          <fieldset
            className="space-y-4"
            disabled={archived || isSubmitting}
          >
            <legend className="text-sm font-semibold">Final decision</legend>
            <div className="flex flex-wrap gap-5">
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  checked={decisionOutcome === DecisionOutcome.FUNDED}
                  name="decisionOutcome"
                  onChange={() => setDecisionOutcome(DecisionOutcome.FUNDED)}
                  required
                  type="radio"
                  value={DecisionOutcome.FUNDED}
                />
                Funded
              </label>
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  checked={decisionOutcome === DecisionOutcome.REJECTED}
                  name="decisionOutcome"
                  onChange={() => setDecisionOutcome(DecisionOutcome.REJECTED)}
                  required
                  type="radio"
                  value={DecisionOutcome.REJECTED}
                />
                Rejected
              </label>
            </div>
            <div className="space-y-1.5">
              <label
                className="text-sm font-semibold"
                htmlFor="decision-rationale"
              >
                Decision rationale (optional)
              </label>
              <textarea
                className="min-h-28 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                id="decision-rationale"
                maxLength={2000}
                onChange={(event) => setDecisionRationale(event.target.value)}
                value={decisionRationale}
              />
              <p className="text-xs text-muted">
                {decisionRationale.length}/2000 characters
              </p>
            </div>
            <button
              aria-busy={isSubmitting}
              className="button-primary min-h-11 px-4"
              type="submit"
            >
              {isSubmitting ? "Recording decision…" : "Record decision"}
            </button>
          </fieldset>
        </form>
      ) : null}

      {currentStatus === ApplicationStatus.DECIDED ? (
        <p className="text-sm leading-6 text-muted">
          This is the final workflow status. Decided applications cannot be
          transitioned again.
        </p>
      ) : null}

      {archived ? (
        <p className="text-sm text-amber-800">
          Status actions are unavailable while this application is archived.
        </p>
      ) : null}
      {error ? (
        <p aria-live="assertive" className="text-sm text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p aria-live="polite" className="text-sm text-emerald-800" role="status">
          {message}
        </p>
      ) : null}
    </section>
  );
}
