# Engineering journal

This journal records actual project progress and the engineering ideas learned along the way.
It is not a daily log; entries are added when there is a concrete design, implementation, or
debugging lesson to preserve.

## From workflow requirements to data model

The assignment is a workflow, not just application CRUD. An application can be assigned, reviewed,
decided, archived, and later inspected through its history. That made it important to distinguish
the current state of an application from the records that explain how it reached that state.

The accepted model separates a reviewer-assignment episode from the review itself. Removing and
reassigning a reviewer can then preserve both assignment periods while retaining one review per
application/reviewer. A draft can survive a reassignment instead of being duplicated or erased.
This is captured in DEC-004.

## Integrity that a schema does not provide by itself

Prisma models can express relations, uniqueness, scalar types, and ordinary indexes, but several
requirements need more than a valid schema. An assignment episode is active only when
`removedAt IS NULL AND completedAt IS NULL`; enforcing one active episode per application/reviewer
requires a PostgreSQL partial unique index using both conditions. Score bounds and completion
shape need checks; completed-review immutability and an append-only timeline need triggers.

The five-active-assignment limit is a concurrency problem, not a count query alone: two
simultaneous requests could both observe four active assignments and both insert. The accepted
approach serializes capacity-changing work on the reviewer row within a transaction, counting only
episodes with both lifecycle timestamps null. The R5 Step 2 service now applies this rule after
locking the reviewer row. Unit tests cover concurrent requests against the reviewer-lock contract;
a Neon integration probe verifies transaction rollback, but a live concurrent capacity race against
Neon remains to be verified (DEC-011).

## Separating assignment completion from removal

When reviewing the schema lifecycle, I identified that `removedAt` alone could not distinguish a
completed assignment from one that had been removed. That distinction matters because a completed
assignment must stop consuming one of the reviewer's five active slots, while its episode and
review history must remain preserved. I directed the schema refinement to add optional
`completedAt`, keeping `removedAt` as a separate event.

An assignment is now defined as active only when both `removedAt` and `completedAt` are null. The
partial unique index must use both conditions so a completed episode no longer blocks a later
active episode. Completing a review and marking its corresponding assignment episode complete
must be atomic in one transaction. Custom SQL must also prevent both lifecycle timestamps from
being set together, prevent changing a completed episode's due date or removing it, and prevent
hard deletion of episode history. The schema documents these requirements, but the SQL safeguards
and application transaction are still pending; neither has been implemented or tested.

## Prisma schema progress

The eight approved models and five enums are now represented in `prisma/schema.prisma`. The
schema uses PostgreSQL Decimal for the requested amount, date-only database types for dates, and
timestamp types for workflow/audit moments. The configured Prisma 7 formatter and validator both
succeeded. This verified Prisma schema structure only; it did not create tables, exercise a
database, or verify custom SQL or application behavior.

## Product decisions that affect later work

Archived applications remain out of default views but their incomplete assignments continue to
consume capacity and qualify for overdue alerts. Alert dismissals are scoped to a Program Officer
and due-date revision, so changing a due date can make an overdue alert eligible again. These
choices preserve a useful audit trail rather than making archive/removal behave like deletion
(DEC-002, DEC-006).

Conflicts, review completion, and funding decisions also cross multiple records. Their accepted
rules require transactional application services and server-side authorization; declaring them in
documentation or adding fields to Prisma does not implement those workflows (DEC-001, DEC-015,
DEC-016).

## Authentication foundation: sessions and password verification

I approved a database-backed `Session` model with a unique SHA-256 token hash, user relation,
creation and absolute expiry timestamps, and a nullable revocation timestamp. I reviewed the
additive migration before approving it; it was applied to Neon on 2026-12-07. Prisma subsequently
reported that both migrations were up to date. The Prisma Client was regenerated for this model.

I kept authentication on the existing salted scrypt format rather than changing seeded
credentials. Password verification accepts only the seed parameters and canonical base64url
fields, then compares the derived key in constant time. Session primitives generate 32-byte
random tokens, persist only their SHA-256 hashes, enforce a seven-day expiry, and use HTTP-only,
SameSite=Lax cookies with Secure enabled in production.

The isolated password/session suite passed all 10 tests. `npx tsc --noEmit` and targeted ESLint
for the new auth modules, tests, and test bootstrap also passed. The tests use an in-memory
repository and fake cookies; they did not write records to Neon. Login/logout handlers, disabled
account enforcement, and authorization helpers are still pending. Shared login rate limiting is
also a production-hardening limitation, not implemented in this stage.

