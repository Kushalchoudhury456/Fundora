# Submission

This submission summary reflects the implemented repository and the bounded verification evidence
recorded in the project documentation. Historical milestones and test runs remain in
[docs/daily-progress-log.md](docs/daily-progress-log.md).

## Five-day development schedule

This schedule reflects the updated five-day plan as of December 7, 2026. Day 1 work is not
independently verified in the repository history. Day 2 entries are limited to dated repository
evidence. The detailed daily record is in [docs/daily-progress-log.md](docs/daily-progress-log.md).

| Date / day | Planned work | Current status |
|---|---|---|
| December 5 / Day 1 | Project foundation, scope, setup, stack, environment, and folder structure. | Historical completion is unverified. |
| December 6 / Day 2 | Architecture, schema, migrations/constraints, and seed/demo data. | Repository setup, schema, and seed commits are dated December 6; no additional historical claims are made. |
| December 7 / Day 3 | R1–R4 core platform work and R5 reviewer assignments. | R1–R4 were completed, tested, committed, and pushed. R5 was in progress at this checkpoint; its implementation and functional checks, including manual browser checks and the separate disposable-branch removal-concurrency test, were completed later and are recorded under Day 4 in [docs/daily-progress-log.md](docs/daily-progress-log.md). DEC-011 was unverified at this historical checkpoint; I now confirm the related capacity work is complete and verified. |
| December 8 / Day 4 | R6 search/filter/sort/pagination; R7 bulk assignment/CSV; R8 analytics; R9 timeline/comments; R10 overdue alerts. | R5's functional workflow checks were completed, and R6–R8 were implemented and verified by the end of Day 4. I manually checked R5 due-date persistence and assignment removal, R6 reviewer search/filter/sort behavior, and R8 dashboard display and the tested Reviewer access restriction. DEC-011 was unverified at this historical checkpoint; I now confirm it is complete and verified. R9's final verification and R10 work continued on Day 5; see the detailed log. |
| December 9 / Day 5 | Deployment, environment verification, regression tests, evidence, final report, and submission. | R1–R10 are implemented, and I manually reviewed the deployed application against all ten goals; see the verification section below. I report a successful Vercel deployment and production migration. My production checks covered the public site, Program Officer login/dashboard, Funding Round management and Blind Review setting, and creation of a test Funding Round and application. A separate documentation pass opened the public URL to the sign-in page but did not attempt a production login. A database-free `npm test` run for that pass reported 403 total, 379 passed, 0 failed, and 24 skipped. These skips are opt-in database integration tests. |

## Links

- **GitHub repository:** https://github.com/Kushalchoudhury456/Fundora
- **Live application:** https://fundora-azure.vercel.app

## Notes for the reviewer

The live application opens to sign-in; there is no public account-registration flow. The supported
roles are Program Officer and Reviewer. A Program Officer can create or manage applications,
assign reviewers, follow reviews and conflicts, and record decisions. A Reviewer can open assigned
applications, declare a conflict, and save or complete a scored review. Reviewer access depends on
an assignment and is enforced server-side.

I verified Program Officer login, the Program Officer dashboard, Funding Round management, the
visible Blind Review setting, and creation of a separate production test Funding Round/application.
I also manually reviewed the deployed application against all ten mandatory goals. A separate
documentation pass opened the public URL to the sign-in page but did not attempt a login. My
manual review supports the reported application workflows; it does not claim exhaustive security,
API authorization, concurrency, or database-trigger testing. I have not separately verified
production Reviewer-side Blind Review masking. No hosting wake/sleep limitation was confirmed. I
created test records in production; I have not inspected or deleted them.

## Demo credentials

