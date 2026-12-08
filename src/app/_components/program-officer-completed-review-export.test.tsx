import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildCompletedReviewExportHref,
  CompletedReviewExportView,
} from "./program-officer-completed-review-export";

const ROUND_ID = "00000000-0000-4000-8000-0000000000a1";
const fundingRounds = [
  { id: ROUND_ID, name: "Spring Round" },
  { id: "00000000-0000-4000-8000-0000000000b2", name: "Autumn Round" },
];

function render(fundingRoundId: string) {
  return renderToStaticMarkup(
    <CompletedReviewExportView
      fundingRoundId={fundingRoundId}
      fundingRounds={fundingRounds}
      onFundingRoundChange={() => undefined}
    />,
  );
}

test("renders a labelled export link and an all-rounds default", () => {
  const html = render("");
  assert.match(html, /Export Completed Reviews CSV/);
  assert.match(html, /<label[^>]*for="completed-review-export-round"/);
  assert.match(html, /<option value="" selected="">All funding rounds/);
});

test("the default export URL has no funding-round filter", () => {
  assert.equal(
    buildCompletedReviewExportHref(""),
    "/api/program-officer/completed-reviews/export",
  );
  assert.match(
    render(""),
    /href="\/api\/program-officer\/completed-reviews\/export"/,
  );
});

test("selecting a round adds only that fundingRoundId", () => {
  assert.equal(
    buildCompletedReviewExportHref(ROUND_ID),
    `/api/program-officer/completed-reviews/export?fundingRoundId=${ROUND_ID}`,
  );
  assert.ok(
    render(ROUND_ID).includes(
      `href="/api/program-officer/completed-reviews/export?fundingRoundId=${ROUND_ID}"`,
    ),
  );
});

test("the export URL carries no identity parameters", () => {
  const href = buildCompletedReviewExportHref(ROUND_ID);
  const params = new URL(href, "http://fundora.test").searchParams;
  assert.deepEqual([...params.keys()], ["fundingRoundId"]);
  assert.doesNotMatch(render(ROUND_ID), /programOfficer|ownerId|userId/i);
});
