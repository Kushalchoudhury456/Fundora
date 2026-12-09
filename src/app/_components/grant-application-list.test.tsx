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
  programOfficerId: undefined,
  overdue: false,
  view: "active",
  sort: "createdAt",
  direction: "desc",
};

const currentProgramOfficer = {
  id: "00000000-0000-4000-8000-000000000010",
  displayName: "Program Officer",
};

test("application cards and table display requested amounts in USD", () => {
  const html = renderToStaticMarkup(
    <GrantApplicationList
      result={result}
      fundingRounds={[fundingRound]}
      currentProgramOfficer={currentProgramOfficer}
      query={query}
    />,
  );

  assert.equal((html.match(/\$12,345\.89/g) ?? []).length, 2);
});

test("exposes owner and overdue filters and preserves them in pagination links", () => {
  const html = renderToStaticMarkup(
    <GrantApplicationList
      result={{
        ...result,
        pagination: { page: 1, pageSize: 10, total: 11, totalPages: 2 },
      }}
      fundingRounds={[fundingRound]}
      currentProgramOfficer={currentProgramOfficer}
      query={{
        ...query,
        pageSize: 10,
        search: "green",
        fundingRoundId: fundingRound.id,
        status: ApplicationStatus.UNDER_REVIEW,
        programOfficerId: currentProgramOfficer.id,
        overdue: true,
      }}
    />,
  );

  assert.match(html, /name="programOfficerId"/);
  assert.match(html, /Program Officer<\/option>/);
  assert.match(html, /name="overdue"/);
  assert.match(html, /Has overdue reviews/);
  assert.match(html, /programOfficerId=00000000-0000-4000-8000-000000000010/);
  assert.match(html, /overdue=true/);
  assert.match(html, /fundingRoundId=00000000-0000-4000-8000-000000000001/);
  assert.match(html, /status=UNDER_REVIEW/);
});
