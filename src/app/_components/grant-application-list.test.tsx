import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ApplicationStatus } from "@/generated/prisma/enums";
import type {
  ApplicationListResult,
  FundingRoundOption,
} from "@/lib/grant-applications/service";
import type { ApplicationListQuery } from "@/lib/grant-applications/validation";
import { GrantApplicationList } from "./grant-application-list";

const fundingRound: FundingRoundOption = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Spring Grant Round",
};

const result: ApplicationListResult = {
  applications: [
    {
      id: "00000000-0000-4000-8000-000000000002",
      organizationName: "Green Futures",
      contactEmail: "grants@example.test",
      amountRequested: "12345.89",
      submissionDate: "2026-12-01",
      fundingRoundId: fundingRound.id,
      fundingRound,
      status: ApplicationStatus.SUBMITTED,
      archivedAt: null,
      updatedAt: "2026-12-01T00:00:00.000Z",
    },
  ],
  pagination: {
    page: 1,
    pageSize: 25,
    total: 1,
    totalPages: 1,
  },
};

const query: ApplicationListQuery = {
  page: 1,
  pageSize: 25,
  search: "",
  view: "active",
  sort: "createdAt",
  direction: "desc",
};

test("application cards and table display requested amounts in USD", () => {
  const html = renderToStaticMarkup(
    <GrantApplicationList result={result} fundingRounds={[fundingRound]} query={query} />,
  );

  assert.equal((html.match(/\$12,345\.89/g) ?? []).length, 2);
});
