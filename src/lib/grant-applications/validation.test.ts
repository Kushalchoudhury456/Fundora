import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApplicationStatus,
  DecisionOutcome,
} from "@/generated/prisma/enums";
import {
  APPLICATION_SORT_FIELDS,
  DEFAULT_SORT_DIRECTIONS,
  InputValidationError,
  SORT_DIRECTIONS,
  parseApplicationListQuery,
  parseApplicationPatch,
  parseApplicationStatusTransition,
  parseCreateApplicationInput,
} from "./validation";
import { buildApplicationOrderBy } from "./list-order";

const validInput = {
  organizationName: "  Green   Future Foundation ",
  contactEmail: " GRANTS@GREEN.EXAMPLE ",
  amountRequested: "125000.40",
  submissionDate: "2026-12-01",
  fundingRoundId: "00000000-0000-4000-8000-000000000001",
};

test("validates and normalizes application creation data without converting money", () => {
  assert.deepEqual(parseCreateApplicationInput(validInput), {
    organizationName: "Green Future Foundation",
    contactEmail: "grants@green.example",
    amountRequested: "125000.40",
    submissionDate: "2026-12-01",
    fundingRoundId: validInput.fundingRoundId,
  });
  assert.equal(
    parseCreateApplicationInput({
      ...validInput,
      amountRequested: "9999999999.99",
    }).amountRequested,
    "9999999999.99",
  );
});

test("rejects malformed email and non-positive, over-precision, or oversized amounts", () => {
  for (const [field, value] of [
    ["contactEmail", "not-an-email"],
    ["amountRequested", "0.00"],
    ["amountRequested", "1.234"],
    ["amountRequested", "10000000000.00"],
  ] as const) {
    assert.throws(
      () => parseCreateApplicationInput({ ...validInput, [field]: value }),
      InputValidationError,
    );
  }
});

test("rejects invalid dates, round IDs, missing fields, and unknown properties", () => {
  assert.throws(
    () =>
      parseCreateApplicationInput({
        ...validInput,
        submissionDate: "2026-02-30",
      }),
    InputValidationError,
  );
  assert.throws(
    () =>
      parseCreateApplicationInput({
        ...validInput,
        fundingRoundId: "not-a-uuid",
      }),
    InputValidationError,
  );
  assert.throws(
    () => parseCreateApplicationInput({ ...validInput, ownerId: "client-id" }),
    (error: unknown) =>
      error instanceof InputValidationError &&
      error.fieldErrors.ownerId === "This field is not accepted.",
  );
  assert.throws(
    () => parseCreateApplicationInput({ ...validInput, organizationName: " " }),
    InputValidationError,
  );
});

test("accepts partial updates but rejects empty patches", () => {
  assert.deepEqual(
    parseApplicationPatch({ organizationName: "Updated Foundation" }),
    { organizationName: "Updated Foundation" },
  );
  assert.throws(
    () => parseApplicationPatch({}),
    (error: unknown) =>
      error instanceof InputValidationError &&
      error.fieldErrors.form !== undefined,
  );
  assert.throws(
    () => parseApplicationPatch({ status: ApplicationStatus.DECIDED }),
    InputValidationError,
  );
});

test("validates only the supported lifecycle transition payloads", () => {
  assert.deepEqual(
    parseApplicationStatusTransition({
      status: ApplicationStatus.UNDER_REVIEW,
    }),
    { status: ApplicationStatus.UNDER_REVIEW },
  );
  assert.deepEqual(
    parseApplicationStatusTransition({
      status: ApplicationStatus.DECIDED,
      decisionOutcome: DecisionOutcome.FUNDED,
      decisionRationale: "  Funding approved.  ",
    }),
    {
      status: ApplicationStatus.DECIDED,
      decisionOutcome: DecisionOutcome.FUNDED,
      decisionRationale: "Funding approved.",
    },
  );
  assert.deepEqual(
    parseApplicationStatusTransition({
      status: ApplicationStatus.DECIDED,
      decisionOutcome: DecisionOutcome.REJECTED,
    }),
    {
      status: ApplicationStatus.DECIDED,
      decisionOutcome: DecisionOutcome.REJECTED,
      decisionRationale: null,
    },
  );

  for (const invalid of [
    { status: ApplicationStatus.ASSIGNED },
    { status: ApplicationStatus.DECIDED },
    { status: ApplicationStatus.DECIDED, decisionOutcome: "APPROVED" },
    {
      status: ApplicationStatus.DECIDED,
      decisionOutcome: DecisionOutcome.FUNDED,
      decidedById: "client-user",
    },
    {
      status: ApplicationStatus.DECIDED,
      decisionOutcome: DecisionOutcome.FUNDED,
      decidedAt: "2026-12-07T12:00:00.000Z",
    },
    {
      status: ApplicationStatus.DECIDED,
      decisionOutcome: DecisionOutcome.FUNDED,
      extra: true,
    },
    {
      status: ApplicationStatus.DECIDED,
      decisionOutcome: DecisionOutcome.FUNDED,
      decisionRationale: "x".repeat(2001),
    },
    {
      status: ApplicationStatus.UNDER_REVIEW,
      decisionOutcome: DecisionOutcome.FUNDED,
    },
  ]) {
    assert.throws(
      () => parseApplicationStatusTransition(invalid),
      InputValidationError,
    );
  }
});

