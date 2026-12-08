# Daily Progress Log

This log follows the user-provided five-day development timeline, which replaces the previous
six-day plan. I will update actual outcomes, pending work, verification evidence, and status as
requirements or meaningful implementation steps are completed. A planned target is not marked
complete without supporting evidence.

## Official five-day plan

**Technology stack:** Next.js 16, React 19, TypeScript, Tailwind CSS, Prisma 7, Neon PostgreSQL,
Git, and GitHub.

| Date / day | Planned targets (user-provided) | Actual work completed (verified) | Pending / carry-forward | Verification evidence | Completion status |
|---|---|---|---|---|---|
| December 5, 2026 / Day 1 | Project idea, objectives and scope; initial project setup and GitHub repository; technology-stack selection; development environment and folder structure. | I have no repository evidence dated December 5, so I do not claim these individual targets were completed that day. | Historical work for this date is not independently verified. | The earliest commit currently in Git history is dated December 6, 2026 (`5d308b4`). | Historical completion unverified. |
| December 6, 2026 / Day 2 | System architecture; database schema and relationships; migrations and constraints; database seed and demo data. | Git history records project/setup and architecture work, schema and integrity work, and deterministic seed work dated December 6. This confirms those repository changes, but does not independently verify every planned activity or when migrations were applied. | No additional Day 2 outcome is asserted beyond the cited repository evidence. | Commits include `5d308b4` (initial project and architecture), `00f6738` (development environment), `2e2fa63` and `a2a9b34` (schema and database safeguards), and `ed79d19` (seed data). | Repository evidence recorded; no unsupported per-task completion claims. |
| December 7, 2026 / Day 3 | R1 Authentication and RBAC; shared dashboard shell; R2 grant application management; R3 reviews and COI; R4 strict application status lifecycle; R5 reviewer assignments. | R1–R4 are implemented, tested, committed, and pushed. R5 Step 1 standardized review mutations to lock the application row before the reviewer row; it is implemented, validated, committed, and pushed. R5 Step 2 assignment creation/listing and capacity enforcement are committed and pushed. I committed R5 Step 3 backend due-date updates, revision increments, append-only `DUE_DATE_CHANGED` events, and the additive migration locally as `5fc5261`; it has not been pushed, and I have not applied the migration to Neon. I committed R5 Step 4 backend removal service/repository locally as `e311402`; it has not been pushed, and no removal migration was needed. R5 Step 5 Program Officer assignment APIs and handler tests are committed locally as `d6ad908`; they have not been pushed. For Step 6, I added assignment history and management controls to the Program Officer application detail page, with active reviewer choices and advisory capacity counts loaded server-side. The existing assignment APIs remain the mutation path. Reviewer due dates were already displayed in reviewer list and detail views. | As of the end of this earlier verification stage, R5 remained incomplete: the migration and live due-date/removal-concurrency verification were outstanding. The migration and due-date verification were subsequently completed on December 8, 2026, and live removal-concurrency verification was completed later that day (see the December 8 row). R6–R10 remain planned. | Git commits: R1 `5bffc2e`; dashboard shell `633a4b8`; R2 `0ed1fef`; R3 `d83557d`; R4 `b39a4b6`; R5 Step 1 `375fd1b`; Step 2 `34781ca` (verified as `master` and `origin/master`); Steps 3–5 `5fc5261`, `e311402`, and `d6ad908` are local commits not pushed. Step 1 validation: `npm test` reported 90 passed, 0 failed, 6 skipped; the opt-in Neon review integration run passed 3 tests; `npx tsc --noEmit`, targeted ESLint, and `npm run build` passed. Step 2 validation: `npm test` reported 111 passed, 0 failed, 0 skipped; the opt-in Neon assignment rollback integration test passed 1 test; `npx tsc --noEmit` and targeted ESLint passed. Step 3 historical verification: `npm test` reported 120 total, 119 passed, 0 failed, and 1 skipped; the skipped due-date rollback probe requires the pending migration. I independently ran `npx tsc --noEmit`, `npm run lint`, and `npm run build`; all completed successfully. Earlier Copilot-reported Step 3 checks: focused assignment tests reported 21 passed, 0 failed; opt-in Neon tests reported 2 passed, 1 skipped because the migration is pending; Prisma validation and `git diff --check` were reported as passed. Step 4 verification: focused assignment service tests passed 24, 0 failed; `npm test` reported 128 total, 127 passed, 0 failed, and 1 skipped. The Neon assignment-removal and timeline rollback integration test passed; the sole skipped test was the Neon due-date revision/timeline rollback probe because the `DUE_DATE_CHANGED` migration has not yet been applied. TypeScript, ESLint, and production build passed. Step 5 historical verification: focused assignment service and handler tests passed 33, 0 failed; `npm test` reported 137 total, 136 passed, 0 failed, and 1 skipped. The only skipped test was the Neon due-date revision/timeline rollback probe, pending application of `DUE_DATE_CHANGED`. TypeScript, ESLint, and production build passed. Step 6: focused UI tests passed 9, 0 failed; `npm test` reported 146 total, 136 passed, 0 failed, and 10 skipped. The skipped tests are opt-in Neon integration probes. `npx tsc --noEmit`, `npm run lint`, and `npm run build` passed. I did not perform browser testing or live Neon verification, and I have not applied the migration to Neon. | In progress: R1–R4 complete; R5 partially implemented and incomplete. |
| December 8, 2026 / Day 4 | Complete the remaining mandatory requirements only: R6 server-side search, filtering, sorting, and pagination; R7 bulk reviewer assignment and CSV export; R8 dashboard analytics; R9 append-only timeline and comments; R10 overdue alerts. | R6 is complete and verified (see the R6 snapshot row): Program Officer list sorting (allowlisted, deterministic `id` tie-break) and the Reviewer active assignment list (search, funding-round and status filters, sorting, pagination with totals, session-derived reviewer identity, COI and eligibility rules retained). I manually verified reviewer search, filters, combined filters, organization sorting and descending order in the browser, and both PostgreSQL integration tests (Program Officer sorting; Reviewer assignment list) passed, 1 passed, 0 failed, 0 skipped each. R7–R10 not started. On R5, the development Neon branch had all migrations, including `DUE_DATE_CHANGED`, applied, and all four assignment Neon integration tests passed. During browser verification, the due-date `PATCH` returned HTTP 500. I added diagnostic-only server-side logging to the assignment handlers (no business-logic, route, schema, migration, or frontend changes) with focused handler tests. The cause was environment-related: the new PowerShell session had empty `DATABASE_URL` and `DIRECT_URL` values. I restored both by setting them to the development Neon branch connection string in that PowerShell session; I did not modify `.env`. Browser verification then succeeded: I updated Ethan Chen's assignment due date from December 15 to December 16, 2026, and after refreshing the page the new date persisted and the due-date revision increased from 1 to 2. The latest full regression run reported 150 tests passed, 0 failed, 0 skipped, including all four assignment Neon integration tests. `npx tsc --noEmit`, `npm run lint`, and `npm run build` all passed after the diagnostic changes. | R7–R10 remain pending. For R5, the diagnostic commit `54af042` is pushed, and all five R5 commits are on `origin/master`; local `master` and `origin/master` were synchronized with a clean working tree immediately after that push. Live removal-concurrency verification had no recorded evidence at the earlier stages; I completed it later on December 8 (see the latest verified results). I implemented an opt-in PostgreSQL concurrency test for assignment removal (`npm run test:concurrency`, requires `FUNDORA_DATABASE_INTEGRATION=1`, `FUNDORA_DATABASE_CONCURRENCY=1` and a host guard for the disposable Neon branch). I then ran it on December 8, 2026 against the disposable Neon branch `fundora-r5-concurrency-test` (parent `development`) and it passed. The test and its `test:concurrency` package script were committed and pushed in `2bb6b50` (`test(r5): verify concurrent assignment removal`). The separate manual DELETE request-body fix, its tests and its documentation were later committed and pushed in `d4196b7`. The test intentionally committed fixture records to that branch because append-only history prevents row cleanup, so the branch needed to be deleted afterwards. The test run itself and the branch deletion are separate events: the test passed on the disposable branch, and I subsequently deleted the branch on December 8, 2026. I checked the Neon console and only the `production` and `development` branches remained. Before that run, the only checks were `npx tsc --noEmit`, targeted ESLint, and a run without the flags that skipped it. The supplied Day 4 target list does not specify a date for the remaining R5 work, which is still a carry-forward item. | Latest verified results (Dec 8): the earlier full run of `npm test` reported 150 passed, 0 failed, 0 skipped (that result predates the concurrency test; it is not a result for the current file set). After I added the opt-in concurrency test, I ran `npm run test:concurrency` without the opt-in flags as a discovery check only: the test was discovered and skipped, and no database was contacted. Four assignment Neon integration tests passed in the earlier run; `npx tsc --noEmit`, `npm run lint`, and `npm run build` passed; browser due-date update persisted with revision 1 to 2. Real concurrency test (Dec 8, run separately on the disposable branch `fundora-r5-concurrency-test`): `Neon concurrent-removal-race: one removal wins across separate backends` reported 1 test, 1 passed, 0 failed, 0 skipped, about 10.96 s total (test about 10.41 s). Its assertions passed: separate PostgreSQL backends for transactions A and B and the observer; PostgreSQL lock observation showed B blocked by A on the application-row lock; A's removal succeeded; B rejected with `AssignmentNotRemovableError`; the episode remained in history with `removedAt` set and `completedAt` null; exactly one `REVIEWER_REMOVED` event existed for the episode with the expected actor, application and reason. I did not record any other test results from that run. The diagnostic change is committed as `54af042` and pushed; the concurrency test and its package script are committed and pushed in `2bb6b50`, and the manual DELETE request-body fix is committed and pushed in `d4196b7`. Latest R6 verification (Dec 8): the Program Officer sorting and Reviewer assignment-list PostgreSQL integration tests each passed (1 passed, 0 failed, 0 skipped); the latest full `npm test` reported 171 total, 170 passed, 0 failed, 1 skipped (the opt-in concurrent-removal race test); `npx tsc --noEmit`, `npm run lint` and `npm run build` passed. | Complete: R1–R6 complete and verified; R5 temporary branch `fundora-r5-concurrency-test` deleted (verified in the Neon console); R7–R10 pending. |
| December 9, 2026 / Day 5 | Production deployment; environment configuration and deployment verification; full regression testing and bug fixes; screenshots and evidence; final report and documentation; final submission. | Not started as of this log. | Deployment, verification, screenshots/evidence, final report, and submission remain pending. | No Day 5 implementation or verification evidence yet. | Planned. |

