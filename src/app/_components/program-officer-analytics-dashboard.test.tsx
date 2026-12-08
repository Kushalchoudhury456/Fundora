import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ApplicationStatus } from "@/generated/prisma/enums";
import type { DashboardAnalytics } from "@/lib/dashboard-analytics/service";
import { ProgramOfficerAnalyticsDashboard } from "./program-officer-analytics-dashboard";

function analytics(
  overrides: Partial<DashboardAnalytics> = {},
): DashboardAnalytics {
  return {
    openApplicationCount: 6,
    overdueApplicationCount: 2,
    decisionReadyApplicationCount: 3,
    amountRequestedThisMonth: "12345678901234567890.2300",
    statusBreakdown: [
      { status: ApplicationStatus.SUBMITTED, count: 2 },
      { status: ApplicationStatus.ASSIGNED, count: 1 },
      { status: ApplicationStatus.UNDER_REVIEW, count: 2 },
      { status: ApplicationStatus.DECIDED, count: 1 },
    ],
    fundingRoundBreakdown: [
      {
        fundingRoundId: "round-a",
        fundingRoundName: "Spring Grant Round",
        count: 4,
      },
    ],
    weeklyDecisions: [
      { weekStart: "2026-10-19", count: 0 },
      { weekStart: "2026-10-26", count: 1 },
      { weekStart: "2026-11-02", count: 0 },
      { weekStart: "2026-11-09", count: 2 },
      { weekStart: "2026-11-16", count: 0 },
      { weekStart: "2026-11-23", count: 1 },
      { weekStart: "2026-11-30", count: 0 },
      { weekStart: "2026-12-07", count: 3 },
    ],
    ...overrides,
  };
}

function render(value: DashboardAnalytics = analytics()) {
  return renderToStaticMarkup(
    <ProgramOfficerAnalyticsDashboard analytics={value} />,
  );
}

test("renders all four KPIs and formats the exact decimal amount as USD", () => {
  const html = render();

  assert.match(html, /Open applications/);
  assert.match(html, /<dd[^>]*>6<\/dd>/);
  assert.match(html, /Overdue applications/);
  assert.match(html, /<dd[^>]*>2<\/dd>/);
  assert.match(html, /Decision-ready applications/);
  assert.match(html, /<dd[^>]*>3<\/dd>/);
  assert.match(html, /Amount requested this month \(USD\)/);
  assert.match(
    html,
    /<data value="12345678901234567890\.2300">\$12,345,678,901,234,567,890\.23<\/data>/,
  );
});

test("renders empty breakdown messages and zero-valued KPIs", () => {
  const emptyAnalytics = analytics({
    openApplicationCount: 0,
    overdueApplicationCount: 0,
    decisionReadyApplicationCount: 0,
    amountRequestedThisMonth: "0.00",
    statusBreakdown: [
      { status: ApplicationStatus.SUBMITTED, count: 0 },
      { status: ApplicationStatus.ASSIGNED, count: 0 },
      { status: ApplicationStatus.UNDER_REVIEW, count: 0 },
      { status: ApplicationStatus.DECIDED, count: 0 },
    ],
    fundingRoundBreakdown: [],
    weeklyDecisions: [
      { weekStart: "2026-10-19", count: 0 },
      { weekStart: "2026-10-26", count: 0 },
      { weekStart: "2026-11-02", count: 0 },
      { weekStart: "2026-11-09", count: 0 },
      { weekStart: "2026-11-16", count: 0 },
      { weekStart: "2026-11-23", count: 0 },
      { weekStart: "2026-11-30", count: 0 },
      { weekStart: "2026-12-07", count: 0 },
    ],
  });
  const html = render(emptyAnalytics);

  assert.match(html, /No active applications to break down\./);
  assert.match(
    html,
    /No active applications are associated with a funding round\./,
  );
  assert.match(html, /No decisions were recorded in these eight weeks\./);
  assert.equal((html.match(/<span>Week of /g) ?? []).length, 8);
  assert.match(html, /<data value="0\.00">\$0\.00<\/data>/);
  assert.equal((html.match(/<dd[^>]*>0<\/dd>/g) ?? []).length, 3);
});

test("shows all weekly buckets in chronological order and identifies the current partial week", () => {
  const weeks = [
    { weekStart: "2026-12-07", count: 3 },
    { weekStart: "2026-10-19", count: 0 },
    { weekStart: "2026-11-23", count: 1 },
    { weekStart: "2026-11-02", count: 0 },
    { weekStart: "2026-10-26", count: 1 },
    { weekStart: "2026-11-30", count: 0 },
    { weekStart: "2026-11-09", count: 2 },
    { weekStart: "2026-11-16", count: 0 },
  ];
  const html = render(analytics({ weeklyDecisions: weeks }));
  const rowLabels = [
    ...html.matchAll(/<span>Week of ([^<]+)<\/span>/g),
  ].map((match) => match[1]);

  assert.deepEqual(rowLabels, [
    "Oct 19, 2026",
    "Oct 26, 2026",
    "Nov 2, 2026",
    "Nov 9, 2026",
    "Nov 16, 2026",
    "Nov 23, 2026",
    "Nov 30, 2026",
    "Dec 7, 2026",
  ]);
  assert.equal(rowLabels.length, 8);
  assert.match(html, /Current week \(in progress\)/);
  assert.match(html, /0 decisions/);
  assert.match(html, /3 decisions/);
});

test("uses accessible section labels and visible status and round counts", () => {
  const html = render();

  assert.match(html, /aria-label="Application key metrics"/);
  assert.match(html, /aria-labelledby="status-breakdown-heading"/);
  assert.match(html, /aria-labelledby="funding-round-breakdown-heading"/);
  assert.match(html, /aria-labelledby="weekly-decisions-heading"/);
  assert.match(html, /Submitted<\/span><span[^>]*>2 applications<\/span>/);
  assert.match(html, /Spring Grant Round<\/span><span[^>]*>4 applications<\/span>/);
  assert.match(html, /<th[^>]*scope="col">Decisions<\/th>/);
});

test("renders supplied analytics values instead of sample dashboard data", () => {
  const html = render(
    analytics({
      openApplicationCount: 17,
      overdueApplicationCount: 8,
      decisionReadyApplicationCount: 11,
      amountRequestedThisMonth: "7.125",
      fundingRoundBreakdown: [
        {
          fundingRoundId: "actual-round",
          fundingRoundName: "Actual Round",
          count: 9,
        },
      ],
      weeklyDecisions: [
        { weekStart: "2026-12-07", count: 5 },
        { weekStart: "2026-10-19", count: 0 },
      ],
    }),
  );

  assert.match(html, /<dd[^>]*>17<\/dd>/);
  assert.match(html, /<dd[^>]*>8<\/dd>/);
  assert.match(html, /<dd[^>]*>11<\/dd>/);
  assert.match(html, /<data value="7\.125">\$7\.13<\/data>/);
  assert.match(html, /Actual Round/);
  assert.doesNotMatch(html, /Spring Grant Round/);
  assert.match(html, /5 decisions/);
});
