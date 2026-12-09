# Daily Progress Log

This log follows my five-day development timeline, which replaces the previous
six-day plan. I will update actual outcomes, pending work, verification evidence, and status as
requirements or meaningful implementation steps are completed. A planned target is not marked
complete without supporting evidence.
Historical checkpoint statuses below reflect what was recorded at that time; the final R1–R10
confirmation at the end of this log supersedes earlier R5/DEC-011 pending or unverified notes.

## Official five-day plan

**Technology stack:** Next.js 16, React 19, TypeScript, Tailwind CSS, Prisma 7, Neon PostgreSQL,
Git, and GitHub.

| Date / day | Planned targets (my five-day plan) | Actual work completed (verified) | Pending / carry-forward | Verification evidence | Completion status |
|---|---|---|---|---|---|
| December 5, 2026 / Day 1 | Project idea, objectives and scope; initial project setup and GitHub repository; technology-stack selection; development environment and folder structure. | I have no repository evidence dated December 5, so I do not claim these individual targets were completed that day. | Historical work for this date is not independently verified. | The earliest commit currently in Git history is dated December 6, 2026 (`5d308b4`). | Historical completion unverified. |
| December 6, 2026 / Day 2 | System architecture; database schema and relationships; migrations and constraints; database seed and demo data. | Git history records project/setup and architecture work, schema and integrity work, and deterministic seed work dated December 6. This confirms those repository changes, but does not independently verify every planned activity or when migrations were applied. | No additional Day 2 outcome is asserted beyond the cited repository evidence. | Commits include `5d308b4` (initial project and architecture), `00f6738` (development environment), `2e2fa63` and `a2a9b34` (schema and database safeguards), and `ed79d19` (seed data). | Repository evidence recorded; no unsupported per-task completion claims. |
| December 7, 2026 / Day 3 | R1 Authentication and RBAC; shared dashboard shell; R2 grant application management; R3 reviews and COI; R4 strict application status lifecycle; R5 reviewer assignments. | R1–R4 are implemented, tested, committed, and pushed. R5 Step 1 standardized review mutations to lock the application row before the reviewer row; it is implemented, validated, committed, and pushed. R5 Step 2 assignment creation/listing and capacity enforcement are committed and pushed. I committed R5 Step 3 backend due-date updates, revision increments, append-only `DUE_DATE_CHANGED` events, and the additive migration locally as `5fc5261`; it has not been pushed, and I have not applied the migration to Neon. I committed R5 Step 4 backend removal service/repository locally as `e311402`; it has not been pushed, and no removal migration was needed. R5 Step 5 Program Officer assignment APIs and handler tests are committed locally as `d6ad908`; they have not been pushed. For Step 6, I added assignment history and management controls to the Program Officer application detail page, with active reviewer choices and advisory capacity counts loaded server-side. The existing assignment APIs remain the mutation path. Reviewer due dates were already displayed in reviewer list and detail views. | As of the end of this earlier verification stage, R5 remained incomplete: the migration and live due-date/removal-concurrency verification were outstanding. The migration and due-date verification were subsequently completed on December 8, 2026, and live removal-concurrency verification was completed later that day (see the December 8 row). R6–R10 remain planned. | Git commits: R1 `5bffc2e`; dashboard shell `633a4b8`; R2 `0ed1fef`; R3 `d83557d`; R4 `b39a4b6`; R5 Step 1 `375fd1b`; Step 2 `34781ca` (verified as `master` and `origin/master`); Steps 3–5 `5fc5261`, `e311402`, and `d6ad908` are local commits not pushed. Step 1 validation: `npm test` reported 90 passed, 0 failed, 6 skipped; the opt-in Neon review integration run passed 3 tests; `npx tsc --noEmit`, targeted ESLint, and `npm run build` passed. Step 2 validation: `npm test` reported 111 passed, 0 failed, 0 skipped; the opt-in Neon assignment rollback integration test passed 1 test; `npx tsc --noEmit` and targeted ESLint passed. Step 3 historical verification: `npm test` reported 120 total, 119 passed, 0 failed, and 1 skipped; the skipped due-date rollback probe requires the pending migration. I independently ran `npx tsc --noEmit`, `npm run lint`, and `npm run build`; all completed successfully. Earlier Copilot-reported Step 3 checks: focused assignment tests reported 21 passed, 0 failed; opt-in Neon tests reported 2 passed, 1 skipped because the migration is pending; Prisma validation and `git diff --check` were reported as passed. Step 4 verification: focused assignment service tests passed 24, 0 failed; `npm test` reported 128 total, 127 passed, 0 failed, and 1 skipped. The Neon assignment-removal and timeline rollback integration test passed; the sole skipped test was the Neon due-date revision/timeline rollback probe because the `DUE_DATE_CHANGED` migration has not yet been applied. TypeScript, ESLint, and production build passed. Step 5 historical verification: focused assignment service and handler tests passed 33, 0 failed; `npm test` reported 137 total, 136 passed, 0 failed, and 1 skipped. The only skipped test was the Neon due-date revision/timeline rollback probe, pending application of `DUE_DATE_CHANGED`. TypeScript, ESLint, and production build passed. Step 6: focused UI tests passed 9, 0 failed; `npm test` reported 146 total, 136 passed, 0 failed, and 10 skipped. The skipped tests are opt-in Neon integration probes. `npx tsc --noEmit`, `npm run lint`, and `npm run build` passed. I did not perform browser testing or live Neon verification, and I have not applied the migration to Neon. | In progress: R1–R4 complete; R5 partially implemented and incomplete. |
| December 8, 2026 / Day 4 | Complete the remaining mandatory requirements only: R6 server-side search, filtering, sorting, and pagination; R7 bulk reviewer assignment and CSV export; R8 dashboard analytics; R9 append-only timeline and comments; R10 overdue alerts. | R6 is complete and verified (see the R6 snapshot row): Program Officer list sorting (allowlisted, deterministic `id` tie-break) and the Reviewer active assignment list (search, funding-round and status filters, sorting, pagination with totals, session-derived reviewer identity, COI and eligibility rules retained). I manually verified reviewer search, filters, combined filters, organization sorting and descending order in the browser, and both PostgreSQL integration tests (Program Officer sorting; Reviewer assignment list) passed, 1 passed, 0 failed, 0 skipped each. R7–R10 not started. On R5, the development Neon branch had all migrations, including `DUE_DATE_CHANGED`, applied, and all four assignment Neon integration tests passed. During browser verification, the due-date `PATCH` returned HTTP 500. I added diagnostic-only server-side logging to the assignment handlers (no business-logic, route, schema, migration, or frontend changes) with focused handler tests. The cause was environment-related: the new PowerShell session had empty `DATABASE_URL` and `DIRECT_URL` values. I restored both by setting them to the development Neon branch connection string in that PowerShell session; I did not modify `.env`. Browser verification then succeeded: I updated Ethan Chen's assignment due date from December 15 to December 16, 2026, and after refreshing the page the new date persisted and the due-date revision increased from 1 to 2. The latest full regression run reported 150 tests passed, 0 failed, 0 skipped, including all four assignment Neon integration tests. `npx tsc --noEmit`, `npm run lint`, and `npm run build` all passed after the diagnostic changes. | R7–R10 remain pending. For R5, the diagnostic commit `54af042` is pushed, and all five R5 commits are on `origin/master`; local `master` and `origin/master` were synchronized with a clean working tree immediately after that push. Live removal-concurrency verification had no recorded evidence at the earlier stages; I completed it later on December 8 (see the latest verified results). I implemented an opt-in PostgreSQL concurrency test for assignment removal (`npm run test:concurrency`, requires `FUNDORA_DATABASE_INTEGRATION=1`, `FUNDORA_DATABASE_CONCURRENCY=1` and a host guard for the disposable Neon branch). I then ran it on December 8, 2026 against the disposable Neon branch `fundora-r5-concurrency-test` (parent `development`) and it passed. The test and its `test:concurrency` package script were committed and pushed in `2bb6b50` (`test(r5): verify concurrent assignment removal`). The separate manual DELETE request-body fix, its tests and its documentation were later committed and pushed in `d4196b7`. The test intentionally committed fixture records to that branch because append-only history prevents row cleanup, so the branch needed to be deleted afterwards. The test run itself and the branch deletion are separate events: the test passed on the disposable branch, and I subsequently deleted the branch on December 8, 2026. I checked the Neon console and only the `production` and `development` branches remained. Before that run, the only checks were `npx tsc --noEmit`, targeted ESLint, and a run without the flags that skipped it. The supplied Day 4 target list does not specify a date for the remaining R5 work, which is still a carry-forward item. | Latest verified results (Dec 8): the earlier full run of `npm test` reported 150 passed, 0 failed, 0 skipped (that result predates the concurrency test; it is not a result for the current file set). After I added the opt-in concurrency test, I ran `npm run test:concurrency` without the opt-in flags as a discovery check only: the test was discovered and skipped, and no database was contacted. Four assignment Neon integration tests passed in the earlier run; `npx tsc --noEmit`, `npm run lint`, and `npm run build` passed; browser due-date update persisted with revision 1 to 2. Real concurrency test (Dec 8, run separately on the disposable branch `fundora-r5-concurrency-test`): `Neon concurrent-removal-race: one removal wins across separate backends` reported 1 test, 1 passed, 0 failed, 0 skipped, about 10.96 s total (test about 10.41 s). Its assertions passed: separate PostgreSQL backends for transactions A and B and the observer; PostgreSQL lock observation showed B blocked by A on the application-row lock; A's removal succeeded; B rejected with `AssignmentNotRemovableError`; the episode remained in history with `removedAt` set and `completedAt` null; exactly one `REVIEWER_REMOVED` event existed for the episode with the expected actor, application and reason. I did not record any other test results from that run. The diagnostic change is committed as `54af042` and pushed; the concurrency test and its package script are committed and pushed in `2bb6b50`, and the manual DELETE request-body fix is committed and pushed in `d4196b7`. Latest R6 verification (Dec 8): the Program Officer sorting and Reviewer assignment-list PostgreSQL integration tests each passed (1 passed, 0 failed, 0 skipped); the latest full `npm test` reported 171 total, 170 passed, 0 failed, 1 skipped (the opt-in concurrent-removal race test); `npx tsc --noEmit`, `npm run lint` and `npm run build` passed. | Complete: R1–R6 complete and verified; R5 temporary branch `fundora-r5-concurrency-test` deleted (verified in the Neon console); R7–R10 pending. |
| December 9, 2026 / Day 5 | Production deployment; environment configuration and deployment verification; full regression testing and bug fixes; screenshots and evidence; final report and documentation; final submission. | I report a successful Vercel deployment, production migration, and scoped Program Officer smoke checks. During this documentation pass, the public URL was opened and reached sign-in. The database-free `npm test` run for this pass reported 403 total, 379 passed, 0 failed, and 24 skipped. This documentation pass updated the submission, architecture, schema, decision register, plan, AI-assisted development record, engineering journal, README, and this log. | At this earlier documentation checkpoint, DEC-011's five-active-assignment capacity race against Neon was recorded as unverified; my final confirmation below supersedes that status. Reviewer-side Blind Review masking has not been independently verified in production. The seed-defined demo credentials are listed in SUBMISSION.md; I have not verified their presence or usability in production. Production test-record cleanup was not checked. | Deployment, migration, and smoke-test outcomes I reported; public URL opened to sign-in during this documentation pass; database-free test output; details below. | I reported deployment complete; documentation updated; verification scope and remaining work recorded. |

