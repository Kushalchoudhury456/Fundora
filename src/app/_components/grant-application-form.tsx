"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { FundingRoundOption } from "@/lib/grant-applications/service";

export type ApplicationFormValues = {
  organizationName: string;
  contactEmail: string;
  amountRequested: string;
  submissionDate: string;
  fundingRoundId: string;
};

type GrantApplicationFormBaseProps = {
  fundingRounds: FundingRoundOption[];
  cancelHref: string;
};

type GrantApplicationFormProps = GrantApplicationFormBaseProps &
  (
    | {
        mode: "create";
        initialValues?: ApplicationFormValues;
        applicationId?: never;
      }
    | {
        mode: "edit";
        initialValues: ApplicationFormValues;
        applicationId: string;
      }
  );

const EMPTY_VALUES: ApplicationFormValues = {
  organizationName: "",
  contactEmail: "",
  amountRequested: "",
  submissionDate: "",
  fundingRoundId: "",
};

const fieldLabels: Record<keyof ApplicationFormValues, string> = {
  organizationName: "Organization name",
  contactEmail: "Contact email",
  amountRequested: "Amount requested (USD)",
  submissionDate: "Submission date",
  fundingRoundId: "Funding round",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function getErrorMessage(value: unknown): string {
  if (isRecord(value) && typeof value.error === "string") {
    return value.error;
  }
  return "We couldn't save the application. Please try again.";
}

export function AmountRequestedInput({
  value,
  error,
}: {
  value: string;
  error?: string;
}) {
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold" htmlFor="amountRequested">
        {fieldLabels.amountRequested}
      </label>
      <div className="relative">
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-4 flex items-center text-sm text-muted"
        >
          $
        </span>
        <input
          aria-describedby={error ? "amountRequested-error" : undefined}
          aria-invalid={Boolean(error)}
          className="w-full rounded-xl border border-border bg-white py-3 pl-8 pr-4 text-sm outline-none transition focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10"
          id="amountRequested"
          inputMode="decimal"
          maxLength={13}
          name="amountRequested"
          placeholder="25000.00"
          required
          type="text"
          defaultValue={value}
        />
      </div>
      {error ? (
        <p className="mt-1.5 text-sm text-rose-700" id="amountRequested-error">
          {error}
        </p>
      ) : null}
      <p className="mt-1.5 text-xs text-muted">
        Enter a positive amount in USD with up to two decimal places.
      </p>
    </div>
  );
}

