import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AssignmentActionFeedback,
  AssignmentCreationForm,
  AssignmentHistoryView,
  buildAssignmentMutationInit,
} from "./program-officer-assignment-manager";
import type { AssignmentRecord } from "@/lib/assignments/service";

const activeAssignment: AssignmentRecord = {
  id: "00000000-0000-4000-8000-000000000001",
  applicationId: "00000000-0000-4000-8000-000000000002",
  reviewerId: "00000000-0000-4000-8000-000000000003",
  reviewerName: "Reviewer One",
  assignedById: "00000000-0000-4000-8000-000000000004",
  dueDate: "2027-01-15",
  dueDateRevision: 2,
  assignedAt: "2026-12-01T00:00:00.000Z",
  removedAt: null,
  completedAt: null,
};

const completedAssignment: AssignmentRecord = {
  ...activeAssignment,
  id: "00000000-0000-4000-8000-000000000005",
  reviewerName: "Reviewer Two",
  completedAt: "2026-12-03T00:00:00.000Z",
};

const removedAssignment: AssignmentRecord = {
  ...activeAssignment,
  id: "00000000-0000-4000-8000-000000000006",
  reviewerName: "Reviewer Three",
  removedAt: "2026-12-04T00:00:00.000Z",
};

function renderHistory(
  overrides: Partial<Parameters<typeof AssignmentHistoryView>[0]> = {},
) {
  return renderToStaticMarkup(
    <AssignmentHistoryView
      archived={false}
      assignments={[]}
      fieldErrors={{}}
      isLoading={false}
      loadError=""
      mutationKey={null}
      onReload={() => undefined}
      onRemove={() => undefined}
      onUpdateDueDate={() => undefined}
      {...overrides}
    />,
  );
}

function renderCreationForm(
  overrides: Partial<Parameters<typeof AssignmentCreationForm>[0]> = {},
) {
  return renderToStaticMarkup(
    <AssignmentCreationForm
      archived={false}
      fieldErrors={{}}
      maxActiveAssignments={5}
      mutationKey={null}
      onSubmit={() => undefined}
      reviewers={[
        {
          id: "00000000-0000-4000-8000-000000000003",
          displayName: "Reviewer One",
          activeAssignmentCount: 4,
        },
        {
          id: "00000000-0000-4000-8000-000000000007",
          displayName: "Reviewer At Capacity",
          activeAssignmentCount: 5,
        },
      ]}
      minimumDueDate="2026-12-11"
      {...overrides}
    />,
  );
}

test("renders loading, empty, and retryable history states accessibly", () => {
  const loading = renderHistory({ assignments: null, isLoading: true });
  const empty = renderHistory();
  const failed = renderHistory({
    assignments: null,
    loadError: "Unable to load assignment history.",
  });

  assert.match(loading, /role="status">Loading assignment history/);
  assert.match(empty, /No assignment episodes have been created/);
  assert.match(failed, /role="alert">Unable to load assignment history/);
  assert.match(failed, /Retry loading history/);
});

test("shows all episode statuses but management controls only for active assignments", () => {
  const markup = renderHistory({
    assignments: [activeAssignment, completedAssignment, removedAssignment],
  });

  assert.match(markup, /Reviewer One/);
  assert.match(markup, /Reviewer Two/);
  assert.match(markup, /Reviewer Three/);
  assert.match(markup, />Active</);
  assert.match(markup, />Completed</);
  assert.match(markup, />Removed</);
  assert.match(markup, /Due-date revision/);
  assert.equal((markup.match(/>Update due date<\/button>/g) ?? []).length, 1);
  assert.equal((markup.match(/>Remove assignment<\/button>/g) ?? []).length, 1);
});

test("keeps the future-date minimum for creation but not existing assignment edits", () => {
  const historyMarkup = renderHistory({ assignments: [activeAssignment] });
  const creationMarkup = renderCreationForm();

  assert.doesNotMatch(historyMarkup, /min="2026-12-11"/);
  assert.match(creationMarkup, /min="2026-12-11"/);
});