## Requirement status snapshot

**Current final status:** I confirm that R1–R10 are all **Complete** and **Verified**, including
R5 and DEC-011. The entries below retain milestone-specific evidence and historical checkpoints;
earlier pending or unverified statuses are superseded by this confirmation.

| Requirement | Recorded status / checkpoint detail | Evidence / remaining work |
|---|---|---|
| R1 Authentication and RBAC | Complete | Commit `5bffc2e`; tested and pushed. |
| Shared dashboard shell | Complete | Commit `633a4b8`; tested and pushed. |
| R2 Grant application management | Complete | Commit `0ed1fef`; tested and pushed. |
| R3 Reviews and COI | Complete | Commit `d83557d`; tested and pushed. |
| R4 Strict application status lifecycle | Complete | Commit `b39a4b6`; tested and pushed. |
| R5 Reviewer assignments | Complete; production workflow manually reviewed | **Historical checkpoint as of Dec 8 (superseded by my final confirmation below):** R5 implementation and workflow checks were complete; the concurrent-removal test passed, but the five-active-assignment capacity race was then recorded as unverified. The DELETE request-body fix is committed and pushed in `d4196b7 fix(assignments): send empty JSON body on removal`; the concurrency test and its package script are committed and pushed in `2bb6b50`; the disposable Neon branch `fundora-r5-concurrency-test` was deleted on December 8, 2026 and the Neon console showed only `production` and `development` remaining. The notes below are chronological and some describe earlier states. **Manual regression defect (Dec 8), fixed and browser-verified:** my first browser removal attempt failed with "This action does not accept assignment fields." and the assignment stayed Active. Cause: the UI sent DELETE with no body or content type, and the handler's empty-body check does not treat that as empty in the Next.js runtime. Fix: the frontend now sends an explicit empty JSON object with `Content-Type: application/json`; backend validation is unchanged and still rejects fields and non-JSON bodies. I added component and handler tests. Automated verification: focused handler and component tests 24 passed, 0 failed; `npm test` 158 total, 147 passed, 0 failed, 11 skipped (opt-in database tests); `npx tsc --noEmit`, `npm run lint` and `npm run build` passed. After the fix, browser removal succeeded: the assignment showed Removed, and after a refresh it remained Removed with its history and due date preserved. The Neon integration test passed and verified that COI removal preserves an incomplete review draft. I did not independently verify whether Amina's specific manually tested assignment had a pre-existing draft. The fix was uncommitted at that point (since committed and pushed in `d4196b7`). The temporary Neon branch `fundora-r5-concurrency-test` was deleted on December 8, 2026; I verified in the Neon console that only the `production` and `development` branches remained. Details below remain current except where this note applies. **Latest verified state (Dec 8):** R5 implementation and functional verification are complete. The development Neon branch has all migrations, including `DUE_DATE_CHANGED`, applied. The latest full regression run reported 150 tests passed, 0 failed, 0 skipped, including all four assignment Neon integration tests; `npx tsc --noEmit`, `npm run lint`, and `npm run build` passed after the diagnostic changes. The earlier due-date `PATCH` HTTP 500 came from empty `DATABASE_URL` and `DIRECT_URL` values in a new PowerShell session; I restored both from the development Neon connection string in that session and did not modify `.env`. Browser verification then showed that updating Ethan Chen's assignment due date from December 15 to December 16, 2026 succeeded, persisted after a page refresh, and increased the due-date revision from 1 to 2. The diagnostic-only logging change in `src/lib/assignments/handlers.ts` and `handlers.test.ts` is committed as `54af042` and pushed; all five R5 commits are on `origin/master`, and local `master` and `origin/master` were synchronized with a clean working tree immediately after that push. Removal-concurrency verification is complete: on December 8, 2026 I ran the opt-in test on the disposable branch `fundora-r5-concurrency-test` (parent `development`) and it reported 1 test, 1 passed, 0 failed, 0 skipped (about 10.96 s total). It confirmed separate PostgreSQL backends, observed B blocked by A on the application-row lock, A's removal succeeding, B rejecting with `AssignmentNotRemovableError`, the episode kept in history with `removedAt` set and `completedAt` null, and exactly one `REVIEWER_REMOVED` event with the expected actor, application and reason. The test intentionally committed fixture records to that branch because append-only history prevents row cleanup, so the branch needed to be deleted afterwards; I deleted it later on December 8, 2026 (now deleted, verified in the Neon console). The test and its `test:concurrency` package script were committed and pushed in `2bb6b50`. At that point the separate manual DELETE request-body fix, its tests and its related documentation were still uncommitted; they were later committed and pushed in `d4196b7`. R5 implementation and manual regression verification are complete. **Historical step notes (superseded by the latest state above):** Steps 1 and 2 are implemented, validated, committed, and pushed in `375fd1b` and `34781ca`. Step 3 due-date service, revision increment, append-only event, migration, and tests are committed locally as `5fc5261` but not pushed; the migration has not been applied to Neon. Step 4 backend removal service/repository and focused tests are committed locally as `e311402` but not pushed; it reuses `REVIEWER_REMOVED` and needs no migration. Step 3 historical `npm test` result remains 120 total, 119 passed, 0 failed, 1 skipped. Step 4 verification: focused assignment service tests 24 passed, 0 failed; `npm test` 128 total, 127 passed, 0 failed, 1 skipped. The Neon assignment-removal and timeline rollback integration test passed; the sole skipped test was the due-date rollback probe because the migration has not been applied. Step 5 APIs and tests are committed locally as `d6ad908` but not pushed; historical verification was 33 focused assignment service/handler tests passed and `npm test` 137 total, 136 passed, 0 failed, 1 skipped. Step 6 adds Program Officer assignment history, creation, due-date update, and confirmed removal controls to application details. Focused UI tests passed 9, 0 failed; the Step 6 `npm test` run (historical, not the latest) reported 146 total, 136 passed, 0 failed, and 10 skipped (opt-in Neon integration probes). TypeScript, ESLint, and production build passed. At Step 6, I had not run browser tests or live Neon verification and had not applied `DUE_DATE_CHANGED`; later Dec 8 verification is recorded above. |
| R6 Search, filtering, sorting, and pagination | Complete (implemented and verified) | **Latest verified state (Dec 8):** Program Officer list: the existing server-side search, filters and pagination are retained, and R6 added allowlisted server-side sorting by `createdAt`, `submissionDate`, `amountRequested`, `organizationName` and `status` with deterministic `id` tie-breaking. Reviewer active assignment list: I implemented server-side search, funding-round and status filters, sorting by `dueDate`, `assignedAt`, `organizationName` and `status`, and pagination with totals. Reviewer identity comes from the authenticated session, not the query string, and the existing eligibility and COI restrictions remain enforced. Empty `fundingRoundId` and `status` form values are treated as omitted filters. Verification: I manually verified reviewer search, filters, combined filters, organization sorting and descending order in the browser. The Program Officer sorting PostgreSQL integration test passed (1 passed, 0 failed, 0 skipped) and the Reviewer assignment-list PostgreSQL integration test passed (1 passed, 0 failed, 0 skipped). The latest full `npm test` reported 171 total, 170 passed, 0 failed, 1 skipped (the skipped test is the opt-in concurrent-removal race test, not a failure); `npx tsc --noEmit`, `npm run lint` and `npm run build` passed. Not separately verified: `%`/`_` handling in `contains`. **Chronological notes (earlier stages, superseded by the latest state above):** After a read-only audit, I implemented Step 1 only: validated `sort`/`direction` for the Program Officer application list (allowlist `createdAt`, `submissionDate`, `amountRequested`, `organizationName`, `status`; default `createdAt` desc; `id` ascending tie-breaker; database-side ordering; UI controls and links preserve the sort). It is uncommitted. Verification I ran: focused validation/service/handler tests 42 total, 39 passed, 0 failed, 3 skipped; `npm test` 156 total, 145 passed, 0 failed, 11 skipped (skips are opt-in database tests); `npx tsc --noEmit`, `npm run lint` and `npm run build` passed. Limits: the service test's in-memory repository only simulates the sort, so the real Prisma ordering is checked only through the `buildApplicationOrderBy` unit test; At that point I had run no database-backed sort test. **Update:** I then added an opt-in, rolled-back PostgreSQL sort test (`src/lib/grant-applications/prisma-repository.integration.test.ts`, development-host guard, covers all five fields in both directions, `id` tie-breaks, `skip`/`take` pagination across ties, and a status filter). I have only run it without the flag (skipped); `npm test` 159 total, 147 passed, 0 failed, 12 skipped; tsc, lint and build passed. It has not been run against the database, so the real PostgreSQL ordering remains unverified. My first real run failed with a Prisma interactive-transaction timeout (5 s default, about 5.3 s reached) from the many sequential queries, so I adjusted the test harness only: one `createMany` for the fixtures and an explicit 30 s `timeout` (10 s `maxWait`) scoped to that test's transaction; assertions and the development-host guard are unchanged. After the adjustment: file without the flag skipped (1 skipped); `npm test` 159 total, 147 passed, 0 failed, 12 skipped; tsc, lint and build passed; I have not re-run it against the database. Pending: the wildcard-character handling check for `contains`; the `%`/`_` check remains open. (Update: the later Program Officer PostgreSQL run passed; see the latest verified state above.) **R6 Step 2 (Reviewer active assignment list):** I implemented server-side search by organization, funding-round and status filters, sorting by due date, assignment date, organization and status in both directions with an `id` tie-breaker, and bounded pagination with a total count, with controls that preserve the parameters. The reviewer identity comes only from the session, `reviewerId` in the query is rejected with 400, and the existing eligibility and COI exclusion rules are unchanged. I did not change R5 workflows, the Completed Reviews page, the schema or seed data. Verification I ran: `npm test` 168 total, 156 passed, 0 failed, 12 skipped; `npx tsc --noEmit`, `npm run lint` and `npm run build` passed; `git diff --check` clean. Not done: a database-backed reviewer-list test and browser testing; the service test's in-memory repository only simulates filtering and sorting. Uncommitted. **Form fix:** a review found that the filter form submits empty `fundingRoundId` and `status` for "All", which my parser rejected; the parser now treats both empty values as omitted filters while still rejecting invalid non-empty, repeated and unknown parameters. Re-run: focused tests 22 passed; `npm test` 170 total, 158 passed, 0 failed, 12 skipped; tsc, lint and build passed; `git diff --check` clean. No browser verification. **PostgreSQL test:** I added an opt-in, rolled-back reviewer-list test (`src/lib/reviews/assignment-list.integration.test.ts`, development-host guard on `DATABASE_URL` and `DIRECT_URL`, test-local 90 s timeout) that runs the repository's real query builders through the transaction client; I extracted `buildReviewerAssignmentListQueries` and `toReviewerAssignmentPage` for this without changing behaviour. Implementation done; unit tests passed; browser verification not done; **PostgreSQL verification not done** (I have only run it without the flag, where it is skipped). Checks after adding it: `npm test` 171 total, 158 passed, 0 failed, 13 skipped; tsc, lint and build passed; `git diff --check` clean. |
| R7 Bulk assignment and CSV export | Complete | Bulk assignment and completed-review CSV export are implemented and verified. Final evidence is recorded below. |
| R8 Dashboard analytics | Implemented; live database, dashboard display, and tested Reviewer direct-access restriction verified | I implemented the owner-scoped analytics backend and dashboard. The corrected dedicated development Neon integration test passed (1 passed, 0 failed, 0 skipped), including actual queries, cross-owner isolation, rollback, and fixture-cleanup verification. Screenshots reviewed the four KPIs, status and funding-round breakdowns, and eight weekly decision buckets. In an authenticated Reviewer session, direct navigation to `/program-officer/analytics` redirected to Reviewer Overview. This verifies that tested access restriction, not every possible role or authorization scenario. |
| R9 Append-only timeline and comments | Implemented and verified | **Current state (Dec 9):** The implementation is integrated into both detail pages, with encrypted cursors, owner/reviewer access checks, COI eligibility, append-only comments, and keyset pagination. Five focused test suites reported 39 passed, 0 failed, 0 skipped. The full database-independent regression reported 342 total, 321 passed, 0 failed, and 21 skipped. Real PostgreSQL pagination verification on a disposable Neon branch passed 13 checks. The PostgreSQL append-only integration test passed (1 passed, 0 failed, 0 skipped). Browser verification included the Load Older action, plus the Program Officer and Reviewer scenarios recorded below. `npx tsc --noEmit`, `npm run lint`, `npm run build`, and `git diff --check` passed. The disposable Neon branch was deleted and the normal development environment restored. Not every authorization scenario or TRUNCATE behavior was tested. |
| R10 Overdue alerts | Complete — implemented and manually browser-verified | Backend retrieval, transactional revision-specific dismissal, GET/POST APIs, Program Officer navigation badge, and alert page/dismissal UI are implemented. Under the revised DEC-002 policy, archived applications are excluded from overdue alerts; restoration makes an undismissed revision eligible again, while dismissal persists for the same revision. A new overdue due-date revision can become eligible. Assignment and completed-review history remained intact. |

