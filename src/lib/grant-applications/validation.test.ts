import assert from "node:assert/strict";
import { test } from "node:test";
import { ApplicationStatus } from "@/generated/prisma/enums";
import {
  InputValidationError,
  parseApplicationListQuery,
  parseApplicationPatch,
  parseCreateApplicationInput,
} from "./validation";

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

test("defaults list filters and parses bounded pagination and valid filters", () => {
  assert.deepEqual(
    parseApplicationListQuery(new URLSearchParams()),
    {
      page: 1,
      pageSize: 25,
      search: "",
      fundingRoundId: undefined,
      status: undefined,
      view: "active",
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
        view: "archived",
      }),
    ),
    {
      page: 3,
      pageSize: 50,
      search: "green",
      fundingRoundId: validInput.fundingRoundId,
      status: ApplicationStatus.UNDER_REVIEW,
      view: "archived",
    },
  );
});

test("rejects malformed, duplicate, excessive, and unsupported list filters", () => {
  const invalidQueries = [
    "page=0",
    "pageSize=101",
    `fundingRoundId=${validInput.fundingRoundId}&status=MADE_UP`,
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
