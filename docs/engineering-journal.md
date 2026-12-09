# Engineering journal

This journal records actual project progress and the engineering ideas learned along the way.
It is not a daily log; entries are added when there is a concrete design, implementation, or
debugging lesson to preserve. Statuses in earlier entries describe their contemporaneous
checkpoints; the final R1–R10 confirmation at the end supersedes earlier R5/DEC-011 pending or
unverified notes.

## R7: bounded bulk assignment and safe CSV export

Bulk assignment reuses the single-assignment domain safeguards rather than creating a parallel
eligibility policy. The API derives the Program Officer from the session and asks the repository
for eligible applications in the selected round; the caller never supplies application IDs.
Limits of 50 applications and five reviewers bound the operation to 250 pairs. Processing each
pair sequentially in its own transaction lets a refusal remain local to that pair while successful
assignments and their `REVIEWER_ASSIGNED` timeline events commit atomically.

The completed-review export uses database ownership scoping and a single bounded query. Requesting
5,001 rows for a 5,000-row cap distinguishes a complete export from an overflow without silently
truncating it. Archived applications are intentionally included, while only completed reviews and
the required report fields are selected. CSV formula-injection defense belongs in the reusable
serializer: unsafe text is prefixed, but numeric scores are handled as numbers. The export omits
reviewer email and applicant contact information.

I verified the targeted Neon bulk-eligibility and export queries separately, verified all-round
and selected-round downloads in the browser, and ran the complete available test suite (269 total,
250 passed, 0 failed, 19 skipped because database integration was disabled in that shell). The
production build succeeded. The skipped tests are not evidence that all Neon integration tests
passed.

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
a Neon integration probe verifies transaction rollback. At the time of this entry, a live
concurrent capacity race against Neon remained to be verified (DEC-011); see the final status
confirmation at the end of this journal.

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
The due-date update service and audit events are implemented in R5 Step 3. At this Step 2
checkpoint, assignment API routes, Program Officer assignment UI, assignment removal, and remaining
R5 verification were still pending; see Step 4 below for the removal implementation. R5 remained in
progress at that time.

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
verification of the due-date transaction was also pending at that checkpoint. No seed data was
changed.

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
At this Step 4 checkpoint, the separate `DUE_DATE_CHANGED` migration had not been applied to Neon.
The removal service and repository did not add API routes or UI; those and live Neon due-date and
removal-concurrency verification were still pending, so R5 was incomplete at that time.

The focused assignment service tests passed 24 tests with 0 failures. I ran `npm test`; it reported
128 total, 127 passed, 0 failed, and 1 skipped. The Neon assignment-removal and timeline rollback
integration test passed. The only skipped test was the Neon due-date revision/timeline rollback
probe because the `DUE_DATE_CHANGED` migration has not yet been applied. `npx tsc --noEmit` and
`npm run lint` completed without errors, and `npm run build` succeeded. At this Step 4 checkpoint, I had not applied the migration to Neon and live due-date verification
was still pending.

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
The Step 4 Neon removal rollback probe was previously verified; the due-date rollback probe remained
pending that migration at this checkpoint. At the end of Step 5, the Program Officer assignment UI,
live due-date verification, and live removal-concurrency verification were still pending, so R5
was not complete at that time.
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

At that earlier checkpoint, R5 remained incomplete: the migration and live Neon due-date/removal-
concurrency verification were outstanding. The migration and due-date verification were
subsequently completed on December 8, 2026; live removal-concurrency verification was also
completed later that day (see the result entry below).

## Requirement 5, diagnostic logging for the due-date PATCH 500

During browser verification, `PATCH /api/applications/[applicationId]/assignments/[assignmentEpisodeId]` consistently returned HTTP 500 with the sanitized message, while assignment creation, history retrieval, the four Neon assignment integration tests, and the full regression suite passed. The handler's catch swallowed the exception without logging, and `.next/dev/logs/next-development.log` held no server error, so I could not identify the failing operation from the code trace alone. I ruled out a stale generated Prisma client by comparing the dev-server start time with the generated client timestamp, but I did not establish a root cause.