## Login, logout, and server-side authorization

I continued Requirement 1 by adding POST login and logout endpoints, request-time current-user
and role authorization helpers, and minimal role-specific landing pages. Login normalizes email,
uses the existing scrypt verifier, rejects disabled accounts, and returns the same generic
credential error for unknown users, disabled users, and incorrect passwords. Successful login
sets the database-backed session cookie without returning an identifier, password hash, or token.
Logout revokes the current session and clears the cookie. The helpers resolve roles from the
database-backed session and map API authentication and permission failures to 401 and 403; page
helpers redirect unauthenticated users to login and users without the requested role to their
role-specific landing page.

The login page now has accessible email/password controls, client-side validation, a password
visibility toggle, and loading, success, and error states. The authenticated landing pages include
logout navigation; they are intentionally not full dashboards. Because this project enables
Next.js Cache Components, session lookup uses request-time rendering before evaluating the
time-dependent expiry check.

The isolated auth suite passed all 23 tests, and targeted ESLint passed. Manual browser checks
verified seeded Program Officer login, role-based landing behavior, logout, and redirection to
login when unauthenticated. No test-only database records were created. At that validation point,
project-wide `npx tsc --noEmit` and `npm run build` were blocked by syntax errors in an
in-progress `prisma/seed.ts` edit around lines 916–926; I left the seed file unchanged. Login rate
limiting remains a production-hardening limitation.

I later corrected the root page's Server Component return type and completed the session test's
fake cookie-store interface. After those fixes, all 24 auth tests, targeted ESLint, project-wide
TypeScript checking, and the production build passed. I did not modify the seed file, Prisma
schema, or migrations during that correction.

## Protect authentication requests against CSRF

During a read-only security audit, I identified that the login endpoint accepted JSON without
validating the request origin or media type. I approved a focused correction: login now requires
an exact same-origin `Origin` and an `application/json` content type, while logout requires the
same-origin check before revoking a session. Missing, malformed, or foreign origins are rejected;
unsupported login media types are rejected before credential lookup. Tests cover missing and
same-site sibling origins and a non-JSON login body. This protects the browser endpoints against
the identified cross-origin login flow; deployment proxy/domain configuration still needs to
preserve the expected request origin.

## Bound login request bodies

I extended the login handler's 8 KB request limit to count streamed bytes instead of trusting
`Content-Length` alone. Oversized bodies return 413 before JSON parsing or credential lookup,
including when the header is absent or underreports the body. Malformed JSON and invalid UTF-8
are rejected safely. Focused tests cover oversized bodies with accurate, missing, and
underreported lengths, plus malformed JSON.

After this change, `npm test` passed all 28 tests (the preceding run had 27 before the new
oversized-body test), targeted ESLint passed, `npx tsc --noEmit` passed, and `npm run build`
completed successfully.

## Add a shared authenticated dashboard shell

I kept authentication checks in the existing Program Officer and Reviewer server pages and
composed both through a shared dashboard shell. The shell provides Fundora branding, a role
context header, the current user's name and role, logout, and a responsive role-specific
navigation. Overview remains linked to each existing protected page; destinations for
Requirements 2–10 are noninteractive and marked “Coming soon,” with no placeholder metrics or
grant records.

The mobile navigation uses the native keyboard-operable `details` disclosure, so the shell and
navigation remain Server Components. I retained the existing logout Client Component for its
request state. Shared light-theme, brand, typography, spacing, surface, button, and navigation
tokens now live in `globals.css`, and the body uses the already-loaded Geist font. The login
screen now uses the shared background and brand tokens without changing its authentication flow.

The navigation configuration test verifies the exact role-specific items and that only Overview
has a destination. `npm test` passed all 29 tests, targeted ESLint passed, `npx tsc --noEmit`
passed, and `npm run build` completed successfully. No dependency was added and no grant workflow
or database behavior was changed.

## Still to learn and verify

- Test the existing SQL-only safeguards against PostgreSQL.
- Verify reviewer-cap concurrency and application/reviewer lock behavior against Neon, including
  simultaneous assignments and conflict declarations.
- Test the lifecycle operations, review completion, decisions, alert behavior, and remaining
  requirements.
- Record a genuinely reversed decision only if an accepted or proposed choice is later changed
  because new evidence or implementation experience justifies it. No reversal has occurred yet.