export function GrantApplicationForm({
  mode,
  fundingRounds,
  initialValues,
  applicationId,
  cancelHref,
}: GrantApplicationFormProps) {
  const router = useRouter();
  const formValues = initialValues ?? EMPTY_VALUES;
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setError("");
    setStatus("");
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const payload: ApplicationFormValues = {
      organizationName: String(formData.get("organizationName") ?? ""),
      contactEmail: String(formData.get("contactEmail") ?? ""),
      amountRequested: String(formData.get("amountRequested") ?? ""),
      submissionDate: String(formData.get("submissionDate") ?? ""),
      fundingRoundId: String(formData.get("fundingRoundId") ?? ""),
    };

    try {
      const endpoint =
        mode === "create"
          ? "/api/applications"
          : `/api/applications/${applicationId}`;
      const response = await fetch(endpoint, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const responseBody: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        setFieldErrors(getFieldErrors(responseBody));
        setError(getErrorMessage(responseBody));
        return;
      }

      const application =
        isRecord(responseBody) && isRecord(responseBody.application)
          ? responseBody.application
          : null;
      if (!application || typeof application.id !== "string") {
        setError("The application was saved, but its details could not be loaded.");
        return;
      }

      setStatus("Application saved. Opening its details…");
      router.push(
        `/program-officer/applications/${encodeURIComponent(application.id)}?saved=1`,
      );
      router.refresh();
    } catch {
      setError("We couldn't connect. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function fieldError(field: keyof ApplicationFormValues) {
    const message = fieldErrors[field];
    return message ? (
      <p className="mt-1.5 text-sm text-rose-700" id={`${field}-error`}>
        {message}
      </p>
    ) : null;
  }

  return (
    <form className="surface-card space-y-6 p-5 sm:p-8" onSubmit={handleSubmit}>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="md:col-span-2">
          <label className="mb-2 block text-sm font-semibold" htmlFor="organizationName">
            {fieldLabels.organizationName}
          </label>
          <input
            aria-describedby={fieldErrors.organizationName ? "organizationName-error" : undefined}
            aria-invalid={Boolean(fieldErrors.organizationName)}
            autoComplete="organization"
            className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm outline-none transition focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10"
            id="organizationName"
            maxLength={200}
            name="organizationName"
            required
            defaultValue={formValues.organizationName}
          />
          {fieldError("organizationName")}
        </div>

        <div>
          <label className="mb-2 block text-sm font-semibold" htmlFor="contactEmail">
            {fieldLabels.contactEmail}
          </label>
          <input
            aria-describedby={fieldErrors.contactEmail ? "contactEmail-error" : undefined}
            aria-invalid={Boolean(fieldErrors.contactEmail)}
            autoComplete="email"
            className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm outline-none transition focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10"
            id="contactEmail"
            maxLength={320}
            name="contactEmail"
            required
            type="email"
            defaultValue={formValues.contactEmail}
          />
          {fieldError("contactEmail")}
        </div>

        <AmountRequestedInput
          error={fieldErrors.amountRequested}
          value={formValues.amountRequested}
        />

        <div>
          <label className="mb-2 block text-sm font-semibold" htmlFor="submissionDate">
            {fieldLabels.submissionDate}
          </label>
          <input
            aria-describedby={fieldErrors.submissionDate ? "submissionDate-error" : undefined}
            aria-invalid={Boolean(fieldErrors.submissionDate)}
            className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm outline-none transition focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10"
            id="submissionDate"
            name="submissionDate"
            required
            type="date"
            defaultValue={formValues.submissionDate}
          />
          {fieldError("submissionDate")}
        </div>

        <div>
          <label className="mb-2 block text-sm font-semibold" htmlFor="fundingRoundId">
            {fieldLabels.fundingRoundId}
          </label>
          <select
            aria-describedby={fieldErrors.fundingRoundId ? "fundingRoundId-error" : undefined}
            aria-invalid={Boolean(fieldErrors.fundingRoundId)}
            className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm outline-none transition focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10"
            id="fundingRoundId"
            name="fundingRoundId"
            required
            defaultValue={formValues.fundingRoundId}
          >
            <option value="" disabled>
              Select a funding round
            </option>
            {fundingRounds.map((round) => (
              <option key={round.id} value={round.id}>
                {round.name}
              </option>
            ))}
          </select>
          {fieldError("fundingRoundId")}
          {fundingRounds.length === 0 ? (
            <p className="mt-1.5 text-sm text-amber-800" role="status">
              No funding rounds are available. Ask your administrator to configure one.
            </p>
          ) : null}
        </div>
      </div>

      {fieldErrors.form ? (
        <p className="text-sm text-rose-700" role="alert">
          {fieldErrors.form}
        </p>
      ) : null}
      {error ? (
        <p
          aria-live="assertive"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          role="alert"
        >
          {error}
        </p>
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

      <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
        <Link className="button-secondary px-5" href={cancelHref}>
          Cancel
        </Link>
        <button
          aria-busy={isSubmitting}
          className="button-primary min-h-11 px-5"
          disabled={isSubmitting || fundingRounds.length === 0}
          type="submit"
        >
          {isSubmitting
            ? "Saving…"
            : mode === "create"
              ? "Create application"
              : "Save changes"}
        </button>
      </div>
    </form>
  );
}
