# Architecture and implementation status

I have implemented Requirements 1–7, including authentication, application and review workflows,
assignment management, bulk reviewer assignment, and completed-review CSV export. R1–R7 are
implemented and verified. R8's Program Officer analytics backend and dashboard UI are implemented,
and its dedicated development Neon integration test passed. I reviewed screenshots of the rendered
Program Officer dashboard. In an authenticated Reviewer session, direct navigation to
`/program-officer/analytics` redirected to Reviewer Overview instead of displaying the dashboard.
This verifies that direct-access restriction for the tested Reviewer path, not every possible
authorization scenario. R9's append-only timeline events and comments, authenticated API, shared
Program Officer/Reviewer timeline UI, reviewer assignment/eligibility checks, keyset pagination,
and AES-256-GCM cursor encryption using `APPLICATION_TIMELINE_CURSOR_ENCRYPTION_KEY` are
implemented. DEC-010 was formally accepted on December 9, 2026. Five focused test suites reported
39 passed, 0 failed, 0 skipped; the full database-independent regression reported 342 total,
321 passed, 0 failed, and 21 skipped. The PostgreSQL append-only integration test passed (1 passed,
0 failed, 0 skipped), rejecting UPDATE and DELETE and verifying rollback; TRUNCATE was not tested.
Real PostgreSQL pagination verification on a disposable Neon branch passed 13 checks. Browser
verification covered timeline rendering, comment validation, submission and persistence, shared
visibility, the tested assigned and unassigned Reviewer cases, and the Load Older action. The
authorized and tested unauthorized Reviewer cases returned HTTP 200 and 404 respectively. Not
every authorization scenario has been tested. `npx tsc --noEmit`, `npm run lint`, `npm run build`,
and `git diff --check` passed. The disposable Neon branch was deleted and the normal development
environment restored. R9 implementation and verification are complete. R10 follows the revised
DEC-002 policy: archiving preserves assignments, episodes, reviews, due-date revisions and
dismissal records, while archived applications are excluded from overdue-alert retrieval and
dismissal requests for them are rejected. Restoring an overdue assignment makes it eligible again
unless the same Program Officer dismissed that due-date revision; a new revision can become
eligible. The two targeted Neon integration tests passed (2 passed, 0 failed, 0 skipped), and the
dedicated concurrent-dismissal Neon test passed (1 passed, 0 failed, 0 skipped). Automated UI
tests cover alert-list and navigation-badge refresh. Manual browser verification confirmed alert
suppression on archive, eligibility after restoration when the revision was not dismissed,
dismissal persistence through archive and restore for the same revision, eligibility after a new
overdue due-date revision, and preservation of assignment and completed-review history.
Accepted policies are recorded in
[decisions.md](decisions.md).

## Current components

- **Next.js App Router:** authenticated dashboard pages and server APIs implement Requirements
  1–4. Reviewer review and COI operations are role- and record-scoped; the Program Officer
  status-transition endpoint is owner-scoped on the server.
- **Prisma ORM 7.10.1:** `prisma/schema.prisma` uses the existing generated-client output and
  `prisma7.config.ts`; review writes, COI handling, and lifecycle transitions use interactive
  transactions. The schema includes a default-false per-round blind-review flag. Its additive
  migration was applied to a temporary Neon verification branch, where migration status reported
  all six migrations up to date; production migration status is not verified.
- **Neon PostgreSQL:** the COI notification migration is recorded as applied to Neon in its
  implementation history. That historical note does not establish production status. The
  blind-review migration was applied only to the temporary verification branch described above.
- **Browser:** the shared dashboard provides application management, reviewer review forms,
  completed reviews, Program Officer conflict notifications and overdue-alert navigation, and an
  owner-facing status control. The overdue-alert page uses the existing GET/POST APIs and shared
  no-store alert state for its navigation badge and dismissal flow.
- **R7 assignment and export:** Program Officers can assign up to five reviewers across eligible
  applications in a selected round, and download an owner-scoped CSV of completed reviews with an
  optional round filter.
- **R8 dashboard analytics:** the Program Officer analytics page renders the authenticated user's
  aggregate metrics server-side. The page role-checks the session and passes that authenticated
  user to the server-only analytics runtime; the service applies the approved UTC windows and
  metrics, and the repository executes a bounded set of owner-scoped aggregate queries. The browser
  receives no database access or reviewer-private data.
