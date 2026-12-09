"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { notifyOverdueAlertsChanged } from "./overdue-assignment-alerts-client";

type GrantApplicationStateControlProps = {
  applicationId: string;
  organizationName: string;
  archived: boolean;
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

export async function postApplicationArchiveTransition(
  applicationId: string,
  action: "archive" | "restore",
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const response = await fetcher(
    `/api/applications/${encodeURIComponent(applicationId)}/${action}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    },
  );
  if (response.ok) {
    notifyOverdueAlertsChanged();
  }
  return response;
}

export function GrantApplicationStateControl({
  applicationId,
  organizationName,
  archived,
}: GrantApplicationStateControlProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  async function handleTransition() {
    const action = archived ? "restore" : "archive";
    const confirmation = archived
      ? `Restore "${organizationName}" to your active applications?`
      : `Archive "${organizationName}"? Existing reviewer assignments will remain active and reviewers can finish their work.`;

    if (!window.confirm(confirmation)) {
      return;
    }

    setError("");
    setStatus("");
    setIsSubmitting(true);
    try {
      const response = await postApplicationArchiveTransition(
        applicationId,
        action,
      );
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(getErrorMessage(payload));
        return;
      }

      setStatus(
        archived ? "Application restored." : "Application archived.",
      );
      router.refresh();
    } catch {
      setError("We couldn't connect. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        aria-busy={isSubmitting}
        className="button-secondary min-h-11 w-full px-4 sm:w-auto"
        disabled={isSubmitting}
        onClick={handleTransition}
        type="button"
      >
        {isSubmitting
          ? archived
            ? "Restoring…"
            : "Archiving…"
          : archived
            ? "Restore application"
            : "Archive application"}
      </button>
      {error ? (
        <p aria-live="assertive" className="text-sm text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
      {status ? (
        <p aria-live="polite" className="text-sm text-emerald-800" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}