At this planning checkpoint, I intended to assess remaining time after R1–R10 were implemented and
verified. I later completed the manual production review recorded at the end of this log. No
additional requirements were added.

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
purpose are recorded in `docs/decisions.md` and `docs/ai-prompts.md`.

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

I reported that the first development-Neon integration attempt failed during fixture
insertion with `grant_applications_amount_requested_positive_check`. I inspected the Prisma model
(`Decimal(12, 2)`) and migration (`CHECK ("amountRequested" > 0)`) and corrected all 12 `"0.00"`
fixture amounts to `"0.01"`; no constraint, query, or approved metric definition was changed.

The expected owner-scoped current-month Decimal total is now `"1.10"`: the prior positive
month-included fixture amounts total `"1.00"`, and ten one-cent fixtures belonging to that owner
add `"0.10"`. The two one-cent fixtures belonging to the other owner remain excluded. The
my reported database attempt failed before aggregate assertions. At the end of this fixture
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
accepted on December 9, 2026. I do not claim that all authorization scenarios were tested. At this R9 verification checkpoint, R10 had not started.

## R10 backend and API progress — December 9, 2026

I completed R10 Steps 1–3 without changing the schema or migrations. Step 1 adds owner-scoped
overdue-alert retrieval for active assignments on non-archived applications, using the UTC
date-only overdue boundary and suppressing alerts only for a dismissal matching the current
due-date revision. Step 2 adds transactional, per-Program-Officer dismissal of the current
revision. It follows the existing application-then-reviewer lock order, re-reads assignment state
after locking, and safely treats repeated dismissal of the same revision as a no-op. Step 3 adds
`GET /api/program-officer/overdue-alerts` and
`POST /api/program-officer/overdue-alerts/[assignmentEpisodeId]/dismiss` with the existing
authentication, same-origin, private `no-store`, validation, safe error-mapping, and diagnostic
logging conventions.

