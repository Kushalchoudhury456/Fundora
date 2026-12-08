"use client";

import { useState } from "react";
import type { FundingRoundOption } from "@/lib/grant-applications/service";

export const COMPLETED_REVIEW_EXPORT_PATH =
  "/api/program-officer/completed-reviews/export";

export function buildCompletedReviewExportHref(fundingRoundId: string): string {
  return fundingRoundId
    ? `${COMPLETED_REVIEW_EXPORT_PATH}?${new URLSearchParams({ fundingRoundId })}`
    : COMPLETED_REVIEW_EXPORT_PATH;
}

type CompletedReviewExportViewProps = {
  fundingRounds: FundingRoundOption[];
  fundingRoundId: string;
  onFundingRoundChange: (value: string) => void;
};

export function CompletedReviewExportView({
  fundingRounds,
  fundingRoundId,
  onFundingRoundChange,
}: CompletedReviewExportViewProps) {
  return (
    <section
      aria-labelledby="completed-review-export-heading"
      className="surface-card space-y-4 p-5"
    >
      <div>
        <h2
          className="text-lg font-semibold"
          id="completed-review-export-heading"
        >
          Export completed reviews
        </h2>
        <p className="mt-1 text-sm text-muted" id="completed-review-export-help">
          Download a CSV of completed reviews for applications you own,
          including archived ones. Filters, sorting and page below do not
          apply. Exports are limited to 5000 reviews; if a download is
          refused, choose a single funding round.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-56">
          <label
            className="mb-1.5 block text-sm font-semibold"
            htmlFor="completed-review-export-round"
          >
            Funding round
          </label>
          <select
            className="w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm"
            id="completed-review-export-round"
            onChange={(event) => onFundingRoundChange(event.target.value)}
            value={fundingRoundId}
          >
            <option value="">All funding rounds</option>
            {fundingRounds.map((round) => (
              <option key={round.id} value={round.id}>
                {round.name}
              </option>
            ))}
          </select>
        </div>
        <a
          aria-describedby="completed-review-export-help"
          className="button-primary min-h-11 px-4"
          href={buildCompletedReviewExportHref(fundingRoundId)}
        >
          Export Completed Reviews CSV
        </a>
      </div>
    </section>
  );
}

export function ProgramOfficerCompletedReviewExport({
  fundingRounds,
}: {
  fundingRounds: FundingRoundOption[];
}) {
  const [fundingRoundId, setFundingRoundId] = useState("");
  return (
    <CompletedReviewExportView
      fundingRoundId={fundingRoundId}
      fundingRounds={fundingRounds}
      onFundingRoundChange={setFundingRoundId}
    />
  );
}
