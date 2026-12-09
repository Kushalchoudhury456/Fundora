import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReviewerAssignmentListQuery } from "@/lib/reviews/validation";
import {
  ReviewerAssignmentControls,
  reviewerAssignmentsHref,
} from "./reviewer-assignment-controls";

const roundId = "00000000-0000-4000-8000-000000000040";
const query: ReviewerAssignmentListQuery = {
  page: 2,
  pageSize: 10,
  search: roundId,
  fundingRoundId: roundId,
  status: "UNDER_REVIEW",
  sort: "applicationReference",
  direction: "desc",
};

test("reviewer assignment links preserve search, filters, sort and page size", () => {
  const url = new URL(reviewerAssignmentsHref(query, 3), "http://fundora.test");

  assert.equal(url.pathname, "/reviewer/assignments");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    page: "3",
    pageSize: "10",
    sort: "applicationReference",
    direction: "desc",
    search: `APP-${roundId}`,
    fundingRoundId: roundId,
    status: "UNDER_REVIEW",
  });
  assert.equal(
    reviewerAssignmentsHref({ ...query, search: "", fundingRoundId: undefined, status: undefined }, 1).includes("search"),
    false,
  );
});

test("reviewer assignment controls render pagination links that keep the view", () => {
  const html = renderToStaticMarkup(
    createElement(ReviewerAssignmentControls, {
      query,
      fundingRounds: [{ id: roundId, name: "Spring Round" }],
      total: 35,
    }),
  );

  assert.match(html, /Page 2 of 4/);
  assert.match(html, /Previous/);
  assert.match(html, /Next/);
  assert.match(html, /page=3[^"]*sort=applicationReference/);
  assert.match(html, /Search assignments/);
  assert.match(html, /identity searches only match rounds without blind review/i);
  assert.match(html, /Spring Round/);
  assert.doesNotMatch(html, /reviewerId/);
});