I chose a diagnostic-only change. `src/lib/assignments/handlers.ts` now logs the operation name, error name, Prisma `code`, an allow-listed set of Prisma `meta` keys, a small allow-list of adapter fields (for example `kind`, the SQLSTATE `code`, `column`, `constraint`) read from the error cause or `meta.driverAdapterError`, and, only when `NODE_ENV` is `development`, the stack frames with the message lines removed. Every logged value must be a string of at most 64 characters made of identifier-like characters, so URLs, query text, and credentials are dropped rather than truncated. Messages, request bodies, environment values, cookies, session tokens, and whole error objects are never serialized, and non-`Error` thrown values log only their type. The HTTP 500 status and generic body are unchanged, domain error mappings are unchanged, and a failing logger cannot alter the response. I added four tests in `handlers.test.ts`. I made no service, repository, route, schema, migration, seed, `.env`, or frontend changes and performed no database writes. The change is not committed. The underlying PATCH failure is not fixed; the next step is to reproduce it and read the logged diagnostic.

### Resolution: empty database environment variables in the PowerShell session

The PATCH 500 was not caused by the assignment service, repository, route, or schema. The new PowerShell session had empty `DATABASE_URL` and `DIRECT_URL` values, which produced Prisma "Invalid URL" errors on the failing request. I restored both variables by setting them to the development Neon branch connection string in that PowerShell session, after which the assignment PATCH succeeded. The diagnostic logging described above did not fix the issue; it is a separate, retained observability improvement. I did not modify `.env`, and no production `.env` values were changed.

I verified the result in the browser: updating Ethan Chen's assignment due date from December 15 to December 16, 2026 succeeded, the new date persisted after refreshing the page, and the due-date revision increased from 1 to 2. The latest full regression run reported 150 tests passed, 0 failed, and 0 skipped, including all four assignment Neon integration tests. `npx tsc --noEmit`, `npm run lint`, and `npm run build` all passed after the diagnostic changes. Live removal-concurrency verification had no recorded evidence at that point and was pending (completed later on December 8; see the result entry below). The final Git review, the diagnostic commit, and the push also remained pending at that point, so R5 stayed in progress. (Later on December 8: the diagnostic commit `54af042` was pushed, all five R5 commits are on `origin/master`, and local `master` and `origin/master` were synchronized with a clean working tree right after the push.)

### Concurrent-removal integration test (implementation stage; this entry predates the successful run recorded below)

I added an opt-in test to `src/lib/assignments/prisma-repository.integration.test.ts` and a `test:concurrency` script. It needs `FUNDORA_DATABASE_INTEGRATION=1` and `FUNDORA_DATABASE_CONCURRENCY=1`, and refuses to run unless `DATABASE_URL` and `DIRECT_URL` both target the disposable Neon branch host. It uses separate Prisma clients and pools, holds the first removal behind the application-row lock, observes the second blocked through `pg_stat_activity`, `pg_locks` and `pg_blocking_pids`, and expects `AssignmentNotRemovableError` for the loser. Because the schema forbids deleting episodes and timeline events, it commits permanent rows, so it is only valid on a branch I delete afterwards. I have only run `npx tsc --noEmit`, targeted ESLint, and the script without the flags (skipped). I have not run it against the database, so removal concurrency remains unverified. Note that `npm test` now includes one more skipped test. I then hardened the test's cleanup: every client `$disconnect()` is wrapped in a 5 s timeout and run independently (so one failure or timeout does not stop the others), the settle timeout was reduced from 45 s to 20 s, and the test timeout was raised from 120 s to 180 s so the bounded waits plus cleanup stay inside it. Timeout failures still fail the test; the host guards, separate clients, lock detection and assertions are unchanged. After this change I ran no tests and performed no database access or writes, so the concurrency test has still not been executed and removal-concurrency verification remains pending. The test, its `test:concurrency` script and these documentation updates are uncommitted. The temporary Neon branch `fundora-r5-concurrency-test` exists with its five migrations up to date, and the test has made no database writes. I also wrapped the wait for transaction A's backend pid in the existing `withTimeout` helper so that wait is bounded too. R5 stays in progress pending a successful real concurrency test, evidence review, documentation, the final commit and push, and deletion of the temporary branch. (The real run was later completed and the branch was later deleted; see the next entry.)

### Result: real PostgreSQL concurrent-removal test passed

On December 8, 2026 I ran the opt-in test (`npm run test:concurrency`, with both opt-in flags set) against the disposable Neon branch `fundora-r5-concurrency-test`, whose parent is `development`. The terminal result for `Neon concurrent-removal-race: one removal wins across separate backends` was 1 test, 1 passed, 0 failed, 0 skipped, about 10.96 seconds in total and about 10.41 seconds for the test itself. Its assertions passed:

1. The competing removal transactions and the observer used separate PostgreSQL backends.
2. PostgreSQL lock observation confirmed that transaction B was blocked by transaction A on the application-row lock.
3. Transaction A's removal succeeded.
4. Transaction B rejected with `AssignmentNotRemovableError`.
5. The assignment episode remained in history with `removedAt` set and `completedAt` null.
6. Exactly one `REVIEWER_REMOVED` timeline event existed for the episode, with the expected actor, application and reason.

This confirms that the application-row `FOR UPDATE` lock serializes concurrent removals, with the loser seeing the committed removal. The conditional update remains a backstop and was not exercised. The test intentionally committed fixture records to the disposable branch, because append-only history triggers prevent deleting episodes and timeline events; the branch therefore needed to be deleted, and at the time of this entry I had not deleted it. (Later on December 8, 2026 I deleted it; I verified in the Neon console that only the `production` and `development` branches remained.) I am not recording any other test result from that run. The test, its package script and these documentation updates are uncommitted. R5 stays in progress until final review and the commit and push. (Later committed and pushed: the test and script in `2bb6b50`, the DELETE fix in `d4196b7`; R5 is complete.)
## Requirement 5, regression defect: assignment removal rejected by the request-body check

During manual browser regression on the development database, I created Ethan Chen's assignment, changed its due date from December 18 to December 19, 2026 (revision 1 to 2), and then clicked Remove assignment. The UI showed "This action does not accept assignment fields." After a refresh, the assignment was still Active with due date December 19 and revision 2, so nothing had been removed. Server-side, `validateEmptyActionBody` in `src/lib/assignments/handlers.ts` runs before the removal service. The UI sent DELETE with no body and no `Content-Type`. The check only skips body reading when `request.body === null`; in the Next.js runtime that evidently was not the case, so the request fell into the JSON reader, which rejects a missing content type with that same message (status 415). I did not capture the network log, so the exact status is inferred from the code. My handler tests built a bare `Request` whose `body` is genuinely `null`, which is why they never exercised this path.

I kept the backend validation strict and changed the frontend instead: removal now sends an explicit `{}` with `Content-Type: application/json`, built by a small exported helper, `buildAssignmentMutationInit`, which all three mutations (create, due-date update, removal) now use. The episode ID stays in the URL path and no assignment fields are sent. I added a component test for the helper's output and a handler test showing that `{}` reaches the removal service while a body with fields (400), a `text/plain` body (415) and a body without a content type (415) are rejected without calling it. The existing no-body DELETE test is unchanged. I did not change the removal service, repository, schema or migrations.

Verification I ran: focused handler and component tests 24 passed, 0 failed; `npm test` 158 total, 147 passed, 0 failed, 11 skipped (opt-in database tests); `npx tsc --noEmit`, `npm run lint` and `npm run build` passed. After the fix, I repeated the removal in the browser: the assignment showed Removed, and after a refresh it remained Removed with its history and due date preserved. The Neon integration test passed and verified that COI removal preserves an incomplete review draft. I did not independently verify whether Amina's specific manually tested assignment had a pre-existing draft. The change is uncommitted; the remaining R5 finalization is this documentation correction, then committing and pushing the fix. (That fix was subsequently committed and pushed in `d4196b7`.)

I started R6 with a read-only audit. The Program Officer list already searched in the database (organization name and contact email), filtered by status, funding round and active/archived view, and paginated with totals, but its order was fixed at `createdAt` descending then `id` ascending. The reviewer list had no query parameters at all. I limited this step to sorting the Program Officer list and did not touch reviewer code, authentication, the schema or migrations.

I added validated `sort` and `direction` parameters to `parseApplicationListQuery`. The allowlist is `createdAt`, `submissionDate`, `amountRequested`, `organizationName` and `status`, with `asc` or `desc`. The default is `createdAt` descending; if only `sort` is given, each field uses its own default direction (newest or largest first for dates and amounts, ascending for name and status). Invalid, empty and repeated values are rejected by the same rules as the other list parameters. A new pure helper, `buildApplicationOrderBy` in `src/lib/grant-applications/list-order.ts`, turns the validated values into a Prisma `orderBy` and always appends `id` ascending, so rows with equal sort values do not move between pages. The repository uses it, so sorting happens in the database. The list component adds Sort by and Order selects to the GET form, and tabs, pagination links and Clear keep the selected sort.