## Requirement status snapshot

| Requirement | Status at current work checkpoint | Evidence / remaining work |
|---|---|---|
| R1 Authentication and RBAC | Complete | Commit `5bffc2e`; tested and pushed. |
| Shared dashboard shell | Complete | Commit `633a4b8`; tested and pushed. |
| R2 Grant application management | Complete | Commit `0ed1fef`; tested and pushed. |
| R3 Reviews and COI | Complete | Commit `d83557d`; tested and pushed. |
| R4 Strict application status lifecycle | Complete | Commit `b39a4b6`; tested and pushed. |
| R5 Reviewer assignments | Complete | **Final state (Dec 8):** R5 implementation, functional verification and concurrency verification are complete. The DELETE request-body fix is committed and pushed in `d4196b7 fix(assignments): send empty JSON body on removal`; the concurrency test and its package script are committed and pushed in `2bb6b50`; the disposable Neon branch `fundora-r5-concurrency-test` was deleted on December 8, 2026 and the Neon console showed only `production` and `development` remaining. The notes below are chronological and some describe earlier states. **Manual regression defect (Dec 8), fixed and browser-verified:** my first browser removal attempt failed with "This action does not accept assignment fields." and the assignment stayed Active. Cause: the UI sent DELETE with no body or content type, and the handler's empty-body check does not treat that as empty in the Next.js runtime. Fix: the frontend now sends an explicit empty JSON object with `Content-Type: application/json`; backend validation is unchanged and still rejects fields and non-JSON bodies. I added component and handler tests. Automated verification: focused handler and component tests 24 passed, 0 failed; `npm test` 158 total, 147 passed, 0 failed, 11 skipped (opt-in database tests); `npx tsc --noEmit`, `npm run lint` and `npm run build` passed. After the fix, browser removal succeeded: the assignment showed Removed, and after a refresh it remained Removed with its history and due date preserved. The Neon integration test passed and verified that COI removal preserves an incomplete review draft. I did not independently verify whether Amina's specific manually tested assignment had a pre-existing draft. The fix was uncommitted at that point (since committed and pushed in `d4196b7`). The temporary Neon branch `fundora-r5-concurrency-test` was deleted on December 8, 2026; I verified in the Neon console that only the `production` and `development` branches remained. Details below remain current except where this note applies. **Latest verified state (Dec 8):** R5 implementation and functional verification are complete. The development Neon branch has all migrations, including `DUE_DATE_CHANGED`, applied. The latest full regression run reported 150 tests passed, 0 failed, 0 skipped, including all four assignment Neon integration tests; `npx tsc --noEmit`, `npm run lint`, and `npm run build` passed after the diagnostic changes. The earlier due-date `PATCH` HTTP 500 came from empty `DATABASE_URL` and `DIRECT_URL` values in a new PowerShell session; I restored both from the development Neon connection string in that session and did not modify `.env`. Browser verification then showed that updating Ethan Chen's assignment due date from December 15 to December 16, 2026 succeeded, persisted after a page refresh, and increased the due-date revision from 1 to 2. The diagnostic-only logging change in `src/lib/assignments/handlers.ts` and `handlers.test.ts` is committed as `54af042` and pushed; all five R5 commits are on `origin/master`, and local `master` and `origin/master` were synchronized with a clean working tree immediately after that push. Removal-concurrency verification is complete: on December 8, 2026 I ran the opt-in test on the disposable branch `fundora-r5-concurrency-test` (parent `development`) and it reported 1 test, 1 passed, 0 failed, 0 skipped (about 10.96 s total). It confirmed separate PostgreSQL backends, observed B blocked by A on the application-row lock, A's removal succeeding, B rejecting with `AssignmentNotRemovableError`, the episode kept in history with `removedAt` set and `completedAt` null, and exactly one `REVIEWER_REMOVED` event with the expected actor, application and reason. The test intentionally committed fixture records to that branch because append-only history prevents row cleanup, so the branch needed to be deleted afterwards; I deleted it later on December 8, 2026 (now deleted, verified in the Neon console). The test and its `test:concurrency` package script were committed and pushed in `2bb6b50`. At that point the separate manual DELETE request-body fix, its tests and its related documentation were still uncommitted; they were later committed and pushed in `d4196b7`. R5 implementation and manual regression verification are complete. **Historical step notes (superseded by the latest state above):** Steps 1 and 2 are implemented, validated, committed, and pushed in `375fd1b` and `34781ca`. Step 3 due-date service, revision increment, append-only event, migration, and tests are committed locally as `5fc5261` but not pushed; the migration has not been applied to Neon. Step 4 backend removal service/repository and focused tests are committed locally as `e311402` but not pushed; it reuses `REVIEWER_REMOVED` and needs no migration. Step 3 historical `npm test` result remains 120 total, 119 passed, 0 failed, 1 skipped. Step 4 verification: focused assignment service tests 24 passed, 0 failed; `npm test` 128 total, 127 passed, 0 failed, 1 skipped. The Neon assignment-removal and timeline rollback integration test passed; the sole skipped test was the due-date rollback probe because the migration has not been applied. Step 5 APIs and tests are committed locally as `d6ad908` but not pushed; historical verification was 33 focused assignment service/handler tests passed and `npm test` 137 total, 136 passed, 0 failed, 1 skipped. Step 6 adds Program Officer assignment history, creation, due-date update, and confirmed removal controls to application details. Focused UI tests passed 9, 0 failed; the Step 6 `npm test` run (historical, not the latest) reported 146 total, 136 passed, 0 failed, and 10 skipped (opt-in Neon integration probes). TypeScript, ESLint, and production build passed. At Step 6, I had not run browser tests or live Neon verification and had not applied `DUE_DATE_CHANGED`; later Dec 8 verification is recorded above. |
| R6 Search, filtering, sorting, and pagination | Complete (implemented and verified) | **Latest verified state (Dec 8):** Program Officer list: the existing server-side search, filters and pagination are retained, and R6 added allowlisted server-side sorting by `createdAt`, `submissionDate`, `amountRequested`, `organizationName` and `status` with deterministic `id` tie-breaking. Reviewer active assignment list: I implemented server-side search, funding-round and status filters, sorting by `dueDate`, `assignedAt`, `organizationName` and `status`, and pagination with totals. Reviewer identity comes from the authenticated session, not the query string, and the existing eligibility and COI restrictions remain enforced. Empty `fundingRoundId` and `status` form values are treated as omitted filters. Verification: I manually verified reviewer search, filters, combined filters, organization sorting and descending order in the browser. The Program Officer sorting PostgreSQL integration test passed (1 passed, 0 failed, 0 skipped) and the Reviewer assignment-list PostgreSQL integration test passed (1 passed, 0 failed, 0 skipped). The latest full `npm test` reported 171 total, 170 passed, 0 failed, 1 skipped (the skipped test is the opt-in concurrent-removal race test, not a failure); `npx tsc --noEmit`, `npm run lint` and `npm run build` passed. Not separately verified: `%`/`_` handling in `contains`. **Chronological notes (earlier stages, superseded by the latest state above):** After a read-only audit, I implemented Step 1 only: validated `sort`/`direction` for the Program Officer application list (allowlist `createdAt`, `submissionDate`, `amountRequested`, `organizationName`, `status`; default `createdAt` desc; `id` ascending tie-breaker; database-side ordering; UI controls and links preserve the sort). It is uncommitted. Verification I ran: focused validation/service/handler tests 42 total, 39 passed, 0 failed, 3 skipped; `npm test` 156 total, 145 passed, 0 failed, 11 skipped (skips are opt-in database tests); `npx tsc --noEmit`, `npm run lint` and `npm run build` passed. Limits: the service test's in-memory repository only simulates the sort, so the real Prisma ordering is checked only through the `buildApplicationOrderBy` unit test; At that point I had run no database-backed sort test. **Update:** I then added an opt-in, rolled-back PostgreSQL sort test (`src/lib/grant-applications/prisma-repository.integration.test.ts`, development-host guard, covers all five fields in both directions, `id` tie-breaks, `skip`/`take` pagination across ties, and a status filter). I have only run it without the flag (skipped); `npm test` 159 total, 147 passed, 0 failed, 12 skipped; tsc, lint and build passed. It has not been run against the database, so the real PostgreSQL ordering remains unverified. My first real run failed with a Prisma interactive-transaction timeout (5 s default, about 5.3 s reached) from the many sequential queries, so I adjusted the test harness only: one `createMany` for the fixtures and an explicit 30 s `timeout` (10 s `maxWait`) scoped to that test's transaction; assertions and the development-host guard are unchanged. After the adjustment: file without the flag skipped (1 skipped); `npm test` 159 total, 147 passed, 0 failed, 12 skipped; tsc, lint and build passed; I have not re-run it against the database. Pending: the wildcard-character handling check for `contains`; the `%`/`_` check remains open. (Update: the later Program Officer PostgreSQL run passed; see the latest verified state above.) **R6 Step 2 (Reviewer active assignment list):** I implemented server-side search by organization, funding-round and status filters, sorting by due date, assignment date, organization and status in both directions with an `id` tie-breaker, and bounded pagination with a total count, with controls that preserve the parameters. The reviewer identity comes only from the session, `reviewerId` in the query is rejected with 400, and the existing eligibility and COI exclusion rules are unchanged. I did not change R5 workflows, the Completed Reviews page, the schema or seed data. Verification I ran: `npm test` 168 total, 156 passed, 0 failed, 12 skipped; `npx tsc --noEmit`, `npm run lint` and `npm run build` passed; `git diff --check` clean. Not done: a database-backed reviewer-list test and browser testing; the service test's in-memory repository only simulates filtering and sorting. Uncommitted. **Form fix:** a review found that the filter form submits empty `fundingRoundId` and `status` for "All", which my parser rejected; the parser now treats both empty values as omitted filters while still rejecting invalid non-empty, repeated and unknown parameters. Re-run: focused tests 22 passed; `npm test` 170 total, 158 passed, 0 failed, 12 skipped; tsc, lint and build passed; `git diff --check` clean. No browser verification. **PostgreSQL test:** I added an opt-in, rolled-back reviewer-list test (`src/lib/reviews/assignment-list.integration.test.ts`, development-host guard on `DATABASE_URL` and `DIRECT_URL`, test-local 90 s timeout) that runs the repository's real query builders through the transaction client; I extracted `buildReviewerAssignmentListQueries` and `toReviewerAssignmentPage` for this without changing behaviour. Implementation done; unit tests passed; browser verification not done; **PostgreSQL verification not done** (I have only run it without the flag, where it is skipped). Checks after adding it: `npm test` 171 total, 158 passed, 0 failed, 13 skipped; tsc, lint and build passed; `git diff --check` clean. |
| R7 Bulk assignment and CSV export | Complete | Bulk assignment and completed-review CSV export are implemented and verified. Final evidence is recorded below. |
| R8 Dashboard analytics | Implemented; live database, dashboard display, and tested Reviewer direct-access restriction verified | I implemented the owner-scoped analytics backend and dashboard. The corrected dedicated development Neon integration test passed (1 passed, 0 failed, 0 skipped), including actual queries, cross-owner isolation, rollback, and fixture-cleanup verification. Screenshots reviewed the four KPIs, status and funding-round breakdowns, and eight weekly decision buckets. In an authenticated Reviewer session, direct navigation to `/program-officer/analytics` redirected to Reviewer Overview. This verifies that tested access restriction, not every possible role or authorization scenario. |
| R9 Append-only timeline and comments | Implemented and verified | **Current state (Dec 9):** The implementation is integrated into both detail pages, with encrypted cursors, owner/reviewer access checks, COI eligibility, append-only comments, and keyset pagination. Five focused test suites reported 39 passed, 0 failed, 0 skipped. The full database-independent regression reported 342 total, 321 passed, 0 failed, and 21 skipped. Real PostgreSQL pagination verification on a disposable Neon branch passed 13 checks. The PostgreSQL append-only integration test passed (1 passed, 0 failed, 0 skipped). Browser verification included the Load Older action, plus the Program Officer and Reviewer scenarios recorded below. `npx tsc --noEmit`, `npm run lint`, `npm run build`, and `git diff --check` passed. The disposable Neon branch was deleted and the normal development environment restored. Not every authorization scenario or TRUNCATE behavior was tested. |
| R10 Overdue alerts | Not started | Planned for Day 4. |