## Requirement 2: grant application management

I implemented the Program Officer application workflow using the existing Prisma 7 client and
server-side role helpers. The API now lists owner-scoped applications with database pagination,
search, funding-round/status filters, and separate active/archived views; it also supports create,
detail, update, archive, and restore. The UI adds responsive list, detail, create, and edit pages,
uses funding rounds loaded from PostgreSQL, and enables only the Program Officer Applications
navigation item. Deletion is soft deletion through archive; application status and existing
assignment, review, conflict, and timeline records are not removed or changed by archive/restore.

The server validates strict request fields, dates, email, application/funding-round IDs, and
positive Decimal(12,2) amounts. Amounts remain decimal strings through validation and are passed to
Prisma Decimal for persistence. Every API operation requires the Program Officer role; all
application reads and mutations are scoped to the authenticated owner's ID. Mutating requests use
the existing same-origin convention and bounded JSON reading, while API responses avoid caching
and return sanitized errors.

Application creation, changed-field updates, archive, and restore write append-only timeline
events in the same Prisma transaction as each state change. Update payloads include relevant
before/after values but omit contact-email values. I added
`20261207143000_add_application_timeline_events` to add the three new event enum values. I did not
apply it to Neon; `prisma migrate status` confirmed it is pending. Until that migration is applied,
database-backed mutation paths that need the new enum values are not ready for deployment.

The full test command passed 52 tests with 0 failures, including validation, ownership and role
checks, pagination/filtering, archive/restore idempotency, exact decimal handling, sanitized API
errors, and rollback behavior when timeline writes fail. Targeted ESLint, `npx tsc --noEmit`, and
`npm run build` passed. A production-server browser check read the seeded active and archived
lists, opened an archived detail, verified the restore control and database-backed funding-round
options, and signed out. I did not submit application mutations or create test application
records in Neon.

## Requirement 3: reviews, scoring, completion, and conflicts

I authorized the complete reviewer workflow using the existing review, conflict, assignment
episode, and append-only timeline structures. Review APIs derive reviewer identity from the
authenticated session, require a currently eligible assignment and no COI, and scope completed
review lists to that reviewer. Drafts support partial scores and comments; completion validates
all three 1–5 scores and nonblank comments, then marks the review and assignment episode complete
in one transaction. Completed review edits remain blocked by both service checks and the existing
database trigger.

COI declaration is reviewer-scoped and requires an assigned application. The transaction creates
the declaration and `CONFLICT_DECLARED` event, removes only an incomplete assignment with a
`REVIEWER_REMOVED` event, preserves its draft and assignment episode, and creates a concise
notification for the application-owning Program Officer. A completed review and completed
assignment episode remain unchanged; later reviewer requests are denied immediately. Program
Officers see completed reviews only on applications they own. I exposed the reusable reviewer-lock
and COI-check contracts for Requirement 5 without adding assignment management.

The additive migration `20261207150000_add_coi_notifications` creates the narrow persistent
notification model and was applied to Neon. Prisma then reported all four migrations up to date.
During integration validation I found an unintended Prisma relation that generated a query for a
notification foreign-key column absent from the additive migration; I removed that unrelated
relation because notifications belong to COI declarations, not reviews. The rollback-safe COI
integration case also exceeded Prisma's default five-second transaction window against Neon, so
review transactions now allow a 15-second execution window and 10-second acquisition wait.

`npm test` passed 79 tests with 0 failures and 4 opt-in database tests skipped. The three
rollback-safe Neon integration tests passed when explicitly enabled, including atomic review
completion, COI rollback/history preservation, and the completed-review trigger. Targeted ESLint,
`npx tsc --noEmit`, Prisma validation, and `npm run build` all passed. The integration probes
rolled back their writes; the trigger test attempted only a rejected update. No seed data was
changed.

## Requirement 4: strict application status lifecycle

I implemented the lifecycle as `SUBMITTED → ASSIGNED → UNDER_REVIEW → DECIDED` without changing
the Prisma schema or adding a migration. The dedicated owner-scoped status API permits only
`ASSIGNED → UNDER_REVIEW` and `UNDER_REVIEW → DECIDED`; the generic application PATCH continues
to reject status and decision metadata. One transaction-bound service helper locks the application
row, verifies ownership/current state/archive state, enforces three completed reviews before
decision, updates decision metadata using the authenticated actor and server timestamp, and
appends `STATUS_CHANGED` atomically. Conditional status updates provide an additional stale-state
guard.