Two behaviours I want to remember: `status` sorts by the PostgreSQL enum declaration order (lifecycle order), not alphabetically, and `organizationName` follows the database collation. My service tests use an in-memory repository that only simulates the sort, so the real Prisma ordering is covered only by the `buildApplicationOrderBy` unit test; I have not run a database-backed sort test. While writing the tie-break test, my first fixture failed because every test record shares one contact email, so the search term matched all of them; the fault was in the fixture, and I corrected it.

Verification I ran: focused validation, service and handler tests reported 42 total, 39 passed, 0 failed, 3 skipped; `npm test` reported 156 total, 145 passed, 0 failed, 11 skipped (opt-in database tests, including the concurrency test); `npx tsc --noEmit`, `npm run lint` and `npm run build` passed. This work is uncommitted. Still open for R6: reviewer-side search, filtering, sorting and pagination, and checking how `contains` treats `%` and `_`.

I then wrote an opt-in PostgreSQL test for the sorting, `src/lib/grant-applications/prisma-repository.integration.test.ts` (added to the `npm test` file list; it needs `FUNDORA_DATABASE_INTEGRATION=1`). It refuses to run unless both `DATABASE_URL` and `DIRECT_URL` point at the development Neon host, and it does everything inside one transaction that it rolls back, so it commits no rows (the same rollback-probe approach as my other Neon tests). It creates a throwaway owner, funding round and six applications with ties in every sortable field, and amounts whose numeric order differs from their text order. It checks all five fields in both directions against a reference order, id-ascending tie-breaking for equal `createdAt` values, `skip`/`take` pages of two across the tied `status` boundary (no duplicates or gaps), and amount sorting combined with a status filter and pagination. Limitation: the repository method uses the global Prisma client and cannot see uncommitted rows, so the test runs the same `where` shape and `buildApplicationOrderBy` through the transaction client rather than calling `applicationRepository.listApplications`. Verification status: I ran it only without the flag (skipped); `npm test` 159 total, 147 passed, 0 failed, 12 skipped; `npx tsc --noEmit`, `npm run lint` and `npm run build` passed. I have not run the test against the database, so the real PostgreSQL ordering is still unverified until I run it and record the output.

My first real run against the development database failed with a Prisma interactive-transaction timeout: the transaction expired after the 5 s default (about 5.3 s) during a later `findMany`, so no sorting assertion result came from it. The cause is the roughly two dozen sequential queries (including one `create` per application) over a remote connection inside one transaction. I adjusted the test harness only: the six applications are now created with a single `createMany`, and this test's transaction has an explicit `maxWait` of 10 s and `timeout` of 30 s. I did not change global Prisma settings, the assertions or the host guard, and I have not re-run it against the database since, so I am not claiming PostgreSQL sorting has passed. After the change: the file without the flag is skipped; `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build` results are recorded in the daily log.

I then implemented R6 Step 2: server-side search, filtering, sorting and pagination for the Reviewer's active assignment list. Before changing anything I read the reviewer API, service, repository, validation, page and list component. The list previously took no parameters and returned up to 100 rows. I did not change R5 assignment creation, due-date, removal or COI workflows, the schema, migrations, `.env` or `prisma/seed.ts`.

Design: `parseReviewerAssignmentListQuery` in `src/lib/reviews/validation.ts` accepts only `page`, `pageSize` (default 25, maximum 100), `search` (at most 100 characters), `fundingRoundId` (UUID), `status` (`ASSIGNED` or `UNDER_REVIEW` only), `sort` (`dueDate`, `assignedAt`, `organizationName`, `status`) and `direction`. Unknown keys, including `reviewerId`, and repeated keys are rejected with 400. The default is due date ascending. The reviewer identity is never read from the request: the handler authenticates first and passes `user.id` from the session. A new pure module, `src/lib/reviews/assignment-list-query.ts`, builds the Prisma `where` (that reviewer, not removed, not completed, application ASSIGNED or UNDER_REVIEW, and no conflict declaration by that reviewer, exactly the previous eligibility rules, plus the search and filters) and the `orderBy`, which always ends with `id` ascending. The repository runs `findMany` with `skip`/`take`, a `count` and the funding-round options in one `$transaction`, so filtering, sorting and paging happen in the database. The funding-round options come only from that reviewer's own eligible assignments. `GET /api/reviewer/assignments` now returns `assignments` plus `pagination` (page, pageSize, total, totalPages). The reviewer dashboard keeps its earlier behaviour by requesting page size 100. A new `ReviewerAssignmentControls` component adds search, funding round, status, sort and order controls and Previous/Next links that carry every parameter; the page falls back to the default view with a message if the URL parameters are invalid.