After R1–R10 are implemented and verified, I will assess remaining time separately. No additional
requirements are scheduled or included in this plan.

## R7 final implementation and verification (December 8, 2026)

I implemented bulk reviewer assignment for an authenticated Program Officer. The server discovers
eligible applications for the selected funding round and does not accept application IDs or an
officer ID from the client. A request is limited to 50 eligible applications and five reviewers
(250 possible pairs). The service processes pairs sequentially in independent transactions and
returns per-pair success or refusal results. It retains the existing ownership, lifecycle,
reviewer-eligibility, COI, duplicate, capacity, and completed-review safeguards. Each successful
assignment writes its `REVIEWER_ASSIGNED` timeline event transactionally.

I added `POST /api/applications/bulk-assignments` and the Program Officer bulk assignment panel.
The panel works independently of application-list filters, sorting, and pagination and is not shown
in the archived view.

I also implemented `GET /api/program-officer/completed-reviews/export` and its download control.
The query scopes through application ownership, includes archived applications, selects completed
reviews only, and optionally filters by funding round. Exports are limited to 5,000 rows; overflow
is rejected rather than truncated. The CSV serializer protects text cells against spreadsheet
formula injection, while numeric scores remain numeric inputs to the serializer. The export does
not include reviewer email or applicant contact information.