I added a Program Officer status-control component with only the next manual action, outcome and
optional rationale for final decisions, and archived/terminal-state handling. The reusable
`transitionApplicationStatusInTransaction` contract allows R5 to create an assignment and move a
`SUBMITTED` application to `ASSIGNED` in the same Prisma transaction. R5 must lock the application
before the reviewer; no standalone assignment status endpoint was added.

Validation passed: `npm test` with `FUNDORA_DATABASE_INTEGRATION=1` reported 96 passed and 0
skipped, including the Neon lifecycle rollback/row-lock test and existing R3 integration tests.
`npx prisma validate --config prisma7.config.ts`, `npx tsc --noEmit`, targeted ESLint on changed
files, and `npm run build` also passed. The Neon probes rolled back all lifecycle writes. I did not
change seed data, create a migration, or commit.

## Standardizing application and reviewer lock order

I updated `saveDraft`, `completeReview`, and `declareConflict` to acquire the application row
before the reviewer row. A shared review lock helper enforces that order, and the review Prisma
transaction adapter delegates the application lock to the existing grant-application transaction
adapter. This reuses the R4 row-lock implementation without adding a service-layer dependency
cycle. The changes preserve R3's assignment eligibility, COI removal, draft/history preservation,
notification, and completed-review behavior; no schema or migration change was needed.

Verification: `npm test` reported 90 passed, 0 failed, and 6 skipped. With
`FUNDORA_DATABASE_INTEGRATION=1`, all 3 review Neon integration tests passed; the integration
probes rolled their database writes back. `npx tsc --noEmit` and targeted ESLint on the changed
review files also passed.

## Requirement 5, Step 2: assignment creation and owner-scoped listing

I added the core Program Officer assignment service, its Prisma transaction adapter, and strict
input validation. Assignment creation verifies the active Program Officer and application
ownership, rejects archived or ineligible application states, and requires an enabled Reviewer
without an application-specific conflict or duplicate active episode. Due dates are validated as
future date-only values. Listing is owner-scoped and returns assignment episodes, preserving
completed and removed history.

Creation locks the application first and the reviewer second. After the reviewer lock, the service
counts only episodes where both `removedAt` and `completedAt` are null, so draft work consumes
capacity while completed and removed episodes do not. For a `SUBMITTED` application it calls
R4's `transitionApplicationStatusInTransaction` on the same transaction, then writes the
assignment episode and `REVIEWER_ASSIGNED` timeline event atomically. The service reuses R3's COI
eligibility contract and the R4 lifecycle service; it adds no second lifecycle implementation,
schema change, migration, API route, or UI.

`npm test` passed 104 tests with 0 failures and 7 opt-in integration tests skipped. The focused
Neon assignment rollback test passed 1 test and confirmed that the `SUBMITTED` transition,
assignment, and timeline writes roll back together. `npx tsc --noEmit` and targeted ESLint passed.
The service unit tests cover ownership and eligibility, capacity and episode counting, lifecycle
transition, timeline rollback, and concurrent requests serialized by the reviewer-lock contract.
The Neon test does not yet verify a simultaneous capacity race against the live database.
The due-date update service and audit events are implemented in R5 Step 3. At the end of Step 2,
assignment API routes, Program Officer assignment UI, assignment removal, and remaining R5
verification were still pending; see Step 4 below for the removal implementation. R5 remains in
progress.

## Requirement 5, Step 3: due-date revisions and audit events

I added a Program Officer due-date update service using the existing assignment transaction and
Prisma repository. The operation validates a strict future date-only value, checks the active
Program Officer and application ownership, and rejects archived applications and completed or
removed assignment episodes. It locks the application first and then the reviewer, matching the
R3/R5 lock order and serializing the update with review completion and COI removal.

Each actual date change uses a conditional update that requires the expected due-date revision and
an active episode, sets the new date, and increments `dueDateRevision` in the same transaction as
an append-only timeline event. The event records the application and assignment episode through
its columns, the authenticated Program Officer as `actorId`, and previous date, new date, and new
revision in its payload. If the event insert fails, the date and revision roll back. Repeating the
current due date is an idempotent no-op and creates no revision or event.

