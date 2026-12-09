import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ASSIGNMENT_SORT_DIRECTIONS,
  ASSIGNMENT_SORT_FIELDS,
  DEFAULT_ASSIGNMENT_SORT_DIRECTIONS,
  isNotificationId,
  isReviewApplicationId,
  parseConflictDeclarationInput,
  parseReviewCompletionInput,
  parseReviewDraftInput,
  parseReviewerAssignmentListQuery,
  ReviewInputValidationError,
} from "./validation";
import {
  buildReviewerAssignmentOrderBy,
  buildReviewerAssignmentWhere,
} from "./assignment-list-query";

const roundId = "00000000-0000-4000-8000-000000000040";
const sessionReviewerId = "00000000-0000-4000-8000-000000000010";

test("reviewer assignment list query defaults to due date ascending, page 1, size 25", () => {
  assert.deepEqual(parseReviewerAssignmentListQuery(new URLSearchParams()), {
    page: 1,
    pageSize: 25,
    search: "",
    fundingRoundId: undefined,
    status: undefined,
    sort: "dueDate",
    direction: "asc",
  });
  assert.deepEqual(
    buildReviewerAssignmentOrderBy(
      parseReviewerAssignmentListQuery(new URLSearchParams()),
    ),
    [{ dueDate: "asc" }, { assignedAt: "desc" }, { id: "asc" }],
  );
});

test("accepts every allowlisted assignment sort field and direction", () => {
  for (const sort of ASSIGNMENT_SORT_FIELDS) {
    for (const direction of ASSIGNMENT_SORT_DIRECTIONS) {
      const query = parseReviewerAssignmentListQuery(
        new URLSearchParams({ sort, direction }),
      );
      assert.equal(query.sort, sort);
      assert.equal(query.direction, direction);
      const orderBy = buildReviewerAssignmentOrderBy(query);
      assert.deepEqual(orderBy[orderBy.length - 1], { id: "asc" });
    }
    assert.equal(
      parseReviewerAssignmentListQuery(new URLSearchParams({ sort })).direction,
      DEFAULT_ASSIGNMENT_SORT_DIRECTIONS[sort],
    );
  }
  assert.deepEqual(
    buildReviewerAssignmentOrderBy({ sort: "applicationReference", direction: "desc" }),
    [{ applicationId: "desc" }, { id: "asc" }],
  );
  assert.deepEqual(
    buildReviewerAssignmentOrderBy({ sort: "organizationName", direction: "asc" }),
    [{ applicationId: "asc" }, { id: "asc" }],
  );
  assert.deepEqual(
    buildReviewerAssignmentOrderBy(
      { sort: "organizationName", direction: "desc" },
      true,
    ),
    [{ application: { organizationName: "desc" } }, { id: "asc" }],
  );
  assert.deepEqual(
    buildReviewerAssignmentOrderBy({ sort: "status", direction: "asc" }),
    [{ application: { status: "asc" } }, { id: "asc" }],
  );
});

test("rejects invalid, repeated, unsupported, and reviewer-identity assignment list parameters", () => {
  for (const query of [
    "sort=id",
    "sort=owner.email",
    "sort=",
    "direction=up",
    "direction=ASC",
    "sort=dueDate&sort=status",
    "direction=asc&direction=desc",
    "search=a&search=b",
    "status=SUBMITTED",
    "status=DECIDED",
    "status=under_review",
    "fundingRoundId=not-a-uuid",
    "status=&status=",
    "fundingRoundId=&fundingRoundId=",
    "page=0",
    "pageSize=101",
    "pageSize=0",
    "view=archived",
    `reviewerId=${sessionReviewerId}`,
    "unknown=1",
  ]) {
    assert.throws(
      () => parseReviewerAssignmentListQuery(new URLSearchParams(query)),
      ReviewInputValidationError,
      query,
    );
    assert.equal(
      parseReviewerAssignmentListQuery(
        new URLSearchParams({ search: "Evergreen Foundation" }),
      ).search,
      "Evergreen Foundation",
    );
  }
  assert.throws(
    () =>
      parseReviewerAssignmentListQuery(
        new URLSearchParams({ search: "x".repeat(101) }),
      ),
    ReviewInputValidationError,
  );
});

test("identity search is limited to applications in non-blind rounds", () => {
  const where = buildReviewerAssignmentWhere(sessionReviewerId, {
    search: "grants@example.test",
  });

  assert.deepEqual(where.OR, [
    {
      application: {
        fundingRound: { blindReviewEnabled: false },
        OR: [
          {
            organizationName: {
              contains: "grants@example.test",
              mode: "insensitive",
            },
          },
          {
            contactEmail: {
              contains: "grants@example.test",
              mode: "insensitive",
            },
          },
        ],
      },
    },
  ]);
});