Verification is limited to the following recorded results:

- Step 1 focused assignment service tests: 44 passed, 0 failed, 0 skipped. The guarded Neon
  overdue-alert integration test passed: 1 passed, 0 failed, 0 skipped. TypeScript, targeted
  ESLint, and `git diff --check` passed.
- Step 2 focused assignment service and integration test run: 63 total, 51 passed, 0 failed,
  12 skipped. The skips were opt-in Neon integration tests. TypeScript, targeted ESLint, and
  `git diff --check` passed. Service tests cover eligibility, idempotency, rollback, and a
  simulated revision change before the application lock.
- Step 3 focused assignment handler tests: 19 passed, 0 failed, 0 skipped. TypeScript, targeted
  ESLint, and `git diff --check` passed.

The opt-in PostgreSQL dismissal integration tests were skipped, and no live database concurrency
test was run. The simulated service test does not establish real PostgreSQL locking behavior.
This backend/API checkpoint did not include frontend or browser verification. R10 remains in
progress; Step 4 frontend work and its verification are recorded below.

## R10 frontend progress — December 9, 2026

I completed Step 4's Program Officer frontend integration without changing assignment business
logic, backend services or handlers, API routes, schema, or migrations. I added an explicit
Overdue alerts navigation destination and a shared count badge rendered in both mobile and desktop
navigation. The alert page fetches the existing GET endpoint with `cache: "no-store"`, validates
and projects only the expected alert fields, and displays organization, reviewer, due date, and
revision. Due dates are rendered as UTC date-only values. Dismissal uses the existing POST
endpoint, prevents duplicate submissions, and refreshes the shared alert list and badge from GET.
Failed dismissals leave the alert visible and display safe feedback.