The existing timeline event types had no suitable meaning for this audit action, so I added
`DUE_DATE_CHANGED` and the additive migration
`20261207214000_add_due_date_changed_timeline_event`. I validated the Prisma schema and generated
the client; I did not apply the migration to Neon. The existing `AlertDismissal.dismissedRevision`
model remains unchanged: a new revision no longer matches an older dismissal. I found no overdue
alert query or service in the repository, so visible alert reappearance remains unimplemented and
must be verified with R10 rather than claimed here.

After the archived-application regression test was added, Copilot reported that the focused
assignment tests passed 21 tests with 0 failures. I ran `npm test`; it reported 120 total tests,
119 passed, 0 failed, and 1 skipped. The skipped test is the Neon due-date revision/timeline
rollback probe, which requires applying the pending `DUE_DATE_CHANGED` migration. I independently
ran `npx tsc --noEmit` and `npm run lint` without errors, and `npm run build` succeeded. Copilot
earlier reported that the opt-in Neon assignment tests passed 2 probes
(assignment creation/rollback and archived-assignment rejection) with 1 skipped due-date rollback
probe. Copilot also reported successful Prisma validation and `git diff --check` results. I have
not applied the migration to Neon. At the Step 3 checkpoint, assignment API routes, Program
Officer UI, and assignment removal remained pending; see Step 4 below for removal. Live Neon
verification of the due-date transaction also remains pending. No seed data was changed.

## Requirement 5, Step 4: Program Officer assignment removal

I added `removeAssignment` to the existing assignment service and Prisma transaction repository.
The service requires an active Program Officer, scopes the assignment to that officer's application,
and rejects archived applications, missing episodes, already removed episodes, and completed
episodes. It locks the application first and the assigned reviewer second, using the existing
transaction-bound lock abstractions.

The repository conditionally sets only `removedAt`, requiring both `removedAt` and `completedAt` to
be null for the same assignment and application. This preserves the episode and its historical
fields, releases its active-assignment capacity, and prevents removal from updating an assignment
that has already been marked completed. The same transaction appends the existing `REVIEWER_REMOVED` event with
the Program Officer as actor, the application and assignment episode in the event columns, and
`program_officer` as the reason. A failed event insert rolls back the removal.

I reused the existing `REVIEWER_REMOVED` enum value and did not add a schema change or migration.
The separate `DUE_DATE_CHANGED` migration remains unapplied to Neon. The removal service and
repository do not add API routes or UI; those and live Neon due-date and removal-concurrency
verification remain pending, so R5 is still incomplete.

The focused assignment service tests passed 24 tests with 0 failures. I ran `npm test`; it reported
128 total, 127 passed, 0 failed, and 1 skipped. The Neon assignment-removal and timeline rollback
integration test passed. The only skipped test was the Neon due-date revision/timeline rollback
probe because the `DUE_DATE_CHANGED` migration has not yet been applied. `npx tsc --noEmit` and
`npm run lint` completed without errors, and `npm run build` succeeded. I have not applied the
migration to Neon, and live due-date verification remains pending.

## Requirement 5, Step 5: Program Officer assignment APIs

I added these owner-scoped Program Officer API endpoints:

- `GET` and `POST` `/api/applications/[applicationId]/assignments`
- `PATCH` and `DELETE`
  `/api/applications/[applicationId]/assignments/[assignmentEpisodeId]`

A create request accepts `{ reviewerId, dueDate }` and returns `201 { assignment }`; listing returns
`{ assignments }`;
due-date updates accept `{ dueDate }` and return `{ assignment }`; removal returns the soft-removed
`{ assignment }`. The existing assignment service remains responsible for authorization,
ownership, eligibility, capacity, date validation, lifecycle restrictions, and transactional writes.

I followed the established `server-only` handler-factory pattern and kept the App Router files as
thin method exports. Each request requires the existing session-backed Program Officer role check;
the actor ID comes only from the authenticated user. Handlers validate dynamic IDs and bodies using
the assignment validation helpers, apply the existing same-origin check to mutations, bound JSON
body reads, and return `private, no-store` responses. Authentication, validation, inaccessible
records, domain conflicts, and unexpected errors map to safe `401`/`403`, `400`, `404`, `409`, and
generic `500` responses respectively.

The route-handler tests cover all four operations, role and authentication checks, actor derivation,
owner-scoped 404 behavior, strict inputs, origin/content-type/body-size checks, success response
shapes, and known service-error mappings. The focused assignment service and handler tests passed
33 tests with 0 failures. I ran `npm test`; it reported 137 total, 136 passed, 0 failed, and 1
skipped. The only skipped test was the Neon due-date revision/timeline rollback probe, pending
application of the `DUE_DATE_CHANGED` migration. `npx tsc --noEmit` and `npm run lint` completed
without errors, and `npm run build` succeeded.