Verification evidence: the separate targeted Neon bulk-eligibility and completed-review export
integration tests passed. I verified the export in the browser for all rounds and for one selected
round. The full available `npm test` run reported 269 tests total, 250 passed, 0 failed, and 19
skipped because database integration was not enabled in that shell; the skipped tests mean the full
suite did not run all Neon integration tests. `npm run build` succeeded and listed the bulk
assignment API, completed-review export API, and Program Officer applications page. R7 is complete;
R8 backend work is recorded below; R9–R10 remain pending.

## R8 backend analytics milestone — December 8, 2026

I implemented the server-side Program Officer analytics service and Prisma repository using the
approved metric definitions. The queries scope application data to the authenticated Program
Officer, return aggregate-only data, preserve Decimal precision for the requested-amount sum, and
provide all eight Monday-start UTC decision weeks. I added focused service and mocked-repository
tests and registered both test files in `package.json`. The R8 decision semantics and this prompt's
purpose are recorded in `docs/decisions.md` and `docs/copilot-prompts.md`.

Verification: the focused analytics tests reported 15 passed, 0 failed, 0 skipped. The complete
`npm test` run reported 287 total, 268 passed, 0 failed, and 19 skipped opt-in Neon integration
tests; no database integration tests ran. `npx tsc --noEmit`, `npm run lint`, and `npm run build`
all passed. I did not access the database, modify the schema or migrations, or change `.env` or
`prisma/seed.ts`. R8 remained in progress pending the dashboard UI milestone recorded below.