- **Funding Round management:** the Program Officer-only page and APIs create and update round
  names and blind-review settings. Server-side reviewer projections, identity search and sorting
  read the persisted round flag on each request; Program Officer application views and exports are
  unchanged.

## Optional feature: identity-masked blind review

Reviewer pages and APIs use explicit server-side projections. They omit owner and reviewer IDs
from reviewer data, include applicant organization/contact fields only when a round is not blind,
and omit timeline comment-author metadata from Reviewer responses. Each Funding Round has a
server-persisted `blindReviewEnabled` setting that defaults to `false`. In blind rounds,
reviewer assignment and completed-review responses omit applicant organization and contact email, use a stable
`APP-<UUID>` reference for display/search/sorting, and redact known applicant identifiers and
email-shaped text from comments at read time. This applies to assignment lists, application
details, completed reviews, review comments, and timeline comments. Search by organization or
contact email is restricted to non-blind rounds. Organization sorting falls back to generic
reference order if blind assignments are in the result set, preventing hidden identity from
influencing order. In standard rounds, reviewers retain applicant organization/contact visibility
and identity search/sorting. Program Officer views, APIs, search, and CSV exports retain full
applicant and reviewer identity information.

Reviewer-visible timeline comments are projected at read time: blind rounds redact exact known
organization names/contact email addresses and email-shaped strings; all reviewer-visible comments
mask known author names/emails and omit author metadata. Original comments and actor IDs remain in
append-only storage for Program Officer oversight and audit. The schema has no structured
contact-name field, and aliases or identifying contextual details in free text may remain; blind
review reduces identity exposure but cannot guarantee anonymity.

Reviewer conflict declarations are assignment-scoped. The reviewer-facing declaration response
contains declaration outcome metadata, not applicant identity.

The Funding Rounds page allows Program Officers to create rounds and independently enable or
disable blind review, and server-side validation persists the setting. The migration
`20261209135247_add_funding_round_blind_review` adds the non-null Boolean column with a database
default of `false`. It was applied only to a temporary Neon verification branch; production
migration status remains unverified.

## R8: Program Officer dashboard analytics

`/program-officer/analytics` is a server-rendered App Router page. The page uses
`requirePageRole(UserRole.PROGRAM_OFFICER)`, then calls the server-only
`getProgramOfficerDashboardAnalyticsForUser` runtime entry point with that authenticated user.
The runtime delegates to `createDashboardAnalyticsService`, which enforces the Program Officer
role, derives every owner scope from the authenticated user's ID, creates the approved UTC date
windows, and calls the repository. The Prisma repository runs a fixed set of aggregate queries;
it does not load application records for browser-side aggregation or issue per-round queries.
The backend returns aggregate counts, status values, funding-round IDs/names, week-start dates, and
the requested amount as a decimal string. Reviewer identities, review content, scores, contact
details, and COI data are not returned.

The page uses the shared `DashboardShell`, and only Program Officer navigation links to the route.
The dashboard displays four KPI cards, non-archived status and funding-round breakdowns, and all
eight chronological Monday-start decision buckets, identifying the current partial week. Amount
formatting uses the shared USD currency formatter and exact decimal strings rather than converting
amounts to JavaScript floating-point values. The amount `data` value and backend Decimal aggregation
remain unchanged. Empty states retain zero-valued metrics and explain when a breakdown has no data.
The route has a streamed loading skeleton and a generic retry error boundary that does not render
exception details.

## Funding currency presentation

Fundora funding amounts are USD throughout the application; there is no currency selection or
conversion. A shared formatter displays monetary values with the USD symbol, grouping, and two
fractional digits while preserving decimal-string precision. Application forms identify USD and
keep editable values as plain decimal strings with a visible dollar prefix. API and other
machine-readable numeric values remain unformatted; the completed-review CSV does not include
requested amounts.

The focused currency/application/analytics tests reported 44 total, 41 passed, 0 failed, and
3 skipped. The full `npm test` run reported 300 total, 280 passed, 0 failed, and 20 skipped with
`FUNDORA_DATABASE_INTEGRATION=0`; `npx tsc --noEmit`, `npm run lint`, and `npm run build` passed.
The dedicated R8 PostgreSQL integration test ran separately against the development Neon branch
and reported 1 passed, 0 failed, 0 skipped. It exercised the actual analytics queries and
cross-owner isolation in a rollback transaction, then verified no fixture applications remained.
Screenshots reviewed for the Program Officer dashboard showed the four KPIs, status and
funding-round breakdowns, and all eight weekly decision buckets. In an authenticated Reviewer
session, navigating directly to `/program-officer/analytics` redirected to Reviewer Overview;
the dashboard was not displayed. This verifies the tested Reviewer direct-access restriction only,
not every possible role or authorization scenario. R8 implementation and dedicated live database
verification are complete.