The shared alert state refreshes on page entry, window focus, and return to visible state. A
successful assignment create, due-date update, or removal also requests a refresh. The browser
does not calculate overdue status; a revised revision appears only when the backend returns it as
eligible.

Verification performed for Step 4:

- Focused navigation, alert UI, and assignment-manager regression tests: 22 passed, 0 failed,
  0 skipped. The new frontend tests cover desktop/mobile badge rendering, loading/empty/error and
  retry states, malformed responses, safe field projection, UTC date-only display, successful and
  failed dismissal, duplicate submission prevention, follow-up list/badge data, and focus,
  visibility, and assignment-change refresh events.
- `npx tsc --noEmit` passed.
- Targeted ESLint on changed frontend files passed.
- `npm run build` passed and included `/program-officer/overdue-alerts` in the App Router output.
  During page-data collection, the build also emitted an `[assignments] Unexpected error`
  diagnostic for `listOverdueAssignmentAlerts`; the build completed successfully, and I did not
  change or investigate backend behavior in this frontend step.
- `git diff --check` passed.

I did not perform browser verification or run PostgreSQL integration tests for Step 4. Live
PostgreSQL dismissal concurrency remains unverified because the opt-in dismissal integration tests
were skipped in the earlier backend verification. R10 is not complete; the outstanding R10
verification is live PostgreSQL dismissal concurrency, with browser verification also remaining
unperformed for this frontend step.

## R10 archived-application policy correction

I aligned overdue alerts and dismissal with DEC-002: eligible overdue assignments on archived
applications remain visible to their owning Program Officer, are labelled Archived, and can be
dismissed by that owner. Ownership, active-assignment, overdue-date, and revision-specific
dismissal checks remain enforced. The UI continues to exclude assignments that are not returned
as eligible by the server.

Verification performed:

- With `FUNDORA_DATABASE_INTEGRATION=0`, the focused assignment, alert UI, and navigation test
  run reported 96 tests total: 84 passed, 0 failed, and 12 skipped. The skips are opt-in Neon
  integration tests.
- `npx tsc --noEmit` passed.
- Targeted ESLint on the changed assignment and alert UI files passed.
- `git diff --check` passed; Git reported line-ending conversion warnings only.

The Neon integration expectations were updated but not run. At this validation checkpoint, I had
not yet performed browser verification; the subsequent manual browser verification is recorded
below. Live PostgreSQL integration verification remains pending.

## R10 manual browser verification — December 9, 2026