## R8 Program Officer analytics dashboard milestone — December 8, 2026

I added `/program-officer/analytics` as a server-rendered Program Officer page. It uses
`requirePageRole(UserRole.PROGRAM_OFFICER)` and passes the authenticated user to the existing
server-only analytics runtime; the service and owner-scoped aggregate repository remain responsible
for all metric calculations. The page uses the shared dashboard shell and displays the four
approved KPIs, status and funding-round breakdowns, and eight chronologically ordered decision
weeks, labeling the current partial week. Amount formatting now uses the shared USD currency
formatter while preserving exact backend decimal strings without floating-point conversion. I added accessible
loading, empty, and generic retry error states and enabled the Analytics link for Program Officers
only. I added component and navigation tests and registered the component test in `package.json`.

Verification: focused frontend/navigation tests passed (6 passed, 0 failed, 0 skipped). The full
`npm test` run reported 292 total, 273 passed, 0 failed, and 19 skipped opt-in Neon integration
tests; no database integration tests ran. `npx tsc --noEmit`, `npm run lint`, and `npm run build`
passed, and the build registered `/program-officer/analytics`. I did not perform live database or
browser verification, change the approved metric definitions, access a database, modify schema or
migrations, or change `.env` or `prisma/seed.ts`. R8 remains in progress pending live database and
browser verification.

