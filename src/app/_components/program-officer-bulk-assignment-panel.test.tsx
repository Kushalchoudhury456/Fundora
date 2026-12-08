import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { BulkAssignmentResult } from "@/lib/assignments/bulk-service";
import {
  BulkAssignmentPanelView,
  BulkAssignmentResultView,
  submitBulkAssignment,
  toggleReviewerSelection,
  validateBulkAssignmentForm,
  type BulkAssignmentFormValues,
} from "./program-officer-bulk-assignment-panel";

const ROUND_ID = "00000000-0000-4000-8000-0000000000a1";
const APP_1 = "11111111-1111-4111-8111-111111111111";
const APP_2 = "22222222-2222-4222-8222-222222222222";
const reviewers = Array.from({ length: 7 }, (_, index) => ({
  id: `00000000-0000-4000-8000-00000000000${index + 1}`,
  displayName: `Reviewer ${index + 1}`,
  activeAssignmentCount: index === 6 ? 5 : 1,
}));
const context = {
  fundingRounds: [{ id: ROUND_ID, name: "Spring Round" }],
  reviewers,
  maxActiveAssignments: 5,
  minimumDueDate: "2027-01-02",
};
const validValues: BulkAssignmentFormValues = {
  fundingRoundId: ROUND_ID,
  reviewerIds: [reviewers[0].id, reviewers[1].id],
  dueDate: "2027-01-10",
};

function render(overrides: Partial<Parameters<typeof BulkAssignmentPanelView>[0]> = {}) {
  return renderToStaticMarkup(
    <BulkAssignmentPanelView
      {...context}
      error=""
      fieldErrors={{}}
      isSubmitting={false}
      onDueDateChange={() => undefined}
      onFundingRoundChange={() => undefined}
      onSubmit={() => undefined}
      onToggleReviewer={() => undefined}
      result={null}
      values={validValues}
      {...overrides}
    />,
  );
}

function jsonFetch(status: number, body: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), { status })) as typeof fetch;
}

const mixedResult: BulkAssignmentResult = {
  fundingRoundId: ROUND_ID,
  applicationCount: 2,
  results: [
    {
      applicationId: APP_1,
      reviewerId: reviewers[0].id,
      outcome: "assigned",
      assignmentId: "33333333-3333-4333-8333-333333333333",
    },
    {
      applicationId: APP_2,
      reviewerId: reviewers[0].id,
      outcome: "refused",
      reason: "conflict",
    },
  ],
  summary: { assigned: 1, refused: 1 },
};

test("initial render shows round, reviewers, date and a disabled submit", () => {
  const html = render({
    values: { fundingRoundId: "", reviewerIds: [], dueDate: "" },
  });
  assert.match(html, /Bulk reviewer assignment/);
  assert.match(html, /<fieldset/);
  assert.match(html, /Spring Round/);
  assert.match(html, /Reviewer 1 — 1\/[\s\S]*?5 active/);
  assert.match(html, /type="date"/);
  assert.match(html, /min="2027-01-02"/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Assign reviewers/);
});

test("submit is enabled once round, reviewers and date are valid", () => {
  assert.doesNotMatch(render(), /<button[^>]*disabled=""/);
});

test("reviewer selection toggles and is capped at five", () => {
  const ids = reviewers.map((reviewer) => reviewer.id);
  let selected: string[] = [];
  for (const id of ids.slice(0, 5)) {
    selected = toggleReviewerSelection(selected, id);
  }
  assert.equal(selected.length, 5);
  assert.deepEqual(toggleReviewerSelection(selected, ids[5]), selected);
  assert.deepEqual(
    toggleReviewerSelection(selected, ids[0]),
    ids.slice(1, 5),
  );
});

test("unselected reviewers are disabled once five are selected", () => {
  const html = render({
    values: {
      ...validValues,
      reviewerIds: reviewers.slice(0, 5).map((reviewer) => reviewer.id),
    },
  });
  assert.match(html, /5\/5 selected/);
  assert.match(
    html,
    new RegExp(`<input[^>]*disabled=""[^>]*id="bulk-reviewer-${reviewers[5].id}"`),
  );
  assert.doesNotMatch(
    html,
    new RegExp(`<input[^>]*disabled=""[^>]*id="bulk-reviewer-${reviewers[0].id}"`),
  );
});

test("reviewers at capacity are disabled and labelled", () => {
  const html = render();
  assert.match(
    html,
    new RegExp(`<input[^>]*disabled=""[^>]*id="bulk-reviewer-${reviewers[6].id}"`),
  );
  assert.match(html, /at capacity/);
});