I inspected the Completed Reviews page (`/reviewer/completed-reviews`); it is not part of this step's brief, so I left it unchanged.

Tests I added or updated: parser tests (defaults, every field and direction, invalid, repeated, unsupported and `reviewerId` parameters, status limited to the two active states, page-size bounds); builder tests (the session reviewer and the eligibility conditions stay in the `where`, and every sort ends with the `id` tie-breaker); a service test over an in-memory repository covering Reviewer A versus Reviewer B isolation, conflicted-reviewer exclusion, a removed assignment, search, funding-round and status filters, all four fields in both directions, `id` ties, pagination with totals and a combined search/filter/sort; handler tests (session reviewer used, query passed through, pagination body, 400 for client `reviewerId`, repeated and invalid parameters, and the existing 401, 403 and sanitized 500 tests updated for the new signature); and UI tests that the controls and pagination links preserve the parameters. While finishing, a PowerShell edit I made left literal `\n` text in `service.ts`, which TypeScript caught; I fixed it by hand. One of my handler test expectations assumed zero pages for an empty result; the implementation reports a minimum of one page, matching the UI, so I corrected the test.

Verification I ran: `npm test` 168 total, 156 passed, 0 failed, 12 skipped (opt-in database tests); `npx tsc --noEmit`, `npm run lint` and `npm run build` passed; `git diff --check` reported no whitespace errors. Limitations: the service test's in-memory repository only simulates the filtering and sorting, so the real Prisma `where` and `orderBy` for the reviewer list are covered only by the pure builder tests and I have not run a database-backed reviewer-list test; `status` sorts by PostgreSQL enum order and `organizationName` by database collation; I have not checked how `contains` treats `%` and `_`; I have not tested the new controls in a browser. This work is uncommitted.

A read-only review of Step 2 then found a form bug: the filter form submits `fundingRoundId=` and `status=` when "All" is selected, and my parser rejected those empty values, so a valid submission would have fallen back to the default view with an error message. I changed `parseReviewerAssignmentListQuery` to treat an empty `fundingRoundId` or `status` as an omitted filter. Non-empty invalid values, repeated keys and unknown keys (including `reviewerId`) are still rejected, and the where clause, ordering, URL generation and pagination are unchanged. I added parser tests for each empty value alone and together (with search, sort, page and page size still parsing) and a handler test for the empty values, and moved `status=` out of the invalid list, adding repeated empty-value cases. Verification I ran: focused validation and handler tests 22 total, 22 passed; `npm test` 170 total, 158 passed, 0 failed, 12 skipped; `npx tsc --noEmit`, `npm run lint` and `npm run build` passed; `git diff --check` reported no errors. I have not verified the form in a browser.