test("treats empty fundingRoundId and status from the GET form as omitted filters", () => {
  for (const query of [
    "fundingRoundId=",
    "status=",
    "fundingRoundId=&status=",
  ]) {
    const parsed = parseReviewerAssignmentListQuery(new URLSearchParams(query));
    assert.equal(parsed.fundingRoundId, undefined, query);
    assert.equal(parsed.status, undefined, query);
  }

  const parsed = parseReviewerAssignmentListQuery(
    new URLSearchParams(
      `search=APP-${roundId.toUpperCase()}&fundingRoundId=&status=&sort=applicationReference&direction=desc&page=2&pageSize=10`,
    ),
  );
  assert.deepEqual(parsed, {
    page: 2,
    pageSize: 10,
    search: roundId,
    fundingRoundId: undefined,
    status: undefined,
    sort: "applicationReference",
    direction: "desc",
  });
  assert.deepEqual(buildReviewerAssignmentWhere(sessionReviewerId, parsed), {
    reviewerId: sessionReviewerId,
    removedAt: null,
    completedAt: null,
    applicationId: roundId,
    application: {
      status: { in: ["ASSIGNED", "UNDER_REVIEW"] },
      conflictDeclarations: { none: { reviewerId: sessionReviewerId } },
    },
  });
});

test("assignment list where clause always scopes to the session reviewer and keeps eligibility rules", () => {
  const where = buildReviewerAssignmentWhere(sessionReviewerId, {
    search: roundId,
    fundingRoundId: roundId,
    status: "UNDER_REVIEW",
  });

  assert.deepEqual(where, {
    reviewerId: sessionReviewerId,
    removedAt: null,
    completedAt: null,
    applicationId: roundId,
    application: {
      status: "UNDER_REVIEW",
      conflictDeclarations: { none: { reviewerId: sessionReviewerId } },
      fundingRoundId: roundId,
    },
  });
  assert.deepEqual(
    buildReviewerAssignmentWhere(sessionReviewerId, { search: "" }),
    {
      reviewerId: sessionReviewerId,
      removedAt: null,
      completedAt: null,
      application: {
        status: { in: ["ASSIGNED", "UNDER_REVIEW"] },
        conflictDeclarations: { none: { reviewerId: sessionReviewerId } },
      },
    },
  );
});

test("accepts incomplete drafts and normalizes blank comments", () => {
  assert.deepEqual(
    parseReviewDraftInput({
      impactScore: 4,
      feasibilityScore: null,
      budgetJustificationScore: null,
      comments: " \n ",
    }),
    {
      impactScore: 4,
      feasibilityScore: null,
      budgetJustificationScore: null,
      comments: null,
    },
  );
});

test("rejects fractional, out-of-range, missing, and unknown draft fields", () => {
  assert.throws(
    () =>
      parseReviewDraftInput({
        impactScore: 2.5,
        feasibilityScore: 6,
        budgetJustificationScore: null,
        comments: "",
        reviewerId: "untrusted",
      }),
    (error: unknown) => {
      assert.ok(error instanceof ReviewInputValidationError);
      assert.deepEqual(Object.keys(error.fieldErrors).sort(), [
        "feasibilityScore",
        "impactScore",
        "reviewerId",
      ]);
      return true;
    },
  );
});

test("requires complete scores and nonblank comments at submission", () => {
  assert.throws(
    () =>
      parseReviewCompletionInput({
        impactScore: 4,
        feasibilityScore: null,
        budgetJustificationScore: 2,
        comments: " ",
      }),
    (error: unknown) => {
      assert.ok(error instanceof ReviewInputValidationError);
      assert.ok(error.fieldErrors.feasibilityScore);
      assert.ok(error.fieldErrors.comments);
      return true;
    },
  );

  assert.deepEqual(
    parseReviewCompletionInput({
      impactScore: 4,
      feasibilityScore: 3,
      budgetJustificationScore: 5,
      comments: "  Strong evidence.  ",
    }),
    {
      impactScore: 4,
      feasibilityScore: 3,
      budgetJustificationScore: 5,
      comments: "Strong evidence.",
    },
  );
});

test("validates and normalizes conflict reasons", () => {
  assert.deepEqual(parseConflictDeclarationInput({ reason: "  Prior work  " }), {
    reason: "Prior work",
  });
  assert.throws(
    () => parseConflictDeclarationInput({ reason: "   " }),
    ReviewInputValidationError,
  );
  assert.throws(
    () => parseConflictDeclarationInput({ reason: "Prior work", extra: true }),
    ReviewInputValidationError,
  );
});

test("validates route identifiers", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  assert.equal(isReviewApplicationId(id), true);
  assert.equal(isReviewApplicationId("not-an-id"), false);
  assert.equal(isNotificationId(id), true);
  assert.equal(isNotificationId("not-an-id"), false);
});
