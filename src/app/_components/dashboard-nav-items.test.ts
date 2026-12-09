import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { UserRole } from "../../generated/prisma/enums";
import { DashboardNavigationView } from "./dashboard-navigation";
import { dashboardNavigationItems } from "./dashboard-nav-items";

test("shows only implemented navigation items for each role", () => {
  const programOfficerItems = dashboardNavigationItems[UserRole.PROGRAM_OFFICER];
  const reviewerItems = dashboardNavigationItems[UserRole.REVIEWER];

  assert.deepEqual(
    programOfficerItems.map((item) => item.label),
    [
      "Overview",
      "Applications",
      "Funding rounds",
      "Overdue alerts",
      "Analytics",
    ],
  );
  assert.deepEqual(
    reviewerItems.map((item) => item.label),
    ["Overview", "My Assignments", "Completed Reviews"],
  );
  assert.equal(programOfficerItems[0].href, "/program-officer");
  assert.equal(reviewerItems[0].href, "/reviewer");
  assert.equal(
    programOfficerItems[1].href,
    "/program-officer/applications",
  );
  assert.equal(
    programOfficerItems[2].href,
    "/program-officer/funding-rounds",
  );
  assert.equal(programOfficerItems[3].href, "/program-officer/overdue-alerts");
  assert.equal(programOfficerItems[4].href, "/program-officer/analytics");
  assert.equal(reviewerItems[1].href, "/reviewer/assignments");
  assert.equal(reviewerItems[2].href, "/reviewer/completed-reviews");

  const markup = renderToStaticMarkup(
    createElement(DashboardNavigationView, {
      role: UserRole.REVIEWER,
      activeItem: "overview",
    }),
  );
  assert.doesNotMatch(markup, /Coming soon|aria-disabled/);
});

test("renders the same accessible overdue count in mobile and desktop navigation", () => {
  const markup = renderToStaticMarkup(
    createElement(DashboardNavigationView, {
      role: UserRole.PROGRAM_OFFICER,
      activeItem: "overdue-alerts",
      overdueAlertCount: 7,
    }),
  );

  assert.match(markup, /class="dashboard-mobile-nav md:hidden"/);
  assert.match(markup, /<aside class="dashboard-sidebar">/);
  assert.equal(
    (markup.match(/href="\/program-officer\/overdue-alerts"/g) ?? []).length,
    2,
  );
  assert.equal(
    (markup.match(/aria-label="Overdue alerts, 7 overdue alerts"/g) ?? [])
      .length,
    2,
  );
  assert.equal((markup.match(/>7<\/span>/g) ?? []).length, 2);
});

test("does not show a zero badge but exposes the zero count accessibly", () => {
  const markup = renderToStaticMarkup(
    createElement(DashboardNavigationView, {
      role: UserRole.PROGRAM_OFFICER,
      activeItem: "overview",
      overdueAlertCount: 0,
    }),
  );

  assert.equal(
    (markup.match(/aria-label="Overdue alerts, 0 overdue alerts"/g) ?? [])
      .length,
    2,
  );
  assert.doesNotMatch(markup, />0<\/span>/);
});