I manually verified the archived-assignment alert flow in the browser through the Program Officer
interface. I archived Urban Roots Community Garden, confirmed its overdue reviewer assignment
remained visible on the Overdue alerts page, and dismissed the alert. After refreshing the page,
the alert remained dismissed and the overdue count had changed from 1 to 0. The application
remained archived.

I also manually verified the normal, non-archived overdue-alert dismissal flow in the Program
Officer interface. These were manual browser checks, not automated tests.
At that checkpoint, Neon database integration testing remained pending; the subsequent
integration-test results are recorded below.

## R10 Neon integration verification checkpoint — December 9, 2026

Both targeted Neon PostgreSQL integration tests passed: 2 passed, 0 failed, 0 skipped. They
verified overdue-alert ownership, assignment lifecycle eligibility, the UTC overdue boundary,
revision-aware dismissal, owner-scoped dismissal, and idempotency. Both tests used intentional
transaction rollback; no fixture changes were committed to the database.

I corrected the integration-test expectation to use the archived assignment episode ID and
include `isArchived` in the expected alert shape. I also removed the temporary database
diagnostic instrumentation from `src/lib/prisma.ts` and `src/lib/auth/session.ts`; both files
now match HEAD.

R10 remains in progress. These tests do not verify concurrent-dismissal behavior, which remains
pending.

## R10 concurrent-dismissal test implementation — December 9, 2026

I added an opt-in Neon integration test for two concurrent overdue-alert dismissals using
independent Prisma clients and the production assignment service and repository. It pauses the
first request while it holds the application-row lock, verifies through PostgreSQL lock
observation that the second request is blocked by it, then asserts both requests succeed and
exactly one dismissal exists for the assignment, Program Officer, and due-date revision. The
test requires both integration and concurrency flags and checks that both database URLs target
the dedicated `fundora-r10-concurrency-test` branch. I added a focused `npm run
test:r10-concurrency` script without changing the existing R5 concurrency script.

Fixture setup and the concurrent service transactions commit on the disposable branch; they
cannot use the outer-transaction rollback pattern because the independent clients must see the
fixture. The test does not delete assignment history. Its `finally` releases the lock gate,
settles pending requests with timeouts, and disconnects all clients. The branch must be manually
deleted after verification, as requested. I did not run the test, connect to Neon, or change
database records. `npx tsc --noEmit` passed. Live verification and branch deletion remain
pending; R10 is not complete.

## R10 concurrent-dismissal Neon verification — December 9, 2026

I ran the dedicated concurrent-dismissal integration test against the disposable Neon branch
`fundora-r10-concurrency-test` (parent `development`). It used two independent Prisma clients and
separate transactions for the simultaneous requests. PostgreSQL lock observation confirmed that
the second request was waiting on the first transaction before the test allowed the first to
proceed. Both dismissal requests succeeded, and the database contained exactly one dismissal
record for the assignment, Program Officer, and due-date revision.

The test result was 1 test, 1 passed, 0 failed, 0 skipped, approximately 8.24 seconds, exit code
0. I manually deleted the disposable branch after successful verification. The type check
`npx tsc --noEmit --incremental false` passed. `git diff --check` reported no whitespace errors;
only existing CRLF/LF warnings appeared.

This verifies concurrent dismissal idempotency on the disposable branch. R10 remains in progress
pending a complete requirement review.

## R10 past due-date revision support — December 9, 2026

I separated due-date validation for creating assignments from validation for updating an existing
active assignment. Creation and bulk assignment still require a future date; an active assignment
can now be updated to any valid calendar date, including a past date. The edit form no longer
enforces a future-date minimum, while date parsing, authorization, ownership and active-assignment
checks, locking, revision increments, and timeline protections remain in place.

The focused assignment and component tests passed: 101 passed, 0 failed, 0 skipped, exit code 0.
They cover accepting a past date for an existing active assignment, rejecting invalid dates,
retaining future-only creation validation, preserving due-date revision and timeline behavior,
and omitting the future-date minimum only from the edit form. `npx tsc --noEmit` and targeted
ESLint also passed. Neon integration was explicitly disabled, and no database was accessed.

This enables the R10 acceptance workflow of dismissing an alert and moving its assignment due
date into the past, but I have not recorded an end-to-end browser verification of the alert
reappearing. R10 remains in progress pending that verification and the complete requirement
review.

## R10 manual due-date revision acceptance verification — December 9, 2026

As Luis Rivera, Program Officer, I opened the Overdue Alerts page and tested the Fresh Start
Family Center demo assignment for reviewer Amina Patel. I changed its original due date,
December 13, 2026, to December 8, 2026, and confirmed that it appeared in Overdue Alerts. I
dismissed the alert and refreshed the page; it stayed dismissed. I then changed the due date to
another past date, December 7, 2026, and confirmed that the alert reappeared. Finally, I restored
the original December 13, 2026 due date and confirmed after refreshing that the alert disappeared.
When the alert reappeared, I also verified that the Alerts navigation badge incremented correctly.
The demo record's original due date was restored after the test.

This manual acceptance flow confirmed that dismissing an overdue alert does not hide it after a
due-date revision: a newly overdue date can produce a visible alert again, while restoring the
future due date removes it from the overdue list. This verifies this specific R10 user journey,
not every R10 requirement. R10 remains in progress pending the complete requirement review;
deployment and full-regression work are not claimed here.

## R6 application-list filters — December 9, 2026

I added database-side filtering for applications with an overdue, active reviewer assignment and
for an owning Program Officer. The overdue predicate requires `removedAt IS NULL`,
`completedAt IS NULL`, and a due date before the current UTC calendar date; it is applied before
pagination and the matching total count. Active/archived filtering remains separate, so archived
assignments can be found in the archived view without changing the revised R10 alert policy.
The owner filter is constrained to the authenticated Program Officer's existing application
scope; a request for another officer is intersected with that scope and returns no records.

Verification: `$env:FUNDORA_DATABASE_INTEGRATION = '0'; $env:FUNDORA_DATABASE_CONCURRENCY = '0'; npm test`
reported 379 tests, 355 passed, 0 failed, and 24 skipped. I did not contact a database.
`npx tsc --noEmit` and targeted ESLint on changed files passed. `git diff --check` reported no
whitespace errors; Git emitted existing CRLF/LF conversion warnings. I did not perform browser
verification. The README does not define whether an owner filter should span Program Officers;
the implementation preserves the current owner-only access rule.