test("defaults list filters and parses bounded pagination and valid filters", () => {
  assert.deepEqual(
    parseApplicationListQuery(new URLSearchParams()),
    {
      page: 1,
      pageSize: 25,
      search: "",
      fundingRoundId: undefined,
      status: undefined,
      programOfficerId: undefined,
      overdue: false,
      view: "active",
      sort: "createdAt",
      direction: "desc",
    },
  );

  assert.deepEqual(
    parseApplicationListQuery(
      new URLSearchParams({
        page: "3",
        pageSize: "50",
        search: "  green  ",
        fundingRoundId: validInput.fundingRoundId,
        status: ApplicationStatus.UNDER_REVIEW,
        programOfficerId: "00000000-0000-4000-8000-000000000010",
        overdue: "true",
        view: "archived",
      }),
    ),
    {
      page: 3,
      pageSize: 50,
      search: "green",
      fundingRoundId: validInput.fundingRoundId,
      status: ApplicationStatus.UNDER_REVIEW,
      programOfficerId: "00000000-0000-4000-8000-000000000010",
      overdue: true,
      view: "archived",
      sort: "createdAt",
      direction: "desc",
    },
  );
});

test("accepts empty optional filters submitted by the applications form", () => {
  const query = parseApplicationListQuery(
    new URLSearchParams({
      search: "",
      fundingRoundId: "",
      status: "",
      programOfficerId: "",
      overdue: "true",
    }),
  );

  assert.equal(query.search, "");
  assert.equal(query.fundingRoundId, undefined);
  assert.equal(query.status, undefined);
  assert.equal(query.programOfficerId, undefined);
  assert.equal(query.overdue, true);
});

test("accepts every allowlisted sort field in both directions", () => {
  for (const sort of APPLICATION_SORT_FIELDS) {
    for (const direction of SORT_DIRECTIONS) {
      const query = parseApplicationListQuery(
        new URLSearchParams({ sort, direction }),
      );
      assert.equal(query.sort, sort);
      assert.equal(query.direction, direction);
    }
    assert.equal(
      parseApplicationListQuery(new URLSearchParams({ sort })).direction,
      DEFAULT_SORT_DIRECTIONS[sort],
    );
  }
  assert.equal(
    parseApplicationListQuery(new URLSearchParams({ direction: "asc" })).sort,
    "createdAt",
  );
});

test("rejects invalid, repeated, and non-allowlisted sort parameters", () => {
  const invalidQueries = [
    "sort=contactEmail",
    "sort=id",
    "sort=owner.email",
    "sort=CREATEDAT",
    "sort=",
    "sort[]=createdAt",
    "direction=up",
    "direction=ASC",
    "direction=",
    "sort=status&sort=createdAt",
    "direction=asc&direction=desc",
  ];

  for (const query of invalidQueries) {
    assert.throws(
      () => parseApplicationListQuery(new URLSearchParams(query)),
      InputValidationError,
      query,
    );
  }
});

test("builds a database ordering from the allowlist with an id tie-breaker", () => {
  assert.deepEqual(
    buildApplicationOrderBy(parseApplicationListQuery(new URLSearchParams())),
    [{ createdAt: "desc" }, { id: "asc" }],
  );
  for (const sort of APPLICATION_SORT_FIELDS) {
    for (const direction of SORT_DIRECTIONS) {
      assert.deepEqual(buildApplicationOrderBy({ sort, direction }), [
        { [sort]: direction },
        { id: "asc" },
      ]);
    }
  }
});

test("rejects malformed, duplicate, excessive, and unsupported list filters", () => {
  const invalidQueries = [
    "page=0",
    "pageSize=101",
    `fundingRoundId=${validInput.fundingRoundId}&status=MADE_UP`,
    "programOfficerId=not-a-uuid",
    "overdue=yes",
    "overdue=true&overdue=false",
    `${"a".repeat(101)}=x`,
    "view=all",
    "page=1&page=2",
    `search=${"x".repeat(101)}`,
  ];

  for (const query of invalidQueries) {
    assert.throws(
      () => parseApplicationListQuery(new URLSearchParams(query)),
      InputValidationError,
    );
  }
});