## R7: bulk assignment and completed-review export

The authenticated Program Officer bulk-assignment API is `POST /api/applications/bulk-assignments`.
The server derives the officer identity from the session and discovers eligible applications from
the selected funding round; the client does not submit application IDs or an officer ID. A request
can include at most 50 eligible applications and five reviewers, for at most 250 application/reviewer
pair attempts. The service processes each pair in its own sequential transaction, returning an
independent assigned or refused outcome so one pair's refusal does not roll back other pairs.

Each pair uses the existing ownership, assignable-status, active-reviewer, COI, duplicate,
completed-review, and five-active-assignment checks. Successful assignments append one
`REVIEWER_ASSIGNED` event transactionally with the assignment. The applications page presents the
bulk panel independently of search, sorting, and pagination; it is hidden in the archived view.

The completed-review download is `GET /api/program-officer/completed-reviews/export`. It scopes
reviews through the authenticated officer's application ownership, includes archived applications,
returns completed reviews only, and accepts an optional `fundingRoundId`. The export is capped at
5,000 rows; the service requests one extra row and the handler rejects overflow with HTTP 422 rather
than silently truncating. The CSV serializer quotes and escapes fields, emits UTF-8 BOM and CRLF,
and prefixes unsafe text cells to mitigate spreadsheet formula injection while preserving numeric
scores. Reviewer email and applicant contact information are not selected or exported.

R7 verification: the separate targeted Neon bulk-eligibility and completed-review export
integration tests passed. Browser verification succeeded for exports across all rounds and for a
selected funding round. The full available `npm test` run reported 269 tests: 250 passed, 0 failed,
and 19 skipped because database integration was not enabled in that shell; this does not mean all
Neon integration tests passed. `npm run build` succeeded and registered both R7 API routes and the
Program Officer applications page.

## Target request flow: assigning a reviewer

R5's backend services support assignment creation, due-date changes, and removal. Program Officer
assignment APIs are now exposed through:

- `GET` / `POST /api/applications/[applicationId]/assignments`
- `PATCH` / `DELETE /api/applications/[applicationId]/assignments/[assignmentEpisodeId]`

Creation accepts `{ reviewerId, dueDate }` and returns `201 { assignment }`; listing returns
`{ assignments }`; due-date updates accept `{ dueDate }` and return `{ assignment }`; removal
returns the soft-removed `{ assignment }`. The Program Officer management UI remains future work.
The transaction-bound contract is:

1. A signed-in Program Officer creates an assignment with an application, reviewer, and due date,
   requests a due-date change, or removes an active assignment episode.
2. The API handler authenticates the session, checks the PO role, validates the request, and derives
   the actor from the session rather than trusting client-supplied identity. Mutations require the
   existing same-origin check and bounded JSON parsing; responses are private and non-cacheable.
3. In one Prisma interactive transaction, lock the application row first. On assignment creation,
   if it is `SUBMITTED`, call the transaction-bound `transitionApplicationStatusInTransaction`
   helper to move it to `ASSIGNED` and append `STATUS_CHANGED`; if it is already `ASSIGNED` or
   `UNDER_REVIEW`, preserve that status without emitting a duplicate transition. A due-date change
   or removal does not alter application workflow status.
4. While still holding the application lock, lock the reviewer row with the shared reviewer-lock
   contract. Due-date changes and removals use this same application-then-reviewer order.
5. On creation, check conflicts, duplicate/current assignment, and count only assignment episodes
   where `removedAt IS NULL AND completedAt IS NULL`. Archived applications still count under
   DEC-002; alert eligibility is separate and excludes archived applications.
6. On creation, create the assignment episode and append `REVIEWER_ASSIGNED` atomically. On a
   due-date change, require an active episode on an unarchived application, increment
   `dueDateRevision`, and append `DUE_DATE_CHANGED` with the previous and new date in the same
   transaction. On removal, set `removedAt` only for an active, incomplete episode and append the
   existing `REVIEWER_REMOVED` event with actor and assignment episode context. Any failure rolls
   back all related writes.
