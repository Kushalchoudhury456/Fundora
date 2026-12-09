"use client";

import { useState } from "react";
import type { FundingRoundRecord } from "@/lib/funding-rounds/service";

type FundingRoundDraft = {
  name: string;
  blindReviewEnabled: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFundingRoundRecord(value: unknown): value is FundingRoundRecord {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.blindReviewEnabled === "boolean" &&
    typeof value.createdAt === "string"
  );
}

function toDraft(round: FundingRoundRecord): FundingRoundDraft {
  return {
    name: round.name,
    blindReviewEnabled: round.blindReviewEnabled,
  };
}

async function readResponse(response: Response): Promise<{
  fundingRound?: FundingRoundRecord;
  error?: string;
}> {
  const payload: unknown = await response.json().catch(() => null);
  if (!isRecord(payload)) {
    return { error: "The funding round could not be saved." };
  }
  const fundingRound = payload.fundingRound;
  return {
    ...(typeof payload.error === "string" ? { error: payload.error } : {}),
    ...(isFundingRoundRecord(fundingRound)
      ? { fundingRound }
      : {}),
  };
}

const fieldClass =
  "form-input mt-2 min-h-11 w-full";
const blindReviewLabel =
  "Enable Blind Review / Anonymize Applicant and Reviewer Identities";

export function ProgramOfficerFundingRoundManager({
  initialRounds,
}: {
  initialRounds: FundingRoundRecord[];
}) {
  const [rounds, setRounds] = useState(initialRounds);
  const [drafts, setDrafts] = useState<Record<string, FundingRoundDraft>>(() =>
    Object.fromEntries(initialRounds.map((round) => [round.id, toDraft(round)])),
  );
  const [newRound, setNewRound] = useState<FundingRoundDraft>({
    name: "",
    blindReviewEnabled: false,
  });
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  function updateDraft(
    id: string,
    update: Partial<FundingRoundDraft>,
  ) {
    setDrafts((current) => ({
      ...current,
      [id]: { ...current[id], ...update },
    }));
  }

  async function saveRound(
    draft: FundingRoundDraft,
    id?: string,
  ) {
    setError("");
    setStatus("");
    setSavingId(id ?? "new");
    try {
      const response = await fetch(
        id
          ? `/api/program-officer/funding-rounds/${encodeURIComponent(id)}`
          : "/api/program-officer/funding-rounds",
        {
          method: id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(draft),
        },
      );
      const result = await readResponse(response);
      if (!response.ok || !result.fundingRound) {
        setError(result.error ?? "The funding round could not be saved.");
        return;
      }

      const savedRound = result.fundingRound;
      if (id) {
        setRounds((current) =>
          current.map((round) => (round.id === id ? savedRound : round)),
        );
        setDrafts((current) => ({
          ...current,
          [id]: toDraft(savedRound),
        }));
        setStatus(`${savedRound.name} settings saved.`);
      } else {
        setRounds((current) =>
          [...current, savedRound].sort((left, right) =>
            left.name.localeCompare(right.name),
          ),
        );
        setDrafts((current) => ({
          ...current,
          [savedRound.id]: toDraft(savedRound),
        }));
        setNewRound({ name: "", blindReviewEnabled: false });
        setStatus(`${savedRound.name} created.`);
      }
    } catch {
      setError("We couldn't connect. Check your connection and try again.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="surface-card p-5 sm:p-7">
        <h2 className="text-lg font-semibold">Create a funding round</h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          Review mode is set independently for each round. Existing rounds remain non-blind unless enabled here.
        </p>
        <form
          className="mt-5 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void saveRound(newRound);
          }}
        >
          <div>
            <label className="block text-sm font-semibold" htmlFor="new-round-name">
              Funding round name
            </label>
            <input
              className={fieldClass}
              id="new-round-name"
              maxLength={120}
              onChange={(event) =>
                setNewRound((current) => ({
                  ...current,
                  name: event.target.value,
                }))
              }
              required
              value={newRound.name}
            />
          </div>
          <label className="flex items-start gap-3 text-sm leading-6">
            <input
              checked={newRound.blindReviewEnabled}
              className="mt-1 size-4 accent-brand-primary"
              onChange={(event) =>
                setNewRound((current) => ({
                  ...current,
                  blindReviewEnabled: event.target.checked,
                }))
              }
              type="checkbox"
            />
            <span>{blindReviewLabel}</span>
          </label>
          <button
            className="button-primary min-h-11 px-4"
            disabled={savingId !== null}
            type="submit"
          >
            {savingId === "new" ? "Creating…" : "Create funding round"}
          </button>
        </form>
      </section>

      <section aria-labelledby="existing-rounds-heading" className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold" id="existing-rounds-heading">
            Existing funding rounds
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted">
            Changes take effect on the next reviewer request. Funding rounds cannot be deleted because application history references them.
          </p>
        </div>
        {rounds.length === 0 ? (
          <div className="surface-card p-6 text-sm text-muted">
            No funding rounds have been created.
          </div>
        ) : (
          rounds.map((round) => {
            const draft = drafts[round.id] ?? toDraft(round);
            const busy = savingId === round.id;
            return (
              <form
                className="surface-card space-y-4 p-5 sm:p-7"
                key={round.id}
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveRound(draft, round.id);
                }}
              >
                <div>
                  <label
                    className="block text-sm font-semibold"
                    htmlFor={`round-name-${round.id}`}
                  >
                    Funding round name
                  </label>
                  <input
                    className={fieldClass}
                    id={`round-name-${round.id}`}
                    maxLength={120}
                    onChange={(event) =>
                      updateDraft(round.id, { name: event.target.value })
                    }
                    required
                    value={draft.name}
                  />
                </div>
                <label
                  className="flex items-start gap-3 text-sm leading-6"
                  htmlFor={`blind-review-${round.id}`}
                >
                  <input
                    checked={draft.blindReviewEnabled}
                    className="mt-1 size-4 accent-brand-primary"
                    id={`blind-review-${round.id}`}
                    onChange={(event) =>
                      updateDraft(round.id, {
                        blindReviewEnabled: event.target.checked,
                      })
                    }
                    type="checkbox"
                  />
                  <span>{blindReviewLabel}</span>
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    className="button-secondary min-h-11 px-4"
                    disabled={savingId !== null}
                    type="submit"
                  >
                    {busy ? "Saving…" : "Save changes"}
                  </button>
                  <span className="text-sm text-muted">
                    {round.blindReviewEnabled
                      ? "Blind review enabled"
                      : "Standard review"}
                  </span>
                </div>
              </form>
            );
          })
        )}
      </section>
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