| Role | Email | Password |
|------|-------|----------|
| Program Officer | [maya.chen@fundora.test](mailto:maya.chen@fundora.test) | FundoraDemo!2026-Review |
| Program Officer | [luis.rivera@fundora.test](mailto:luis.rivera@fundora.test) | FundoraDemo!2026-Review |
| Reviewer | [amina.patel@fundora.test](mailto:amina.patel@fundora.test) | FundoraDemo!2026-Review |
| Reviewer | [marcus.green@fundora.test](mailto:marcus.green@fundora.test) | FundoraDemo!2026-Review |
| Reviewer | [laila.haddad@fundora.test](mailto:laila.haddad@fundora.test) | FundoraDemo!2026-Review |
| Reviewer | [ethan.chen@fundora.test](mailto:ethan.chen@fundora.test) | FundoraDemo!2026-Review |
| Reviewer | [sofia.alvarez@fundora.test](mailto:sofia.alvarez@fundora.test) | FundoraDemo!2026-Review |

These are development/demo seed accounts. The seed defines these email addresses and roles and
hashes the shared demo password in the format accepted by login verification. It creates the
password hash for new records but does not update an existing account's hash. I have not verified
that these accounts are present or usable in production.

## Stack

| Layer | Technology | Why |
|-------|---------------|-----|
| Frontend | Next.js 16.5.0, React 19.3.1, TypeScript 5.9.3, Tailwind CSS 4.3.3 | App Router UI, server rendering, typed code, and responsive styling |
| Backend | Next.js App Router Route Handlers and server-side domain services | Shared application runtime for API routes, validation, and server-side authorization |
| Database | Neon PostgreSQL | Relational storage for workflow, review, assignment, and audit records |
| ORM / adapter | Prisma ORM and Client 7.10.1; `@prisma/adapter-neon` 7.10.1; `@neondatabase/serverless` 1.2.2 | Typed PostgreSQL access using the Neon adapter |
| Hosting | Vercel | Hosts the Next.js application and production build |
| Authentication | Custom email/password authentication, salted Node.js `scrypt` hashes, database-backed sessions | Provides role-aware sessions without a third-party identity service |
| Testing | Node.js test runner, `tsx` 4.23.15, and opt-in PostgreSQL integration tests | Exercises validation, services, handlers, UI components, and selected database behavior |

Versions are resolved from `package-lock.json`. The implementation does not use shadcn/ui,
Recharts, or Zod.

## Goal checklist

All ten mandatory goals are **Complete** and **Verified**. The implementation is present, and I
manually reviewed the deployed application against each goal and confirmed the required
functionality works. The checklist
distinguishes implementation, automated evidence, and my manual browser verification; that review
does not claim exhaustive edge-case or security coverage. The separate DEC-011 concurrency check
for the five-active-assignment limit is also complete and verified; I am not adding a new test
count or detailed result beyond this confirmation.

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Authentication and RBAC | Complete — Verified | Database-backed sessions, server-side role/record checks, and automated tests are implemented. Prior browser checks covered Program Officer login/logout and protected-page redirects; I also included R1 in my manual review of all ten production goals. |
| 2 | Grant application management | Complete — Verified | Owner-scoped create/edit/archive/restore workflows, validation, and list/detail UI are implemented and tested. I created a test application in production and included R2 in my manual review; I did not separately record each CRUD action. |
| 3 | Reviews and conflicts of interest | Complete — Verified | Implemented; automated and recorded Neon integration checks passed; commit `d83557d`. I included R3 in my manual review of the deployed application. |
| 4 | Strict application status lifecycle | Complete — Verified | Implemented; automated and rollback-safe Neon lifecycle checks passed; commit `b39a4b6`. I included R4 in my manual review of the deployed application. |
| 5 | Reviewer assignments | Complete — Verified | Assignment creation/removal, due-date updates, capacity checks, and reviewer lists are implemented and covered by tests. I included the R5 assignment workflow in my manual production review and confirm the related DEC-011 concurrency work is complete and verified. I am not adding a new test count here. |
| 6 | Search, filtering, sorting, and pagination | Complete — Verified | Implemented and manually browser-verified. Reviewer search, filters, combined filters, and sorting were checked, along with Program Officer overdue-review and self-only owner filters, combinations with search/round/status/sorting, and totals across paginated results. Focused PostgreSQL tests also passed. |
| 7 | Bulk reviewer assignment and CSV export | Complete — Verified | Implemented and manually browser-verified; see the R7 implementation and verification notes in the daily log. |
| 8 | Dashboard analytics | Complete — Verified | The server-side analytics service, dashboard, and dedicated Neon integration test are implemented and verified; the read-only audit reconciled the recorded development data and dashboard screenshots were reviewed. I manually reviewed the production dashboard, but did not reconcile its metric values against production database records. The overdue metric includes archived applications per DEC-020. This does not claim every authorization path was tested. |
| 9 | Append-only timeline and comments | Complete — Verified | Implemented and manually browser-verified for Program Officer and Reviewer timeline pagination; automated and PostgreSQL verification passed. The daily log records remaining limits, including untested authorization scenarios and TRUNCATE behavior. |
| 10 | Overdue review alerts | Complete — Verified | Implemented and manually browser-verified under the revised DEC-002 policy: archived applications are excluded from overdue alerts; restoration makes an undismissed revision eligible again; dismissal remains effective through archive/restore for the same revision; a new overdue due-date revision can become eligible. Assignment and completed-review history remained intact. |