test("sends removal as DELETE with an explicit empty JSON object", () => {
  const init = buildAssignmentMutationInit("DELETE", {});

  assert.equal(init.method, "DELETE");
  assert.deepEqual(init.headers, { "Content-Type": "application/json" });
  assert.equal(init.body, "{}");
});

test("does not render mutation controls for archived applications", () => {
  const markup = renderHistory({
    archived: true,
    assignments: [activeAssignment],
  });

  assert.doesNotMatch(markup, /Update due date/);
  assert.doesNotMatch(markup, /Remove assignment/);
});

test("keeps loaded history visible and offers retry when a refresh fails", () => {
  const markup = renderHistory({
    assignments: [activeAssignment],
    loadError: "The assignment history could not be refreshed.",
  });

  assert.match(markup, /Reviewer One/);
  assert.match(markup, /role="alert">The assignment history could not be refreshed/);
  assert.match(markup, /Retry loading history/);
});

test("renders server and field validation errors as accessible feedback", () => {
  const markup = renderHistory({
    assignments: [activeAssignment],
    fieldErrors: {
      [`${activeAssignment.id}.dueDate`]: "Choose a future date.",
    },
  });

  assert.match(markup, /Choose a future date/);
  assert.match(markup, /aria-invalid="true"/);
});

test("shows current capacity and disables reviewer options at the five-assignment limit", () => {
  const markup = renderCreationForm();

  assert.match(markup, /Reviewer One — 4\/5 active/);
  assert.match(markup, /Reviewer At Capacity — 5\/5 active \(at capacity\)/);
  assert.match(markup, /<option disabled="" value="00000000-0000-4000-8000-000000000007"/);
  assert.match(markup, /COI and other eligibility checks remain server-enforced/);
});

test("keeps assignment controls in a desktop row and wraps them responsively", () => {
  const markup = renderCreationForm();

  assert.match(
    markup,
    /grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-\[minmax\(0,1fr\)_minmax\(12rem,0\.65fr\)_auto\] lg:items-end/,
  );
  assert.match(
    markup,
    /w-full px-4 sm:col-span-2 lg:col-span-1 lg:w-auto/,
  );
  assert.match(
    markup,
    /grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-\[minmax\(0,1fr\)_minmax\(12rem,0\.65fr\)_auto\]/,
  );
});

test("blocks creation when every reviewer is at capacity and marks validation errors", () => {
  const markup = renderCreationForm({
    reviewers: [
      {
        id: "00000000-0000-4000-8000-000000000007",
        displayName: "Reviewer At Capacity",
        activeAssignmentCount: 5,
      },
    ],
    fieldErrors: { dueDate: "Choose a future date." },
  });

  assert.match(markup, /All listed reviewers are currently at the active-assignment limit/);
  assert.match(markup, /<button[^>]*disabled=""[^>]*>Create assignment<\/button>/);
  assert.match(markup, /Choose a future date/);
  assert.match(markup, /aria-invalid="true"/);
});

test("does not render the creation form for archived applications", () => {
  const markup = renderCreationForm({ archived: true });

  assert.match(markup, /unavailable while this application is archived/);
  assert.doesNotMatch(markup, /Create assignment/);
});

test("shows server conflict guidance and mutation success without false success states", () => {
  const conflict = renderToStaticMarkup(
    <AssignmentActionFeedback
      error="The assignment cannot be changed in its current state."
      help="The server checks duplicate assignments, conflicts of interest, and capacity."
      status=""
    />,
  );
  const success = renderToStaticMarkup(
    <AssignmentActionFeedback
      error=""
      help=""
      status="Reviewer assignment created."
    />,
  );

  assert.match(conflict, /role="alert"/);
  assert.match(conflict, /conflicts of interest, and capacity/);
  assert.match(success, /role="status">Reviewer assignment created/);
});