## R8 PostgreSQL integration test authored — December 8, 2026

I authored `src/lib/dashboard-analytics/prisma-repository.integration.test.ts` and registered it
in the existing `npm test` file list. The opt-in test follows the existing development-host guard
and creates all fixtures through the real repository queries using one Prisma interactive
transaction; a sentinel exception rolls the transaction back, and a follow-up read asserts that
the fixture applications were not persisted. The fixture assertions cover all seven approved
metrics, UTC month and week boundaries, exact Decimal summation, overdue episode states and
de-duplication, completed-review thresholds and exclusions, and cross-owner isolation.

At the end of the initial authoring step, this test had not been executed. I did not connect to
PostgreSQL, run tests, modify application records, change the development-host allowlist, or alter
`.env`, seed data, schema, or migrations. Live database verification remained pending.

## R8 positive-amount fixture correction — December 8, 2026

The user reported that the first development-Neon integration attempt failed during fixture
insertion with `grant_applications_amount_requested_positive_check`. I inspected the Prisma model
(`Decimal(12, 2)`) and migration (`CHECK ("amountRequested" > 0)`) and corrected all 12 `"0.00"`
fixture amounts to `"0.01"`; no constraint, query, or approved metric definition was changed.

The expected owner-scoped current-month Decimal total is now `"1.10"`: the prior positive
month-included fixture amounts total `"1.00"`, and ten one-cent fixtures belonging to that owner
add `"0.10"`. The two one-cent fixtures belonging to the other owner remain excluded. The
user-reported database attempt failed before aggregate assertions. At the end of this fixture
correction step, I had not rerun the integration test or connected to PostgreSQL; the later
successful live run is recorded in the final verification entry below. Post-change verification at
that stage: focused analytics unit tests reported 15 passed, 0 failed, 0 skipped;
`npx tsc --noEmit` and targeted ESLint passed.

## Application-wide USD presentation — December 8, 2026

I audited the application's requested-amount displays and added one shared, exact-string USD
formatter. Application list cards and tables, Program Officer and Reviewer application details,
and the analytics KPI now show the dollar symbol, thousands separators, and two decimal places.
The analytics `<data>` value and backend Decimal aggregation remain unchanged. The shared
create/edit form labels the amount as USD and retains its raw decimal-text input and visible `$`
prefix. The API continues to return machine-readable decimal strings; the completed-review CSV
does not contain requested amounts.

I added formatter, rendered amount, application-list, and editable amount-field tests. The focused
currency, application, and analytics command reported 44 total, 41 passed, 0 failed, and 3 skipped
opt-in database tests. The full `npm test` run reported 300 total, 280 passed, 0 failed, and 20
skipped opt-in database tests; I explicitly set `FUNDORA_DATABASE_INTEGRATION=0`, so that run did
not connect to PostgreSQL. `npx tsc --noEmit`, `npm run lint`, and `npm run build` all passed.
I did not change database storage, API amount representations, or Decimal aggregation.