test("validation reports each missing or invalid field", () => {
  assert.deepEqual(validateBulkAssignmentForm(validValues, context), {});
  const empty = validateBulkAssignmentForm(
    { fundingRoundId: "", reviewerIds: [], dueDate: "" },
    context,
  );
  assert.deepEqual(Object.keys(empty).sort(), [
    "dueDate",
    "fundingRoundId",
    "reviewerIds",
  ]);
  assert.ok(
    validateBulkAssignmentForm(
      { ...validValues, dueDate: "2027-01-01" },
      context,
    ).dueDate,
  );
  assert.ok(
    validateBulkAssignmentForm(
      { ...validValues, reviewerIds: [reviewers[6].id] },
      context,
    ).reviewerIds,
  );
  assert.ok(
    validateBulkAssignmentForm(
      { ...validValues, reviewerIds: reviewers.slice(0, 6).map((r) => r.id) },
      context,
    ).reviewerIds,
  );
});

test("successful submission sends only the three accepted fields", async () => {
  let captured: { url: string; init?: RequestInit } | undefined;
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    captured = { url, init };
    return new Response(JSON.stringify({ result: mixedResult }), {
      status: 200,
    });
  }) as unknown as typeof fetch;

  const outcome = await submitBulkAssignment(validValues, fetchImpl);

  assert.equal(outcome.kind, "success");
  assert.equal(captured?.url, "/api/applications/bulk-assignments");
  assert.equal(captured?.init?.method, "POST");
  assert.deepEqual(JSON.parse(String(captured?.init?.body)), {
    fundingRoundId: validValues.fundingRoundId,
    reviewerIds: validValues.reviewerIds,
    dueDate: validValues.dueDate,
  });
});

test("partial success shows counts and the refusal for its pair", () => {
  const html = renderToStaticMarkup(
    <BulkAssignmentResultView result={mixedResult} reviewers={reviewers} />,
  );
  assert.match(html, /role="status"/);
  assert.match(html, /Processed 2 applications: 1 assigned, 1 refused\./);
  assert.match(html, /Application 22222222/);
  assert.match(html, /Reviewer 1: Conflict of interest/);
  assert.doesNotMatch(html, /11111111/);
});

test("an empty result explains that nothing was assigned", () => {
  const html = renderToStaticMarkup(
    <BulkAssignmentResultView
      result={{
        fundingRoundId: ROUND_ID,
        applicationCount: 0,
        results: [],
        summary: { assigned: 0, refused: 0 },
      }}
      reviewers={reviewers}
    />,
  );
  assert.match(html, /No eligible applications/);
});

test("API validation errors expose the message and field errors", async () => {
  const outcome = await submitBulkAssignment(
    validValues,
    jsonFetch(400, {
      error: "Review the highlighted fields.",
      fields: { dueDate: "Due date must be in the future.", other: 3 },
    }),
  );
  assert.deepEqual(outcome, {
    kind: "error",
    message: "Review the highlighted fields.",
    fields: { dueDate: "Due date must be in the future." },
  });
  const html = render({
    error: "Review the highlighted fields.",
    fieldErrors: { dueDate: "Due date must be in the future." },
  });
  assert.match(html, /role="alert"/);
  assert.match(html, /Due date must be in the future\./);
});

test("oversized-batch and server errors return the sanitized message", async () => {
  const oversized = await submitBulkAssignment(
    validValues,
    jsonFetch(422, { error: "Too many applications. No assignments were made." }),
  );
  assert.equal(oversized.kind, "error");
  const unexpected = await submitBulkAssignment(
    validValues,
    jsonFetch(500, { error: "The assignment request could not be completed." }),
  );
  assert.deepEqual(unexpected, {
    kind: "error",
    message: "The assignment request could not be completed.",
    fields: {},
  });
  const nonJson = await submitBulkAssignment(validValues, (async () =>
    new Response("<html>", { status: 502 })) as typeof fetch);
  assert.equal(nonJson.kind, "error");
});

test("network failures and malformed success bodies are reported", async () => {
  const network = await submitBulkAssignment(validValues, (async () => {
    throw new TypeError("secret socket detail");
  }) as typeof fetch);
  assert.equal(network.kind, "error");
  assert.doesNotMatch(JSON.stringify(network), /secret/);
  const malformed = await submitBulkAssignment(
    validValues,
    jsonFetch(200, { result: { summary: {} } }),
  );
  assert.equal(malformed.kind, "error");
});

test("malformed inherited refusal reasons are rejected", async () => {
  for (const reason of ["constructor", "toString"]) {
    const outcome = await submitBulkAssignment(
      validValues,
      jsonFetch(200, {
        result: {
          ...mixedResult,
          results: [
            {
              applicationId: APP_2,
              reviewerId: reviewers[0].id,
              outcome: "refused",
              reason,
            },
          ],
        },
      }),
    );
    assert.deepEqual(outcome, {
      kind: "error",
      message: "The bulk assignment response was invalid.",
      fields: {},
    });
  }
});

test("while submitting, controls are disabled and the button is busy", () => {
  const html = render({ isSubmitting: true });
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Assigning…/);
  assert.match(html, /<fieldset[^>]*disabled=""/);
  assert.match(html, /<select[^>]*disabled=""/);
  assert.match(html, /<input[^>]*disabled=""[^>]*type="date"|<input[^>]*type="date"[^>]*disabled=""/);
});