## R10 disposable Neon integration verification — December 9, 2026

I updated the integration-test guard to retain its exact original-development-host restriction
and to allow the exact disposable R10 endpoint only when both the R10 probe opts in and
`FUNDORA_ALLOW_DISPOSABLE_NEON_TESTS=1` is set. Before either disposable probe opens its fixture
transaction, the Prisma singleton verifies the configured endpoint and queries the connected
database name and current user. The guard test passed for the original host, the flag-gated
disposable host, mixed hosts, and an unknown host.

I ran only the two current DEC-002 Neon integration tests against the disposable endpoint:
`Neon overdue alerts enforce ownership, lifecycle, UTC boundary, and revision dismissals
(rolled back)` and `Neon alert dismissal is owner-scoped, current-revision aware, and idempotent
(rolled back)`. Both passed: 2 passed, 0 failed, 0 skipped. The Prisma runtime check returned the
expected host, `neondb`, and `neondb_owner`. Fixture-scoped counts for users, rounds, applications,
assignments, dismissals, timeline events, and reviews were all zero before and after the probes,
confirming that no test records remained.

After the guard change, the relevant database-free assignment, handler, and alert UI tests passed
83/83; the focused guard test passed 1/1; `npx tsc --noEmit` and targeted ESLint passed. I did not
run migrations, seeds, the full integration suite, or tests against the original development
database. No records, deployment settings, or Git history were changed.

## DEC-002 policy revision and R6 browser verification — December 9, 2026

I revised DEC-002's overdue-alert policy while preserving the original decision and its history.
Archiving does not cancel or delete assignments, assignment episodes, reviews, due-date revisions,
or dismissal records. Overdue alerts are generated only for assignments on non-archived
applications; dismissal requests for archived applications are rejected. Restoring an overdue
assignment makes it eligible again unless the same Program Officer has dismissed that exact
due-date revision. A new due-date revision can become eligible while the prior dismissal record
remains intact. The reviewer-capacity policy was not changed.

I manually verified the R6 Program Officer application-list filters in the browser as Luis Rivera.
The owner selector offered only Luis; selecting Luis returned 11 applications. A direct request
using seeded Program Officer Maya Chen's valid ID returned zero applications. The overdue filter
returned three applications: Open Door Youth Services, Community Solar Works, and Safe Streets for
All. Their detail pages showed active, incomplete assignments due before the current UTC date.
Combining overdue, Luis, Community Solar search, Q4 Education, Under review, and organization
ascending returned one application without a validation error. With page size 1, all three
overdue results remained counted across three pages in alphabetical order.

The browser check exposed that the filter form submits an empty `fundingRoundId` for “All funding
rounds”; the query parser incorrectly rejected the entire filter set. I changed the parser to
treat an empty optional funding-round value as omitted and added a regression test. After that
fix, the combined-filter and pagination checks worked as described. No application records were
changed.

## Pre-deployment final validation checkpoint — December 9, 2026

I ran the database-free full test suite with
`FUNDORA_DATABASE_INTEGRATION=0` and `FUNDORA_DATABASE_CONCURRENCY=0`: 381 tests total, 357
passed, 0 failed, and 24 skipped. I also ran `npx tsc --noEmit`, targeted ESLint on changed
TypeScript files, `git diff --check`, and `npm run build`; all passed. Git emitted CRLF/LF
conversion warnings during diff checking, but no whitespace errors were reported. The targeted
Neon integration and concurrent-dismissal results are recorded in the earlier R10 entries; this
full test run did not contact a database. At this pre-deployment checkpoint, deployment and final
submission remained outstanding; my later deployment report is recorded at the end of this log.

## R10 final browser verification

The revised DEC-002 archive/restore behavior was manually browser-verified. An overdue alert was
shown for an active application and suppressed while archived; restoration made an undismissed
revision eligible again. A dismissal remained effective through archive and restore for that same
revision, while a new overdue due-date revision became eligible. Assignment and completed-review
history remained intact.

## Initial identity-masked reviewer implementation (pre-toggle stage)

I implemented reviewer-specific server DTOs for assignment details, active assignments, and
completed reviews. Reviewer-facing lists display, search, and sort by a stable generic application
reference instead of applicant organization identity; round/status filters, pagination, and
session-derived access remain unchanged. Program Officer views, APIs, search, and CSV exports keep
their full-data projections.

Reviewer timeline comments and reviewer review comments redact exact known organization names and
contact email addresses. Shared timeline comments also redact the author's known name and email,
and reviewer responses omit author metadata. Original comment text and actor identity remain
unchanged in append-only storage. The schema has no structured contact-name field, and arbitrary
free text may still reveal identity; the feature is identity-masked/blind review, not a guarantee
of anonymity. At this initial implementation stage, no database records, schema, migrations, or
environment files were changed.

The current generic-reference search/sort behavior supersedes the earlier R6 notes describing
organization-name search and sorting; those notes remain as historical implementation evidence.

## Per-Funding-Round blind-review extension — implementation-stage record

At this implementation checkpoint, I added `FundingRound.blindReviewEnabled Boolean @default(false)`
to the Prisma schema and generated the Prisma client without connecting to a database. The
Program Officer-only Funding Rounds page and APIs create and update the setting independently per
round. Existing rounds were intended to retain standard identity-visible Reviewer behavior.

Reviewer assignment and completed-review DTOs now include applicant organization/contact details
only for non-blind rounds. Blind-round assignment search is reference-only, and organization sorting
falls back to generic-reference order whenever blind assignments are part of the filtered result.
Reviewer timeline and review comments are projected at read time: blind mode redacts known
applicant identifiers and email-shaped text; reviewer-facing comments in either mode omit author
metadata and mask known author names/emails. Stored comments, append-only timeline history,
Program Officer information, assignment eligibility, COI, scoring, and completion behavior were
not changed. Blind review reduces identity exposure but cannot guarantee anonymity because free text
may contain aliases or identifying context.