## R8 final verification — December 8, 2026

I reran the dedicated R8 PostgreSQL integration test after correcting its positive-amount fixtures.
It ran against the development Neon branch and reported 1 test, 1 passed, 0 failed, 0 skipped. It
exercised the real analytics queries and cross-owner isolation, rolled back its fixture transaction,
and verified that no fixture applications remained.

I reviewed browser screenshots of the Program Officer analytics dashboard. They showed the four
KPIs, application-status breakdown, funding-round breakdown, and eight weekly decision buckets.
I also tested access in an authenticated Reviewer session: navigating directly to
`/program-officer/analytics` redirected to Reviewer Overview, and the Program Officer dashboard
was not displayed. This verifies the tested Reviewer direct-access restriction only; it does not
establish that every possible role or authorization scenario has been tested.

Following the USD presentation changes, focused currency/application/analytics tests reported
44 total, 41 passed, 0 failed, and 3 skipped. The full `npm test` run reported 300 total, 280
passed, 0 failed, and 20 skipped with `FUNDORA_DATABASE_INTEGRATION=0`. Separately, the dedicated
R8 live database test passed as above. `npx tsc --noEmit`, `npm run lint`, and `npm run build`
passed. The confirmed application-wide currency is USD; the shared formatter changes presentation
only, leaving database Decimal values and machine-readable API strings unchanged.

**December 8, 2026 — R9 Stage 1 backend foundation.** I implemented the Stage 1 validation,
types, repository, and service without adding API routes or frontend components. Comment
validation accepts only a string `comment`, trims it, rejects empty/oversized values and extra
fields, and reuses the existing 5,000-character review-comment limit. Timeline reads return
explicit projections for only the five approved event types. Program Officer access is scoped to
the owner without excluding archived applications; Reviewer access reuses the existing active
assignment and COI predicate. Reads use stable `(createdAt DESC, id DESC)` keyset pagination and
preserve PostgreSQL microsecond timestamp precision in the cursor. Comment writes append a
`COMMENT` event with the authenticated actor; Reviewer eligibility is rechecked in the write
transaction after application-then-reviewer locks.

I added repository-mock and service/validation tests, a regression test for the shared Reviewer
eligibility predicate, and an opt-in PostgreSQL append-only trigger integration test. The
integration test recovers expected update/delete failures to savepoints, verifies event
immutability, and rolls back all fixtures; I authored it but did not execute it. Focused
database-independent tests reported 18 passed, 0 failed, 0 skipped. `npx tsc --noEmit` and
targeted ESLint passed. I did not connect to a database, run browser tests, migrations, or
integration tests. R9 API routes and frontend work remain for Stage 2.

**December 8, 2026 — R9 Stage 2 API and security.** I added the authenticated timeline route
with GET and POST handlers, using session-derived identity and the Stage 1 service/repository.
GET validates the application ID and cursor; POST requires same-origin JSON, uses the bounded
request-body helper, and validates comment content. Responses are private/no-store and map
authorization and unexpected errors without exposing internal details. Reviewer access is
rechecked by the service/repository on each operation, including inside the comment transaction.

The focused database-independent Stage 1/2 suite reported 30 passed, 0 failed, 0 skipped.
`npx tsc --noEmit`, targeted ESLint, and `git diff --check` passed. I did not access a database,
run integration tests, migrations, or browser tests. R9 frontend work and the authored
PostgreSQL append-only trigger integration test remain pending.

**December 8, 2026 — R9 Stage 3 timeline component.** I created a standalone client-side
application timeline component and component tests without changing either application detail
page. It renders all five approved event types oldest-to-newest, displays status transitions and
generic assignment messages, and renders comment authors and text as escaped text. The comment
form enforces the 5,000-character limit, rejects blank text, reports remaining characters, and
keeps entered text on request failure. Comment submission is locked against duplicate in-flight
requests; successful submission appends the returned event and clears the form. Load Older uses
the existing cursor API, prevents re-fetching an already loaded cursor, and prepends each older
page while preserving the endpoint's stable page ordering.

The focused component suite reported 11 passed, 0 failed, 0 skipped. `npx tsc --noEmit`,
targeted ESLint, and `git diff --check` passed. I did not access a database, run integration tests,
or perform browser verification. The component is not yet integrated into Program Officer or
Reviewer pages; that work remains outside this stage.

**December 8, 2026 — R9 Stage 4 page integration.** I integrated the same timeline component
into the Program Officer application detail page and Reviewer assignment detail page. Both pages
load the initial timeline through the shared timeline service using the authenticated session
user and the validated application ID. The Program Officer page retains owner scoping and does
not exclude archived applications. The Reviewer page first requires the existing eligible
assignment, then uses the timeline service for its own access check; an eligibility denial maps
to not-found, preserving denial for removed, completed, or conflicted assignments.