I then wrote an opt-in PostgreSQL test for the reviewer list, `src/lib/reviews/assignment-list.integration.test.ts` (added to the `npm test` file list; it needs `FUNDORA_DATABASE_INTEGRATION=1`). So that it exercises the real implementation instead of a copy of the query, I made one small refactor in `src/lib/reviews/prisma-repository.ts`: the three queries (page, count, funding-round options) are now built by an exported `buildReviewerAssignmentListQueries(client, reviewerId, query)`, and the row mapping by an exported `toReviewerAssignmentPage`. `reviewRepository.listReviewerAssignments` calls them with the global client in one `$transaction`, exactly as before; the test calls the same functions with the transaction client (the global-client method cannot see uncommitted rows). The test refuses to run unless both `DATABASE_URL` and `DIRECT_URL` use the development Neon host `ep-blue-flower-biu7tawa.c-5.ap-southeast-1.aws.neon.tech`, writes everything inside one transaction with an explicit test-local `maxWait` of 10 s and `timeout` of 90 s, and always rolls it back. Fixtures: three users, two funding rounds, ten applications and episodes for two reviewers, with ties in due date, assignment date and organization name, plus reviewer A's conflicted, removed and completed episodes and reviewer B's own episode. Assertions: all four sort fields in both directions against a reference order including the `id` tie-breaker, default order, case-insensitive search, funding-round and status filters alone and together, empty filters behaving as omitted, reviewer isolation (A never sees B's or the ineligible rows; B sees only its own), funding-round options limited to the reviewer's own, and pages of two with no duplicates or gaps, stable repeat reads and correct totals. Unverified assumption: inserting episodes that are already removed or completed might be rejected by a database trigger; I could not check that without connecting.

Status, kept separate: implementation done; automated unit tests passed (below); browser verification not done; PostgreSQL verification not done: I have only run the new file without the flag, where it is skipped, and I am not claiming it passes until I run it and record the output. After the refactor and new file: focused reviewer tests 37 total, 36 passed, 1 skipped; `npm test` 171 total, 158 passed, 0 failed, 13 skipped; `npx tsc --noEmit`, `npm run lint` and `npm run build` passed; `git diff --check` reported no errors. That was the state when I wrote the test; the entry below supersedes it.

**December 8, 2026 — R6 completion and verification.** Both PostgreSQL integration tests have now been run against the development database and passed: the Program Officer sorting test (`src/lib/grant-applications/prisma-repository.integration.test.ts`) reported 1 passed, 0 failed, 0 skipped, and the Reviewer assignment-list test (`src/lib/reviews/assignment-list.integration.test.ts`) reported 1 passed, 0 failed, 0 skipped. The earlier entries saying these tests had not been run against the database describe the state at that time. I also manually verified in the browser reviewer search, funding-round and status filters, combined filters, organization sorting and descending order. The latest full `npm test` reported 171 total, 170 passed, 0 failed, 1 skipped; the one skipped test is the opt-in concurrent-removal race test, a deliberate skip and not a failure. `npx tsc --noEmit`, `npm run lint` and `npm run build` passed. R6 is implemented and verified for the Program Officer list (allowlisted sorting with an `id` tie-break added to the existing search, filters and pagination) and the Reviewer active assignment list (search, funding-round and status filters, sorting, pagination with totals, session-derived reviewer identity, COI and eligibility rules retained, and empty filter values treated as omitted). Not separately verified: how `contains` treats `%` and `_`. R5 is complete: the DELETE fix is committed and pushed in `d4196b7`, the concurrency test and script in `2bb6b50`, and the disposable Neon branch was deleted with only `production` and `development` remaining.

**December 8, 2026 — R9 Stage 5 final review.** I completed a read-only review of the timeline API, authorization, projections, pagination, comment transaction, UI, page integrations, and append-only trigger test. The full database-independent suite reported 342 tests: 321 passed, 0 failed, and 21 skipped with database integration disabled. `npx tsc --noEmit`, `npm run lint`, and `npm run build` passed. I ran the build with `DATABASE_URL` and `DIRECT_URL` blank; I did not run database integration or browser verification.

The review found that the cursor encoder returns base64url-encoded JSON containing a timeline event UUID. Since base64 is reversible, `nextCursor` allows clients to recover an internal ID even though display-event projections omit it. Per-request authorization remains enforced, so this is not an authorization bypass, but it conflicts with the broader no-internal-ID-disclosure expectation and remains an acceptance caveat. I did not change application source. R9 requires a decision/remediation for the cursor before acceptance. All changes remain unstaged on `master` at `ff0c002`; I performed no database operation, migration, commit, or push.

**December 8, 2026 — R9 cursor confidentiality remediation.** After approval for a dedicated deployment-managed secret, I replaced the Base64URL JSON cursor with versioned AES-256-GCM encryption, a fresh 12-byte nonce, and authenticated data bound to the application ID and sort order. The server requires `APPLICATION_TIMELINE_CURSOR_ENCRYPTION_KEY`, configured as canonical base64url for 32 random bytes and shared by every app instance. It is not stored in `.env`, source, or logs. Cursor tests verify opacity, exact timestamp round-trip, tamper/version rejection, application binding, and equal-timestamp pagination without gaps or duplicates.

Focused cursor, repository, service, handler, and Reviewer eligibility tests reported 30 passed, 0 failed, 0 skipped. `npx tsc --noEmit`, targeted ESLint, and `git diff --check` passed. No database/integration tests were run. This remediation supersedes the earlier Stage 5 cursor finding; no database, migration, seed, staging, commit, or push operation occurred.

**December 9, 2026 � R9 final verification and completion.** I completed the remaining R9 verification. The five focused suites (`validation.test.ts`, `service.test.ts`, `handlers.test.ts`, `prisma-repository.test.ts`, and `application-timeline.test.tsx`) reported 39 passed, 0 failed, and 0 skipped. The full database-independent regression suite reported 342 tests: 321 passed, 0 failed, and 21 skipped because database integration was disabled. Against a disposable Neon branch, I verified real PostgreSQL pagination with 13 passing checks, covering the 50-event first page, encrypted cursor boundary, remaining event, database ordering, and absence of duplicate events. Browser verification confirmed that the Program Officer and Reviewer timeline pagination works, including the Load Older action. `npx tsc --noEmit`, `npm run lint`, `npm run build`, and `git diff --check` all passed. The disposable Neon branch containing pagination fixtures was deleted, and the normal development environment was restored. No commit or push was performed. R9 implementation and verification are complete. I explicitly approved DEC-010 on December 9, 2026, and it is recorded as Accepted in `docs/decisions.md`.

**December 9, 2026 — R10 concurrent-dismissal verification.** I ran the dedicated concurrent overdue-alert dismissal integration test against the disposable Neon branch `fundora-r10-concurrency-test` (parent `development`). The test used two independent Prisma clients and separate transactions to submit concurrent requests through the production service and repository. PostgreSQL lock observation verified that the second request was waiting on the first transaction before I allowed the first to proceed. Both requests succeeded, and the database contained exactly one dismissal record for the same assignment, Program Officer, and due-date revision.

The test reported 1 test, 1 passed, 0 failed, 0 skipped, approximately 8.24 seconds, and exit code 0. I manually deleted the disposable branch after verification. `npx tsc --noEmit --incremental false` passed. `git diff --check` reported no whitespace errors; only existing CRLF/LF warnings appeared. I also manually verified normal and archived overdue-alert dismissal in the browser; the archived flow and refresh persistence are recorded in `docs/daily-progress-log.md`. These checks verify the recorded flows but do not complete the entire R10 requirement review; R10 remains in progress.

**December 9, 2026 — R10 manual due-date revision acceptance verification.** As Luis Rivera,
Program Officer, I opened Overdue Alerts and used the Fresh Start Family Center demo assignment
for reviewer Amina Patel. Its original December 13, 2026 due date was changed to December 8, and
the assignment appeared in the overdue list. After I dismissed it, refreshing kept it dismissed.
Changing the due date again to December 7 made the alert reappear, and I verified that the Alerts
navigation badge incremented correctly when it did. I restored December 13, 2026,
then refreshed and confirmed that the alert was no longer overdue. I restored the demo record's
original due date after testing.

The acceptance flow demonstrated the user-visible effect of revision-specific dismissal: a
dismissal remains effective for the due-date revision that was dismissed, while a later overdue
date can surface a new alert; restoring a future date removes the alert from the overdue list.
This is manual browser verification of this scenario only. It does not establish that all R10
requirements are complete, and I am not claiming production deployment or a full regression run.

**December 9, 2026 — Reviewer assignment layout and R8 analytics verification.** I verified in
the browser that the Reviewer and Due date controls in the Reviewer assignments section of the
Program Officer Applications workflow align on the same row. This was a verification only; I made
no application-code change.

I compared Dashboard Analytics with the current Program Officer records using read-only database
queries. The observed results were 8 open applications, 4 overdue applications (3 active and 1
archived), 1 decision-ready application, and $25,000.00 requested this month. Status counts were
Submitted 2, Assigned 3, Under review 3, and Decided 4. Funding-round counts were 3, 4, 4, and 1.
The status and funding-round totals each reconcile to 12 active applications. The monthly amount
matched an independent SQL aggregate, and I checked the eight weekly decision buckets against the
underlying decision records.

The overdue dashboard metric includes archived applications, as documented in DEC-020. This is a
minor UX clarity observation because the active Applications view excludes archived records; it
does not indicate a calculation error. For this layout and analytics verification, I made no
application-code, database-record, schema, migration, or configuration changes, and I did not
commit or push.

**December 9, 2026 — Per-Funding-Round blind review and verification.** I implemented the
`FundingRound.blindReviewEnabled` setting with a default of `false`, the Program Officer Funding
Rounds controls and APIs, and reviewer-specific identity-masked projections. Program Officers
retain full identity visibility; non-blind rounds retain the normal identity-visible Reviewer
experience. Blind review reduces identity exposure, but free-text comments may still reveal
identity through aliases or contextual details, so I do not describe it as guaranteed anonymity.

At the implementation checkpoint, the focused funding-round, reviewer-projection, timeline,
navigation, and form tests reported 63 total, 63 passed, 0 failed, and 0 skipped. A separate
database-free `npm test` run reported 402 total, 378 passed, 0 failed, and 24 skipped. `npx tsc
--noEmit`, targeted ESLint, `npm run build`, and `npx prisma generate` passed. A later, separate
database-free full `npm test` run reported 388 total, 364 passed, 0 failed, and 24 skipped;
`npx tsc --noEmit`, targeted ESLint, and `npm run build` passed for that run. I retain these as
separate test runs rather than combining their counts.

I subsequently generated and applied the additive migration on a temporary Neon verification
branch and checked migration status; all six migrations were up to date. In the browser, I tested
the Program Officer Funding Rounds page, enabled blind review on a test round, assigned a test
application to a Reviewer, and checked the Reviewer view for masked applicant identity and comments
without author identity. I checked completed-review behavior, confirmed the Program Officer retained
applicant and reviewer identity visibility, and confirmed that a non-blind round retained its
normal identity-visible Reviewer experience.

This migration and browser workflow used test data on a temporary verification branch and did
create test records. It was not a production deployment. I am not claiming exhaustive API coverage,
verification of every possible identity leak, or that the temporary branch remains available.

## Production deployment and verification — December 9, 2026

I deployed Fundora at `https://fundora-azure.vercel.app`, with the Next.js application hosted on
Vercel and the production database hosted on Neon PostgreSQL. I applied production migrations
with `npx prisma migrate deploy`; the Vercel deployment reached Ready. The production build
completed after I configured the package build script as `prisma generate && next build`; the
current `package.json` confirms that script. The hosting project and production database were not
independently accessed during this documentation pass, so these deployment and migration details
are my reports.

I checked the public site, Program Officer login and dashboard, Funding Round management, the
visible Blind Review setting, and creation of a separate production test Funding Round and
application. During this documentation pass, the public URL was opened and the sign-in page
observed; no production login or database access was performed. At that checkpoint, production
Reviewer login and analytics values had not been independently verified. I later manually
reviewed the R1–R10 workflows, as recorded below; I did not separately verify production
reviewer-side Blind Review masking or reconcile analytics values against production data. I
created the test records; they were not inspected or deleted during the earlier documentation
pass, so no cleanup is claimed.

For this documentation pass, the database-free `npm test` command was run with
`FUNDORA_DATABASE_INTEGRATION=0` and `FUNDORA_DATABASE_CONCURRENCY=0`, with `DATABASE_URL` and
`DIRECT_URL` removed from the process. It reported 403 tests: 379 passed, 0 failed, and 24
skipped. The skips are opt-in database integration tests. This run did not contact a database;
TypeScript, lint, and a production build were not run during this documentation-only pass.

At that documentation checkpoint, the deployment record kept my production reports separate from
the sign-in-page observation and the earlier temporary-Neon Blind Review verification. The
five-active-assignment capacity race was then recorded as unverified. No application
implementation, test, schema, migration, production data, or credential was changed for that
documentation work.

## Manual production review of R1–R10 — reported December 9, 2026

I manually reviewed the deployed application against all ten mandatory assignment goals and
confirmed that the required functionality works. My review covered authentication and RBAC,
application management, reviews and conflicts of interest, status lifecycle, reviewer assignments,
search/filter/sort/pagination, bulk assignment and CSV export, dashboard analytics, timeline and
comments, and overdue alerts. I also manually verified Program Officer login and dashboard,
Funding Round management, and creation of a production test Funding Round and application.

This is my reported manual application-level verification, distinct from the automated test
results and database checks recorded in earlier entries. I did not generate new test counts or
claim that the manual review exercised every API authorization edge or database-trigger behavior.
I confirm that R5 and DEC-011's five-active-assignment capacity concurrency work are complete and
verified; this confirmation adds no new test count or detailed test output. Production Reviewer-
side masking for the optional Blind Review feature was not separately checked. The production
migration command is reported as successful; I did not query Neon migration history during this
documentation review.

## Final status confirmation

I confirm that all ten mandatory assignment requirements are **Complete** and **Verified**,
including R5 and DEC-011's five-active-assignment capacity concurrency work. This supersedes the
earlier checkpoint notes above that described DEC-011 as unverified. It does not add a new test
count or detailed test report, and the optional production Reviewer-side Blind Review masking
limitation remains separate.
