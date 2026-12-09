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
| December 9 / Day 5 | Deployment, environment verification, regression tests, evidence, final report, and submission. | R1–R10 are implemented; browser verification is limited to the scenarios recorded below and in [docs/daily-progress-log.md](docs/daily-progress-log.md). R6's overdue-review and self-only owning-Program-Officer filters were verified in the browser. R10's revised DEC-002 archive/restore policy, overdue-alert dismissal persistence, due-date revision behavior, and preservation of assignment and completed-review history were verified. An earlier database-free `npm test` run reported 381 total, 357 passed, 0 failed, and 24 skipped. A separate later full database-free run reported 388 total, 364 passed, 0 failed, and 24 skipped; these are distinct runs. TypeScript, targeted ESLint, diff check, and production build passed as recorded in the daily log. Deployment and final submission remain outstanding. |

## Links

- **GitHub repository:** https://github.com/Kushalchoudhury456/Fundora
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

All ten mandatory goals are implemented. The browser checks described below and in the daily log are bounded to their recorded scenarios and do not claim exhaustive workflow coverage.

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Authentication and RBAC | Complete | Implemented and manually browser-verified; automated tests passed; commit `5bffc2e`. |
| 2 | Grant application management | Complete | Implemented and manually browser-verified; automated tests passed; commit `0ed1fef`. |
| 3 | Reviews and conflicts of interest | Complete | Implemented; automated and recorded Neon integration checks passed; commit `d83557d`. The inspected records do not specify a separate manual browser scenario for this requirement. |
| 4 | Strict application status lifecycle | Complete | Implemented; automated and rollback-safe Neon lifecycle checks passed; commit `b39a4b6`. The inspected records do not specify a separate manual browser scenario for this requirement. |
| 5 | Reviewer assignments | Complete | Implemented and manually browser-verified, including due-date persistence and removal; the Neon removal-concurrency test also passed on a disposable branch. The Reviewer and Due date controls in the Program Officer Applications workflow were also browser-verified aligned. DEC-011's separate five-active-assignment concurrency verification remains a distinct additional check; details are in the daily log. |
| 6 | Search, filtering, sorting, and pagination | Complete | Implemented and manually browser-verified. Reviewer search, filters, combined filters, and sorting were checked, along with Program Officer overdue-review and self-only owner filters, combinations with search/round/status/sorting, and totals across paginated results. Focused PostgreSQL tests also passed. |
| 7 | Bulk reviewer assignment and CSV export | Complete | Implemented and manually browser-verified; see the R7 implementation and verification notes in the daily log. |
| 8 | Dashboard analytics | Complete | Implemented and manually browser-verified. Dedicated Neon integration and dashboard display checks passed, and the documented Reviewer direct-navigation restriction was tested. A December 9 read-only record audit confirmed 8 open, 4 overdue (3 active, 1 archived), 1 decision-ready, and $25,000.00 requested this month; status counts (2/3/3/4) and funding-round counts (3/4/4/1) each reconcile to 12 active applications. The monthly amount matched an independent SQL aggregate, and weekly decisions were checked against records. The overdue metric includes archived applications per DEC-020; this is a minor UX clarity observation, not a calculation discrepancy. This does not claim every authorization path was tested. |
| 9 | Append-only timeline and comments | Complete | Implemented and manually browser-verified for Program Officer and Reviewer timeline pagination; automated and PostgreSQL verification passed. The daily log records remaining limits, including untested authorization scenarios and TRUNCATE behavior. |
| 10 | Overdue review alerts | Complete | Implemented and manually browser-verified under the revised DEC-002 policy: archived applications are excluded from overdue alerts; restoration makes an undismissed revision eligible again; dismissal remains effective through archive/restore for the same revision; a new overdue due-date revision can become eligible. Assignment and completed-review history remained intact. |

## Optional reviewer experience

I implemented per-Funding-Round blind review through the Program Officer Funding Rounds page and
server-protected create/update APIs. `FundingRound.blindReviewEnabled` is a Boolean that defaults
to `false`; the migration gives existing rounds that default, preserving the normal
identity-visible reviewer experience unless a Program Officer enables blind review for a round.
For blind rounds, server-side reviewer projections for assignment lists, application details, and
completed reviews omit applicant organization and contact email. Lists use generic application
references for display and identity-safe search/sorting. Reviewer-visible review comments and
timeline comments redact known applicant identifiers case-insensitively and email-shaped text at
read time; comments in either mode omit author metadata and mask known author names/emails.
Reviewer conflict declarations remain assignment-scoped and their response does not return
applicant identity. Program Officers retain full applicant and reviewer identity visibility.
Stored comments and append-only history are not rewritten.

Blind review reduces identity exposure but cannot guarantee anonymity: the schema has no structured
contact-name field, and free text may contain aliases or identifying contextual details. The
additive migration was generated and applied to a temporary Neon verification branch, and migration
status was checked with all six migrations up to date. In the browser, I tested the Program Officer
Funding Rounds page, enabled blind review for a test round, and assigned a test application to a
Reviewer. In that flow, the Reviewer saw masked applicant identity and comments without author
identity; I also checked completed-review behavior. The Program Officer retained applicant and
reviewer identity visibility, and a non-blind round retained the normal identity-visible Reviewer
experience.

These are scoped temporary-branch and browser checks, not exhaustive API testing or verification
of every possible identity leak. The temporary verification is not a production deployment.
Database-free automated test runs, TypeScript, targeted ESLint, and production build checks are
recorded in the daily progress log. Free-text aliases or contextual details may still reveal
identity, so blind review reduces exposure but does not guarantee anonymity.

## How much time did you actually spend?

I have not tracked the actual hours. [Insert my owner-confirmed estimate after deployment, including implementation, debugging, testing, deployment, deployment verification, and documentation.] Deployment and production verification are not yet complete.

## What would you do next, with another 12 hours?

I would prioritize these features rather than promise to finish all three in 12 hours.
First, I would add email notifications for new assignments, approaching deadlines, and
overdue assignments, and test that completed or removed assignments do not receive stale
reminders. Next, I would add funding-round budget summaries for available, requested,
awarded, and remaining amounts. I would then let reviewers list their areas of expertise
and give Program Officers advisory suggestions for suitable reviewers, without assigning
reviewers automatically. Within 12 hours, I would aim to complete and test the notification
slice and, if time allows, a basic budget summary; expertise matching would be the next
milestone if it could not be completed and tested properly in that time.

## What are you least happy with in this codebase, and why?

I am least happy with how many reviewer-facing areas need to apply the same
identity-masking rules. Assignment lists, completed reviews, comments, and application
timelines each present related information, so keeping their projections consistent takes
care as the application grows. The blind-review behavior handles the scenarios I verified,
but I would centralize these rules further and add tests for more possible identity leaks
to make future changes easier to maintain. I see this as an ongoing consistency challenge,
not a known security vulnerability.