Focused component, timeline repository/service, and Reviewer service tests reported 46 passed,
0 failed, 0 skipped. `npx tsc --noEmit`, targeted ESLint, and `git diff --check` passed. No
database, integration, or browser tests were run. I found no existing page-level test files or
page-render test convention in these route folders; existing service/repository tests verify the
owner archived-access and Reviewer eligibility rules.

**December 8, 2026 — R9 Stage 5 final review and verification.** I reviewed the R9 requirement,
API and service authorization, repository projections and keyset pagination, comment-write
transaction and Reviewer recheck, component behavior, page integrations, and the append-only
trigger test. With `FUNDORA_DATABASE_INTEGRATION=0` and concurrency integration disabled, the
full `npm test` suite reported 342 tests: 321 passed, 0 failed, and 21 skipped. `npx tsc --noEmit`,
`npm run lint`, and `npm run build` passed; the build ran with `DATABASE_URL` and `DIRECT_URL`
blank, and no database or browser verification was performed. The append-only PostgreSQL test
remains unrun.

The read-only review found an acceptance caveat: `encodeTimelineCursor` base64url-encodes JSON
containing the timeline event UUID, and GET returns that token as `nextCursor`. Base64 is
reversible, so a client can recover an internal event ID despite the ID being absent from event
display projections. This does not bypass the per-request application authorization check, but
does not satisfy the broader no-internal-ID-disclosure expectation. I made no application-source
changes; the token needs a decision/remediation before R9 acceptance. The current branch is
`master` at `ff0c002`; all R9 changes remain unstaged. No database operations, migrations, commits,
or pushes were performed.

**December 8, 2026 — R9 cursor confidentiality remediation.** After approval to use a dedicated
deployment-managed secret, I replaced the reversible cursor with a versioned AES-256-GCM token
using a fresh 12-byte cryptographic nonce. The authenticated data binds the token to its
application ID and `(createdAt DESC, id DESC)` ordering; decryption and authentication happen
before the cursor can be used. The runtime key is
`APPLICATION_TIMELINE_CURSOR_ENCRYPTION_KEY`, a canonical base64url encoding of 32 random bytes,
which deployment configuration must share across app instances. I did not edit `.env` or expose
the key.

The focused validation, repository, service, handler, and Reviewer assignment-query tests
reported 30 passed, 0 failed, 0 skipped. `npx tsc --noEmit`, targeted ESLint, and `git diff
--check` passed. No database or integration tests were run. The earlier Stage 5 entry records the
finding before this remediation; the client-visible cursor no longer contains recoverable event
IDs or timestamps. R9 remains unstaged on `master` at `ff0c002`; I did not stage, commit, or push.

**December 9, 2026 — R9 PostgreSQL and browser acceptance verification.** I coordinated and
reviewed the reported verification evidence as Project Lead, workflow and scope owner,
decision/approval owner, and QA/acceptance lead. The implementation was AI-assisted; I do not
claim personal authorship of AI-generated implementation code.

The PostgreSQL append-only integration test,
`src/lib/application-timeline/prisma-repository.integration.test.ts`, passed with 1 test passed,
0 failed, and 0 skipped. It verified that timeline-event UPDATE and DELETE operations are rejected
and that transaction rollback verification succeeds.

In the Program Officer browser view, I opened the Rural Health Access Network application and
confirmed that its timeline rendered the existing reviewer-assignment event. Empty and
whitespace-only comments were rejected with `Enter a comment.` Ethan Chen's submitted comment was
visible in this view.

In Reviewer Ethan Chen's view, I confirmed the timeline rendered for an assigned application. I
submitted one approved permanent acceptance-test comment and verified success feedback, author
attribution, persistence after refresh, and visibility of the same comment in the Program Officer
view.

In Reviewer Marcus Green's view, direct access to an application not assigned to him returned
HTTP 404, as did the corresponding unauthorized timeline GET API request. An authorized
application returned HTTP 200 with timeline data. I confirmed empty and whitespace-only comment
validation and the character counter, then submitted one approved permanent acceptance-test
comment and verified persistence after refresh.

The focused `src/lib/application-timeline/handlers.test.ts` suite reported 11 passed, 0 failed,
and 0 skipped. The `validation.test.ts` suite passed; the exact test count was not recorded. The
earlier full database-independent regression run reported 342 tests: 321 passed, 0 failed, and
21 skipped. `npx tsc --noEmit`, `npm run lint`, `npm run build`, and `git diff --check` passed.

After adding the cursor-encryption key to the local `.env`, I restarted the Next.js development
server and confirmed that both Program Officer and Reviewer pages continued to display their
existing timeline events and comments after refresh. I later verified real PostgreSQL pagination
on a disposable Neon branch with 13 passing checks, and browser verification included the Load
Older action. The disposable Neon branch was deleted and the normal development environment was
restored. R9 implementation and verification are complete; DEC-010 was explicitly approved and
accepted on December 9, 2026. I do not claim that all authorization scenarios were tested. R10
has not started.