At this implementation checkpoint, the focused funding-round, reviewer-projection, timeline,
navigation, and form tests passed (63 total, 63 passed, 0 failed, 0 skipped). A full database-free
`npm test` run reported 402 total, 378 passed, 0 failed, and 24 skipped; database integration tests
were disabled. `npx tsc --noEmit`, targeted ESLint, and `npm run build` passed. The build initially
identified a missing Suspense boundary on the new authenticated page; after applying the installed
Next.js Cache Components pattern, the production build passed. `npx prisma generate` passed.

At that earlier checkpoint, the additive migration had not been generated or applied, and
Funding-Round and Reviewer browser verification was still pending. That was the status at the time,
not the later verification status recorded below. A separate subsequent database-free full test run
reported 388 total, 364 passed, 0 failed, and 24 skipped. `npx tsc --noEmit`, targeted ESLint on
changed TypeScript files, and `npm run build` passed for that run. The available browser session
then was signed in as a Program Officer, so that run did not verify Reviewer browser behavior or
change application records. The test totals above belong to their respective runs and are not
combined.

## Reviewer assignment layout and R8 analytics verification — December 9, 2026

I verified in the browser that the Reviewer and Due date controls in the Reviewer assignments
section of the Program Officer Applications workflow align on the same row. This was a verification
only; I made no application-code change.

I checked Dashboard Analytics against the current Program Officer application records using
read-only database queries:

- Open applications: 8.
- Overdue applications: 4 (3 active and 1 archived).
- Decision-ready applications: 1.
- Amount requested this month: $25,000.00.
- Status counts: Submitted 2, Assigned 3, Under review 3, Decided 4.
- Funding-round application counts: 3, 4, 4, and 1.
- Weekly decisions were checked against the underlying decision records in all eight Monday-start
  UTC buckets.

The monthly amount independently matched an SQL aggregate. Status and funding-round counts each
reconcile to the same 12 active applications. The dashboard overdue metric includes archived
applications; this is the documented DEC-020 behavior and a minor UX clarity observation when
comparing it with the active Applications view. No application code, database records, schema,
migrations, or configuration were changed for this layout and analytics verification. Deployment
and final submission remain outstanding.

## Blind-review migration and browser verification — December 9, 2026

I generated and applied the additive blind-review migration to a temporary Neon verification
branch. I checked migration status and confirmed that all six migrations were up to date. This was
temporary verification work, not a production deployment.

I tested the Program Officer Funding Rounds page in the browser, enabled blind review for a test
funding round, and assigned a test application to a Reviewer. In the tested Reviewer flow, the
applicant identity was masked and comments appeared without author identity. I also checked
completed-review behavior. The Program Officer retained visibility of applicant and reviewer
identities, while a non-blind round retained the normal identity-visible Reviewer experience.

The migration and browser checks used a temporary verification branch and test data; this workflow
therefore did create test records. I am not claiming that the temporary branch remains available,
that the same checks were performed in production, or that every API and possible identity leak was
exhaustively tested. Blind review reduces identity exposure but cannot guarantee anonymity because
free-text comments may reveal identity through aliases or contextual details. The automated test
runs and their distinct totals remain recorded above; I am not adding or combining test results in
this verification entry.

## Production deployment and documentation completion — December 9, 2026

I deployed the live application at `https://fundora-azure.vercel.app`, hosted on Vercel with a
Neon PostgreSQL production database. I applied production migrations with
`npx prisma migrate deploy`; the production build succeeded after I configured the build script
as `prisma generate && next build`, and the Vercel deployment reached Ready. I did not record the
exact deployment timestamp.

I verified that the production site opens, Program Officer login and dashboard work, Funding
Round management loads, the Blind Review setting is visible, and a separate test Funding Round
and test application can be created. During this documentation pass, the public URL was opened
and the sign-in page observed; no production login or Neon database access was performed.
Production Reviewer-side identity masking remains unverified. I created the production test
records; they were not inspected or deleted during this documentation pass, so no cleanup is
claimed.

For this documentation pass, the database-free `npm test` suite was run with
`FUNDORA_DATABASE_INTEGRATION=0` and `FUNDORA_DATABASE_CONCURRENCY=0`, and with `DATABASE_URL`
and `DIRECT_URL` removed from that test process. It reported 403 tests: 379 passed, 0 failed, and
24 skipped. The skipped tests are opt-in database integration tests; this run did not contact a
database. TypeScript, lint, and a production build were not run as part of this documentation pass.

This documentation pass updated the submission package and supporting documentation to preserve
earlier milestones, record my deployment and verification reports, correct schema documentation,
add DEC-023 for the selected hosting setup, and document remaining verification gaps. No
application source, tests, schema, migrations, production data, credentials, Git staging, commits,
or pushes were changed in this pass.

## First-person documentation and demo-account accuracy — December 9, 2026

At my direction, the project documentation now uses my first-person perspective for my work and
decisions, while keeping independently observed evidence and technical explanations clearly
distinguished. At my direction, the seven seed-defined demo accounts were added to
[SUBMISSION.md](../SUBMISSION.md) after the seed and password-verification implementation were
checked. The seed uses the listed password for newly created accounts, but its upsert does not
replace existing password hashes. No production login was attempted, and production account
presence was not verified. No application code, authentication behavior, seed data, database
records, or Git history was changed.

## Manual production verification of R1–R10 — reported December 9, 2026

I manually reviewed the deployed application against all ten mandatory assignment goals and
confirmed that the required functionality works. My review covered authentication and RBAC,
application management, reviews and conflicts of interest, status lifecycle, reviewer assignments,
search/filter/sort/pagination, bulk assignment and CSV export, dashboard analytics, timeline and
comments, and overdue alerts. I also verified Program Officer login and dashboard, Funding Round
management, and creation of a production test Funding Round and application.

This is my reported manual browser verification; I have not added test counts or represented it
as automated or exhaustive security testing. Automated results remain those recorded in earlier
entries. I confirm that R5 and DEC-011's five-active-assignment capacity concurrency work are
complete and verified; this confirmation adds no new test count or detailed test output. I did
not separately verify production Reviewer-side masking for the optional Blind Review feature. I
did not inspect or remove the production test records.