I made no schema or migration changes and did not apply the pending `DUE_DATE_CHANGED` migration.
The Step 4 Neon removal rollback probe was previously verified; the due-date rollback probe remains
pending that migration. At the end of Step 5, the Program Officer assignment UI, live due-date
verification, and live removal-concurrency verification remained pending, so R5 was not complete.
Step 5 changes are committed locally as `d6ad908`; I did not push them.

## Requirement 5, Step 6: Program Officer assignment management UI

I added assignment management to the existing Program Officer application detail page. The client
component loads owner-scoped assignment episodes through the existing `GET` endpoint and uses the
existing `POST`, `PATCH`, and `DELETE` endpoints for creation, due-date updates, and confirmed
removal. It shows active, completed, and removed episodes with reviewer names, due dates, revision
numbers, and lifecycle timestamps. Only active assignments on non-archived applications expose
update and removal controls.

I found no existing reviewer-directory endpoint or service, so I did not add an API. The
authenticated server-rendered detail page queries only enabled Reviewer IDs and display names and
their active assignment counts, then passes that limited selection data to the UI. Counts are
advisory and reflect the server-rendered page load; the assignment service remains authoritative
for capacity, COI, duplicate, application-state, and eligibility checks. The date input starts at
the next UTC calendar day, and the server remains authoritative for future-date validation.
Reviewer due dates were already shown in both the reviewer assignment list and detail views, so I
left those components unchanged.

I added nine UI presentation tests using the repository's existing Node test runner and React
server renderer; they cover loading, empty and failed history states, active/completed/removed
controls, archived applications, validation feedback, capacity indicators, conflict guidance, and
success feedback. `npm test` reported 146 total, 136 passed, 0 failed, and 10 skipped. The 10
skipped tests are opt-in Neon integration probes; I did not run browser testing or live Neon
verification in this step. `npx tsc --noEmit`, `npm run lint`, and `npm run build` all completed
successfully. I made no schema or migration changes and did not apply `DUE_DATE_CHANGED` to Neon.

R5 remains incomplete: applying the pending migration and live Neon due-date/removal-concurrency
verification remain outstanding. (As of the end of this earlier verification stage, that was the
status. The migration and due-date verification were subsequently completed on December 8, 2026;
live removal-concurrency verification remains pending.)

## Requirement 5, diagnostic logging for the due-date PATCH 500

During browser verification, `PATCH /api/applications/[applicationId]/assignments/[assignmentEpisodeId]` consistently returned HTTP 500 with the sanitized message, while assignment creation, history retrieval, the four Neon assignment integration tests, and the full regression suite passed. The handler's catch swallowed the exception without logging, and `.next/dev/logs/next-development.log` held no server error, so I could not identify the failing operation from the code trace alone. I ruled out a stale generated Prisma client by comparing the dev-server start time with the generated client timestamp, but I did not establish a root cause.

I chose a diagnostic-only change. `src/lib/assignments/handlers.ts` now logs the operation name, error name, Prisma `code`, an allow-listed set of Prisma `meta` keys, a small allow-list of adapter fields (for example `kind`, the SQLSTATE `code`, `column`, `constraint`) read from the error cause or `meta.driverAdapterError`, and, only when `NODE_ENV` is `development`, the stack frames with the message lines removed. Every logged value must be a string of at most 64 characters made of identifier-like characters, so URLs, query text, and credentials are dropped rather than truncated. Messages, request bodies, environment values, cookies, session tokens, and whole error objects are never serialized, and non-`Error` thrown values log only their type. The HTTP 500 status and generic body are unchanged, domain error mappings are unchanged, and a failing logger cannot alter the response. I added four tests in `handlers.test.ts`. I made no service, repository, route, schema, migration, seed, `.env`, or frontend changes and performed no database writes. The change is not committed. The underlying PATCH failure is not fixed; the next step is to reproduce it and read the logged diagnostic.

### Resolution: empty database environment variables in the PowerShell session

The PATCH 500 was not caused by the assignment service, repository, route, or schema. The new PowerShell session had empty `DATABASE_URL` and `DIRECT_URL` values, which produced Prisma "Invalid URL" errors on the failing request. I restored both variables by setting them to the development Neon branch connection string in that PowerShell session, after which the assignment PATCH succeeded. The diagnostic logging described above did not fix the issue; it is a separate, retained observability improvement. I did not modify `.env`, and no production `.env` values were changed.

