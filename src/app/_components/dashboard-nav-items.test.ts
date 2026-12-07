import assert from "node:assert/strict";
import { test } from "node:test";
import { UserRole } from "../../generated/prisma/enums";
import { dashboardNavigationItems } from "./dashboard-nav-items";

test("provides distinct role navigation with only overview enabled", () => {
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
  assert.ok(
    [...programOfficerItems.slice(1), ...reviewerItems.slice(1)].every(
      (item) => item.comingSoon === true && item.href === undefined,
    ),
  );
});
