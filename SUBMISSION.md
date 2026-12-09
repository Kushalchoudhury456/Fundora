# Submission

Fill this in and commit it. This is the first file we open.

## Five-day development schedule

This schedule reflects the updated five-day plan as of December 7, 2026. Day 1 work is not
independently verified in the repository history. Day 2 entries are limited to dated repository
evidence. The detailed daily record is in [docs/daily-progress-log.md](docs/daily-progress-log.md).

| Date / day | Planned work | Current status |
|---|---|---|
| December 5 / Day 1 | Project foundation, scope, setup, stack, environment, and folder structure. | Historical completion is unverified. |
| December 6 / Day 2 | Architecture, schema, migrations/constraints, and seed/demo data. | Repository setup, schema, and seed commits are dated December 6; no additional historical claims are made. |
| December 7 / Day 3 | R1–R4 core platform work and R5 reviewer assignments. | R1–R4 were completed, tested, committed, and pushed. R5 was in progress at this checkpoint; its remaining implementation and verification, including manual browser checks and the disposable-branch removal-concurrency test, were completed later and are recorded under Day 4 in [docs/daily-progress-log.md](docs/daily-progress-log.md). |
| December 8 / Day 4 | R6 search/filter/sort/pagination; R7 bulk assignment/CSV; R8 analytics; R9 timeline/comments; R10 overdue alerts. | R5–R8 were implemented and verified by the end of Day 4. I manually checked R5 due-date persistence and assignment removal, R6 reviewer search/filter/sort behavior, and R8 dashboard display and the tested Reviewer access restriction. R9's final verification and R10 work continued on Day 5; see the detailed log. |
| December 9 / Day 5 | Deployment, environment verification, regression tests, evidence, final report, and submission. | R1–R10 are implemented and have been manually browser-verified. R6's overdue-review and self-only owning-Program-Officer filters were verified in the browser. R10's revised DEC-002 archive/restore policy, overdue-alert dismissal persistence, due-date revision behavior, and preservation of assignment and completed-review history were verified. The database-free `npm test` run reported 381 total, 357 passed, 0 failed, and 24 skipped; TypeScript, targeted ESLint, diff check, and production build passed. Deployment and final submission remain outstanding; see [docs/daily-progress-log.md](docs/daily-progress-log.md). |

## Links

- **GitHub repository:** <public repo URL>
- **Live application:** <deployed URL>

## Notes for the reviewer

<Anything we should know before opening the link — e.g. your host sleeps when idle and the first
request can take up to a minute.>

## Demo credentials

| Role | Email | Password |
|------|-------|----------|
| <role 1> | | |
| <role 2> | | |

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | | |
| Backend | | |
| Database | | |
| Hosting | | |

## Goal checklist

All ten mandatory goals are implemented and have been manually browser-verified. Individual implementation and supporting evidence are summarized below.

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Authentication and RBAC | Complete | Implemented and manually browser-verified; automated tests passed; commit `5bffc2e`. |
| 2 | Grant application management | Complete | Implemented and manually browser-verified; automated tests passed; commit `0ed1fef`. |
| 3 | Reviews and conflicts of interest | Complete | Implemented and manually browser-verified; automated tests passed; commit `d83557d`. |
| 4 | Strict application status lifecycle | Complete | Implemented and manually browser-verified; automated tests passed; commit `b39a4b6`. |
| 5 | Reviewer assignments | Complete | Implemented and manually browser-verified, including due-date persistence and removal; the Neon removal-concurrency test also passed on a disposable branch. DEC-011's separate five-active-assignment concurrency verification remains a distinct additional check; details are in the daily log. |
| 6 | Search, filtering, sorting, and pagination | Complete | Implemented and manually browser-verified. Reviewer search, filters, combined filters, and sorting were checked, along with Program Officer overdue-review and self-only owner filters, combinations with search/round/status/sorting, and totals across paginated results. Focused PostgreSQL tests also passed. |
| 7 | Bulk reviewer assignment and CSV export | Complete | Implemented and manually browser-verified; see the R7 implementation and verification notes in the daily log. |
| 8 | Dashboard analytics | Complete | Implemented and manually browser-verified. Dedicated Neon integration and dashboard display checks passed, and the documented Reviewer direct-navigation restriction was tested. This does not claim every authorization path was tested. |
| 9 | Append-only timeline and comments | Complete | Implemented and manually browser-verified for Program Officer and Reviewer timeline pagination; automated and PostgreSQL verification passed. The daily log records remaining limits, including untested authorization scenarios and TRUNCATE behavior. |
| 10 | Overdue review alerts | Complete | Implemented and manually browser-verified under the revised DEC-002 policy: archived applications are excluded from overdue alerts; restoration makes an undismissed revision eligible again; dismissal remains effective through archive/restore for the same revision; a new overdue due-date revision can become eligible. Assignment and completed-review history remained intact. |

## How much time did you actually spend?

## What would you do next, with another 12 hours?

## What are you least happy with in this codebase, and why?