7. Return a specific result for the UI to display.

The R4 lifecycle helper locks and validates the application row inside the caller's transaction.
R5 must call it using the same Prisma transaction client as assignment creation, before acquiring
the reviewer lock. I standardized the R3 review mutations on the same application-first,
reviewer-second order: `saveDraft`, `completeReview`, and `declareConflict` use the shared lock
helper before reading or changing assignment, review, or COI records. The review transaction
adapter delegates its application lock to the existing grant-application transaction adapter.
This keeps the lifecycle lock implementation shared without adding a service-layer dependency
cycle. Assignment creation, due-date changes, and removal use this same order. The five-assignment
check is not implemented in the schema; the partial unique index remains a custom-SQL safeguard.

## Assignment coverage

| Mandatory goal | Current state |
|---|---|
| 1. Authentication and server-side RBAC | Database-backed sessions, login/logout, disabled-user checks, and server-side role helpers are implemented. |
| 2. Application CRUD, archive and restore | Owner-scoped APIs and pages, validation, database pagination, and transactional application timeline events are implemented. |
| 3. Reviews, scores, completion and COI | Drafts, scoring, completion, COI, transactional timeline/notification writes, owner-scoped PO visibility, and reviewer access revocation are implemented. |
| 4. Status lifecycle and three-review gate | Owner-scoped status API, centralized transition policy, application-row locking, decision metadata, timeline events, three-review gate, and Program Officer controls are implemented and tested. No migration was needed. |
| 5. Assignments, capacity and due dates | **Complete.** Backend services, owner-scoped Program Officer APIs, and the Program Officer assignment UI on the application detail page support creation/listing, due-date updates, and soft removal with transactional timeline events. The `DUE_DATE_CHANGED` migration is applied on the development Neon branch, and due-date update and persistence were verified in the browser. Live removal-concurrency verification passed on the disposable branch on December 8, 2026 (1 test, 1 passed, 0 failed, 0 skipped); I deleted that branch afterwards and verified in the Neon console that only the `production` and `development` branches remained. The manual DELETE request-body fix is committed and pushed in `d4196b7`. |
| 6. Server-side search, filters, sorting and pagination | **Implemented and verified.** Program Officer application list: server-side search (organization name, contact email), status, funding-round and active/archived filters, and `page`/`pageSize` pagination with totals were already implemented under R2. R6 Step 1 added validated `sort` and `direction` query parameters. Allowlisted `sort` fields are `createdAt`, `submissionDate`, `amountRequested`, `organizationName` and `status`; `direction` is `asc` or `desc`. Defaults: `createdAt` descending, and when only `sort` is given each field's default direction (`createdAt`, `submissionDate`, `amountRequested` desc; `organizationName`, `status` asc). `buildApplicationOrderBy` in `src/lib/grant-applications/list-order.ts` maps the allowlist to a Prisma `orderBy` and always appends `id` ascending as a deterministic tie-breaker, so the database sorts and paginates. `status` sorts by PostgreSQL enum order (lifecycle order), and `organizationName` by database collation. The list UI preserves the sort in tabs, pagination links, filters and Clear. Reviewer active assignment list (R6 Step 2): `GET /api/reviewer/assignments` and `/reviewer/assignments` accept only `page`, `pageSize` (default 25, max 100), `search` (up to 100 characters; generic references work in every round, while organization/email matches are restricted to non-blind rounds), `fundingRoundId`, `status` (`ASSIGNED` or `UNDER_REVIEW`), `sort` (`dueDate`, `assignedAt`, `organizationName`, `status`) and `direction`; unknown, repeated and invalid parameters, including `reviewerId`, return 400. The reviewer identity comes only from the authenticated session. In blind rounds the stable application reference is the identity-safe display/search/sort value; organization sorting falls back to reference ordering if the result set includes a blind-round assignment. `src/lib/reviews/assignment-list-query.ts` builds the Prisma `where` (that reviewer, not removed, not completed, application ASSIGNED/UNDER_REVIEW, no conflict declaration by that reviewer, plus mode-safe search and filters) and an `orderBy` that always ends with `id` ascending (default `dueDate` ascending); the repository runs the blind-assignment check, `findMany` with `skip`/`take`, `count` and the reviewer's funding-round options within a repeatable-read transaction. The response adds `pagination` (page, pageSize, total, totalPages). `ReviewerAssignmentControls` preserves all parameters in its links. Empty `fundingRoundId` and `status` values submitted by the filter form are treated as omitted filters. In non-blind rounds, active and completed reviewer views preserve applicant organization/contact details; blind-round views omit those fields. Program Officer application views, search and exports are unchanged. Historical R6 verification: the Program Officer sorting and Reviewer assignment-list PostgreSQL integration tests each passed (1 passed, 0 failed, 0 skipped); I manually verified reviewer search, filters, combined filters, organization sorting and descending order in the browser; the recorded full `npm test` reported 171 total, 170 passed, 0 failed, 1 skipped (the opt-in concurrent-removal race test), and TypeScript, lint and production build passed. `%`/`_` handling in `contains` was not separately verified. **R6 status: complete. Per-round blind-review extension: implementation and database-free automated checks pass; migration applied only to a temporary Neon verification branch and bounded browser workflow recorded. Production migration status and exhaustive API or identity-leak coverage remain unverified.** |
| 7. Bulk assignment and CSV export | **Complete and verified.** See the R7 workflow above for limits, independent pair transactions, safeguards, timeline events, owner-scoped CSV behavior, and verification evidence. |
| 8. Dashboard analytics | **Implemented; dedicated live database verification passed.** The one-test development Neon integration run verified actual aggregates, cross-owner isolation, rollback, and fixture cleanup. Screenshots reviewed the dashboard's four KPIs, status and funding-round breakdowns, and eight weekly buckets. In an authenticated Reviewer session, direct navigation to `/program-officer/analytics` redirected to Reviewer Overview. This verifies that tested access restriction, not every possible role or authorization scenario. |
| 9. Timeline and comments | **Implemented and verified.** The authenticated API and shared timeline component are integrated into both detail pages. Owner access includes archived applications; Reviewer access reuses active-assignment and COI eligibility checks on reads and rechecks during transactional comment writes. Five allowlisted event types are projected without raw event payloads or internal IDs in display events, and pages use `(createdAt DESC, id DESC)` keyset pagination. Cursors use versioned AES-256-GCM with a random nonce and application/order-bound authenticated data; the deployment must provide the same 32-byte base64url `APPLICATION_TIMELINE_CURSOR_ENCRYPTION_KEY` on every app instance. Five focused test suites reported 39 passed, 0 failed, 0 skipped; the full database-independent regression reported 342 total, 321 passed, 0 failed, and 21 skipped. Real PostgreSQL pagination verification on a disposable Neon branch passed 13 checks. The PostgreSQL append-only integration test passed (1 passed, 0 failed, 0 skipped); UPDATE and DELETE were rejected and rollback verified, but TRUNCATE was not tested. Browser verification covered rendering, comment validation/submission/persistence, shared visibility, the tested assigned (HTTP 200) and unassigned (HTTP 404) Reviewer cases, and the Load Older action; not every authorization scenario was tested. `npx tsc --noEmit`, `npm run lint`, `npm run build`, and `git diff --check` passed. The disposable Neon branch was deleted and the normal development environment restored. |
| 10. Overdue alerts and dismissal | **Implemented and manually browser-verified.** Owner-scoped retrieval excludes archived applications; archived dismissal requests are rejected; restoration makes an overdue assignment eligible subject to the same-owner, same-revision dismissal; a new due-date revision can become eligible. GET/POST APIs, the Program Officer alert page, and navigation badge/count are implemented. Automated evidence includes focused UI tests for archive/restore list and badge refresh, two targeted Neon integration tests (2 passed, 0 failed, 0 skipped), and the concurrent-dismissal Neon test (1 passed, 0 failed, 0 skipped). Manual verification confirmed the archive/restore, dismissal, new due-date revision, and history-preservation behavior. |

