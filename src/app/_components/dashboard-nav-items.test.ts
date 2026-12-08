import assert from "node:assert/strict";
import { test } from "node:test";
import { UserRole } from "../../generated/prisma/enums";
import { dashboardNavigationItems } from "./dashboard-nav-items";

test("enables implemented Program Officer navigation without changing reviewer items", () => {
  const programOfficerItems = dashboardNavigationItems[UserRole.PROGRAM_OFFICER];
  const reviewerItems = dashboardNavigationItems[UserRole.REVIEWER];

  assert.deepEqual(
    programOfficerItems.map((item) => item.label),
    ["Overview", "Applications", "Reviewers", "Assignments", "Analytics"],
  );
  assert.deepEqual(
    reviewerItems.map((item) => item.label),
    ["Overview", "My Assignments", "Completed Reviews", "Profile"],
  );
  assert.equal(programOfficerItems[0].href, "/program-officer");
  assert.equal(reviewerItems[0].href, "/reviewer");
  assert.equal(
    programOfficerItems[1].href,
    "/program-officer/applications",
  );
  assert.equal(programOfficerItems[1].comingSoon, undefined);
  assert.equal(programOfficerItems[4].href, "/program-officer/analytics");
  assert.equal(programOfficerItems[4].comingSoon, undefined);
  assert.equal(reviewerItems[1].href, "/reviewer/assignments");
  assert.equal(reviewerItems[1].comingSoon, undefined);
  assert.equal(reviewerItems[2].href, "/reviewer/completed-reviews");
  assert.equal(reviewerItems[2].comingSoon, undefined);
  assert.ok(
    [...programOfficerItems.slice(2, 4), ...reviewerItems.slice(3)].every(
      (item) => item.comingSoon === true && item.href === undefined,
    ),
  );
});