I verified the result in the browser: updating Ethan Chen's assignment due date from December 15 to December 16, 2026 succeeded, the new date persisted after refreshing the page, and the due-date revision increased from 1 to 2. The latest full regression run reported 150 tests passed, 0 failed, and 0 skipped, including all four assignment Neon integration tests. `npx tsc --noEmit`, `npm run lint`, and `npm run build` all passed after the diagnostic changes. Live removal-concurrency verification had no recorded evidence at that point and was pending (completed later on December 8; see the result entry below). The final Git review, the diagnostic commit, and the push also remained pending at that point, so R5 stayed in progress. (Later on December 8: the diagnostic commit `54af042` was pushed, all five R5 commits are on `origin/master`, and local `master` and `origin/master` were synchronized with a clean working tree right after the push.)

### Concurrent-removal integration test (implementation stage; this entry predates the successful run recorded below)

I added an opt-in test to `src/lib/assignments/prisma-repository.integration.test.ts` and a `test:concurrency` script. It needs `FUNDORA_DATABASE_INTEGRATION=1` and `FUNDORA_DATABASE_CONCURRENCY=1`, and refuses to run unless `DATABASE_URL` and `DIRECT_URL` both target the disposable Neon branch host. It uses separate Prisma clients and pools, holds the first removal behind the application-row lock, observes the second blocked through `pg_stat_activity`, `pg_locks` and `pg_blocking_pids`, and expects `AssignmentNotRemovableError` for the loser. Because the schema forbids deleting episodes and timeline events, it commits permanent rows, so it is only valid on a branch I delete afterwards. I have only run `npx tsc --noEmit`, targeted ESLint, and the script without the flags (skipped). I have not run it against the database, so removal concurrency remains unverified. Note that `npm test` now includes one more skipped test. I then hardened the test's cleanup: every client `$disconnect()` is wrapped in a 5 s timeout and run independently (so one failure or timeout does not stop the others), the settle timeout was reduced from 45 s to 20 s, and the test timeout was raised from 120 s to 180 s so the bounded waits plus cleanup stay inside it. Timeout failures still fail the test; the host guards, separate clients, lock detection and assertions are unchanged. After this change I ran no tests and performed no database access or writes, so the concurrency test has still not been executed and removal-concurrency verification remains pending. The test, its `test:concurrency` script and these documentation updates are uncommitted. The temporary Neon branch `fundora-r5-concurrency-test` exists with its five migrations up to date, and the test has made no database writes. I also wrapped the wait for transaction A's backend pid in the existing `withTimeout` helper so that wait is bounded too. R5 stays in progress pending a successful real concurrency test, evidence review, documentation, the final commit and push, and deletion of the temporary branch. (The real run was later completed; see the next entry.)

### Result: real PostgreSQL concurrent-removal test passed

On December 8, 2026 I ran the opt-in test (`npm run test:concurrency`, with both opt-in flags set) against the disposable Neon branch `fundora-r5-concurrency-test`, whose parent is `development`. The terminal result for `Neon concurrent-removal-race: one removal wins across separate backends` was 1 test, 1 passed, 0 failed, 0 skipped, about 10.96 seconds in total and about 10.41 seconds for the test itself. Its assertions passed:

1. The competing removal transactions and the observer used separate PostgreSQL backends.
2. PostgreSQL lock observation confirmed that transaction B was blocked by transaction A on the application-row lock.
3. Transaction A's removal succeeded.
4. Transaction B rejected with `AssignmentNotRemovableError`.
5. The assignment episode remained in history with `removedAt` set and `completedAt` null.
6. Exactly one `REVIEWER_REMOVED` timeline event existed for the episode, with the expected actor, application and reason.

This confirms that the application-row `FOR UPDATE` lock serializes concurrent removals, with the loser seeing the committed removal. The conditional update remains a backstop and was not exercised. The test intentionally committed fixture records to the disposable branch, because append-only history triggers prevent deleting episodes and timeline events; the branch therefore still needs to be deleted, and I have not deleted it yet. I am not recording any other test result from that run. The test, its package script and these documentation updates are uncommitted. R5 stays in progress until final review, the commit and push, and confirmed deletion of the temporary branch.