**Reviewer-list behavior by Funding Round:** The reviewer assignment list displays applicant
organization/contact details and permits identity search/sorting only when a round has blind
review disabled. Blind-round rows use the generic `APP-<UUID>` reference; applicant-name/email
search does not match them, and organization sorting falls back to generic-reference order whenever
blind assignments are included in the result. Funding-round/status filters, pagination, totals and
assignment/COI eligibility restrictions remain in place. Program Officer application search,
filters, sorting and CSV exports are unchanged.

**R6 Program Officer filter verification — December 9, 2026:** I verified the overdue-review
filter, self-only Program Officer filter, foreign-owner isolation, combined search/round/status/
owner/overdue/sort filters, and pagination totals in the browser. The overdue filter returned
three applications, each with an active incomplete assignment due before the current UTC date.
With page size 1, all three remained counted across three alphabetically sorted pages. An empty
funding-round value submitted by the form initially caused validation to reject all filters; I
fixed the parser to treat the empty optional value as omitted, then repeated the combined-filter
and pagination checks successfully.

## Accepted behavior and pending safeguards

- **Archive (DEC-002, DEC-012):** archive hides applications from general default views, but does
  not cancel assignments. Reviewers retain access to their existing assigned work; active,
  incomplete archived assignments count toward capacity, but archived applications are excluded
  from Program Officer overdue alerts. Restoration can make an overdue assignment eligible again,
  subject to its existing revision-specific dismissal.