## Manual production verification

I manually reviewed the deployed application against each mandatory goal and confirmed the
required functionality works:

1. R1 — Authentication and role-based access.
2. R2 — Grant application management.
3. R3 — Reviewer evaluations and conflicts of interest.
4. R4 — Application status lifecycle.
5. R5 — Reviewer assignments.
6. R6 — Search, filtering, sorting, and pagination.
7. R7 — Bulk reviewer assignment and CSV export.
8. R8 — Program Officer dashboard analytics.
9. R9 — Timeline and comments.
10. R10 — Overdue review alerts.

This is my manual application-level verification, separate from the automated tests and earlier
development/Neon checks recorded above. It does not claim exhaustive API/security testing,
production-data reconciliation, or database-trigger coverage. I have not separately verified
production Reviewer-side identity masking for the
optional Blind Review feature.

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
of every possible identity leak. I report that production migrations were successfully applied
with `npx prisma migrate deploy`; this documentation pass did not query the production database's
migration table. My production manual review covered the mandatory Reviewer workflows but did not
separately verify production identity masking for this optional feature. Free-text aliases or
contextual details may still reveal identity, so blind review reduces exposure but does not
guarantee anonymity. Database-free automated test results and earlier TypeScript, targeted ESLint,
and build checks are recorded in the daily progress log.

## How much time did I actually spend?

I estimate that I spent approximately 15–18 hours across implementation, debugging, testing,
deployment, deployment verification, and documentation. I did not track hours by individual
session, so this is an overall estimate rather than a time-sheet total.

## What would I do next, with another 12 hours?

These are future enhancements and are not implemented. With another 12 hours, I would prioritize
them rather than promise to finish all three.
First, I would add email notifications for new assignments, approaching deadlines, and
overdue assignments, and test that completed or removed assignments do not receive stale
reminders. Next, I would add funding-round budget summaries for available, requested,
awarded, and remaining amounts. I would then let reviewers list their areas of expertise
and give Program Officers advisory suggestions for suitable reviewers, without assigning
reviewers automatically. Within 12 hours, I would aim to complete and test the notification
slice and, if time allows, a basic budget summary; expertise matching would be the next
milestone if it could not be completed and tested properly in that time.

## What am I least happy with in this codebase, and why?

I am least happy with how many reviewer-facing areas need to apply the same
identity-masking rules. Assignment lists, completed reviews, comments, and application
timelines each present related information, so keeping their projections consistent takes
care as the application grows. The blind-review behavior handles the scenarios I verified,
but I would centralize these rules further and add tests for more possible identity leaks
to make future changes easier to maintain. I see this as an ongoing consistency challenge,
not a known security vulnerability.