- **Conflict (DEC-001):** a conflict removes an incomplete assignment, preserves the episode and
  draft, blocks reviewer access, and notifies the PO through the transactional in-app notification
  model. A completed review and assignment episode remain untouched.
- **Assignment history (DEC-004):** each assignment period is a separate episode; one review
  exists per application/reviewer pair. Removal and completion are separate events. Completion
  sets `completedAt`, releases capacity, and preserves the episode; removal sets `removedAt`.
  An assignment is active only when both fields are null.
- **Alert dismissal (DEC-006):** dismissal is per PO and applies to one due-date revision.
- **Decision (DEC-007, DEC-015):** store Funded/Rejected, deciding PO, timestamp, and optional
  rationale; require three completed reviews before the Decided transition. The service rejects
  backward, skipped, repeated, archived, and terminal transitions.
- **Authorization (DEC-016):** every future protected server operation must enforce role and
  record access. Hiding UI controls alone is insufficient. Completed-review visibility on
  application details is scoped to the owning Program Officer.

The existing PostgreSQL safeguards enforce score bounds, completed-review immutability,
assignment history, and append-only timeline behavior. Review completion and setting the
corresponding assignment episode's `completedAt` are atomic. Status changes and their timeline
events are also atomic, with the application row locked for lifecycle validation. The status
graph is enforced by the shared server-side lifecycle service. The R5 UI uses the existing
owner-scoped assignment APIs; active reviewer options and advisory capacity counts are loaded on
the authenticated server-rendered application detail page because no reviewer-directory API or
service exists. Reviewer due dates were already displayed in reviewer assignment list and detail
views. The `DUE_DATE_CHANGED` migration is applied on the development Neon branch, and live due-date
update and persistence were verified in the browser.
Live removal-concurrency verification was completed on December 8, 2026 by the opt-in test on the disposable `fundora-r5-concurrency-test` Neon branch (1 passed, 0 failed, 0 skipped); the test and its package script were committed and pushed in `2bb6b50 test(r5): verify concurrent assignment removal`. The separate manual DELETE request fix (the frontend now sends an explicit empty JSON object) and its related tests and documentation are committed and pushed in `d4196b7 fix(assignments): send empty JSON body on removal`. The R5 diagnostic commit `54af042` is pushed. The test intentionally committed fixture records to that branch because append-only history prevents row cleanup, so the branch needed to be deleted afterwards; I deleted it on December 8, 2026 and verified in the Neon console that only the `production` and `development` branches remained. R5 is complete; R6 is implemented and verified (see the requirement table); R7 is implemented and verified; R8 implementation, dedicated live database verification, dashboard screenshot review, and the tested Reviewer direct-access restriction are complete. The Reviewer check verified that direct navigation to `/program-officer/analytics` redirected to Reviewer Overview; it does not establish that every role or authorization scenario has been tested. R9 implementation and verification are complete, and DEC-010 was formally accepted on December 9, 2026. Five focused suites reported 39 passed, 0 failed, 0 skipped; the full database-independent regression reported 342 total, 321 passed, 0 failed, 21 skipped; real PostgreSQL pagination verification passed 13 checks; browser verification included the Load Older action; and TypeScript, lint, build, and diff checks passed. Not every authorization scenario or TRUNCATE behavior was tested. R10 backend/API and frontend implementation follows the revised DEC-002 policy. The targeted
Neon integration tests and dedicated concurrent-dismissal test passed. Automated UI tests cover
alert-list and navigation-badge refresh. Manual browser verification confirmed the revised
archive/restore flow, revision-specific dismissal behavior, and preservation of assignment and
completed-review history.
