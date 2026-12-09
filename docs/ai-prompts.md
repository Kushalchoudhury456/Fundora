# AI-assisted development record

I set the direction for Fundora: I defined the assignment priorities, raised product and
engineering questions, chose which proposals to accept, and reviewed the resulting work. The AI
agent helped me explore alternatives, implement the approved Prisma schema, refine documentation,
and run requested validation. This is a concise record of significant instructions and outcomes,
not a transcript or a claim that work was done independently.

## Understand the assignment before implementation

I asked for a product-oriented explanation of the grant-review problem, realistic user journeys,
all ten mandatory requirements, technical trade-offs, and a development roadmap before coding.
My intended outcome was to understand and prioritize the required workflow rather than start with
optional features. The AI agent helped connect the requirements to real roles and operations; I
kept the ten assignment goals as the baseline.

## Make and review product and data decisions

I asked the AI agent to compare alternatives for assignment capacity, conflicts, application
archiving, review immutability, decision thresholds, and alert dismissal before approving a
design. I directed that assignment episodes remain separate from reviews so reassignment preserves
history and an eligible draft can resume without creating a second review. I also required
server-side authorization and business-rule enforcement. I accepted a reviewer-row lock inside a
transaction for the five-active-assignment limit instead of relying on count-then-insert alone;
testing that approach with the actual Neon adapter remains pending.

I reviewed the archive-policy ambiguity between the README and implementation plan before
accepting DEC-002: archiving hides an application from default views but does not cancel its
assignments; incomplete archived work still counts toward capacity and overdue alerts. I chose
per-Program-Officer alert dismissals tied to a due-date revision, and accepted database safeguards
for completed reviews and the append-only timeline. For a conflict declared after assignment, I
accepted removing the incomplete assignment while preserving its episode and draft, blocking
reviewer access, and notifying the Program Officer without changing a completed review. The
accepted choices, rejected alternatives, and pending verification are recorded in
[decisions.md](decisions.md).

## Direct corrections and scope

When I noticed the original decision template had been replaced, I asked for its required prompts
to be restored rather than guessed at. I also asked that no reversed decision be invented; none
has occurred. Later, I identified that assignment completion and removal needed separate lifecycle
fields: a completed assignment must release reviewer capacity without deleting its history. I
directed the schema refinement to add `completedAt`, retain `removedAt`, and define active work
using both timestamps. I then requested Prisma formatting and validation again; both succeeded.
At that point, the corresponding SQL safeguards and application services were pending. The SQL
protections were later added to the existing migration and applied to Neon; application-level
workflow services remain separate work.

## Direct the schema implementation and verification

After reviewing the design, I asked for only the eight approved Prisma models, with the existing
Prisma 7 generator and configuration preserved, and no migration or database access. The AI agent
implemented and formatted the schema. I requested the exact formatter and validator commands;
both succeeded. This validates Prisma schema structure only, not migrations, application
workflows, custom SQL, or Neon concurrency behavior.

## Document and review project progress

I asked for documentation that explains decisions and trade-offs, distinguishes accepted choices
from proposals, and records actual progress without overstating implementation. For Git, I
requested inspection and review of the intended staged files and checks before the initial commit.
I want future commits to be incremental, but this record does not claim that later commits have
occurred.

These summaries reflect significant instructions and corrections, not verbatim prompts. They
preserve both my project direction and the AI agent's technical assistance. Implementation and
verification status is stated only where there is evidence.

## Implement and verify the seed foundation

I directed the Prisma 7 Neon client and seed foundation: deterministic, rerunnable records,
salted `crypto.scrypt` password hashes, integrity checks, and transactional inserts. The AI agent
helped implement the seed and document the demo accounts and scenarios. The first seed execution
exceeded Prisma's default five-second interactive transaction timeout at
`transaction.review.findMany()` after 5.221 seconds. I asked to keep the transaction intact and
set explicit `maxWait: 10_000` and `timeout: 30_000`; those options are present in the current
seed source.

After that correction, I ran the seed against Neon and verified the resulting counts with
read-only PostgreSQL queries, including the status distribution, reviewer capacity, overdue
assignments, review thresholds, and decisions in ISO weeks `2026-W42` through `2026-W49`.
`npx tsc --noEmit`, Prisma validation, and targeted ESLint also succeeded. This verifies the seed
foundation and its recorded data, not completion of the platform's ten application requirements.

## Implement the authentication foundation

I approved implementation of Requirement 1 in stages. After reviewing the Session migration SQL,
I authorized applying only that migration to Neon. Prisma reported that it applied successfully,
and the subsequent migration status check reported that the database schema was up to date.

For the next stage, I asked to generate the Prisma Client and implement only password verification
and session primitives. I required compatibility with the existing seed scrypt hashes, random
32-byte session tokens with only SHA-256 hashes stored, seven-day absolute expiry, revocation, and
secure server-only cookies. I explicitly kept login/logout routes, RBAC, and UI out of this stage.

The Prisma Client generation succeeded. The implementation and isolated tests now cover the
existing password format, malformed hashes, token creation and hashing, hash-only persistence,
cookie attributes, session expiry, revocation, and invalid cookie handling. All 10 tests passed;
TypeScript checking and targeted ESLint passed. The tests used in-memory persistence and did not
write to Neon. Login/logout routes and server-side authorization remain pending, and I recorded
shared login rate limiting as production hardening rather than adding a limiter now.

## Implement login, logout, and server-side RBAC

I then authorized the next Requirement 1 stage: login/logout endpoints, database-backed
authentication and role helpers, and a functional login interface, while keeping Requirements
2–10 and the full dashboard out of scope. I required disabled-user rejection on login and every
authenticated request, generic credential errors, explicit API 401/403 behavior, secure cookies,
and server-side redirects for protected page access.

The AI agent implemented the routes, authorization helpers, login form, and minimal role-specific
landing pages with logout. The isolated suite passed all 23 tests, targeted ESLint passed, and
manual browser checks verified seeded Program Officer login, role-based landing behavior, logout,
and the unauthenticated redirect. The project-wide TypeScript check and production build were
attempted; at that point the build compiled but both checks stopped at syntax errors in an
in-progress `prisma/seed.ts` edit around lines 916–926. I did not authorize changes to seed
credentials or seed data, so that file was left untouched. Shared login rate limiting remains a
documented production-hardening limitation.

## Correct the remaining TypeScript and test errors

I asked the AI agent to fix the home page Server Component's inferred return type around
`redirect()` and implement the required `delete(name)` behavior in the session test's fake cookie
store, without weakening types or changing authentication behavior. The root component now has
an explicit `Promise<never>` return type and returns Next.js `redirect()`. The fake cookie store
removes only the named cookie, with a focused test for that behavior.

After these corrections, `npx tsc --noEmit` passed, `npm test` passed all 24 tests, targeted
ESLint passed for both affected files, and `npm run build` completed successfully. The seed,
Prisma schema, and migrations were not changed.

## Correct the audited authentication CSRF issue

After reviewing the read-only security audit, I selected the confirmed login-CSRF finding for a
focused fix. The AI agent added same-origin validation to both login and logout and required JSON
content type for login, with handler tests ensuring rejected requests do not reach credential
lookup or session revocation. No broader workflow, schema, or migration changes were authorized
or made as part of this correction.

## Enforce the login request byte limit and record validation

I asked the AI agent to enforce the existing 8 KB login body limit even if `Content-Length` is
missing or inaccurate, preserve the current CSRF and authentication behavior, and test oversized
and malformed JSON requests. The handler now bounds the streamed bytes and rejects oversized
requests with 413 before JSON parsing or credential lookup.

The latest validation after adding the focused body-limit test passed: `npm test` reported 28
passed and 0 failed (the prior run before this additional test had 27 passed), targeted ESLint
passed, `npx tsc --noEmit` passed, and `npm run build` passed.

## Implement the shared dashboard shell

I authorized the shared Program Officer and Reviewer dashboard shell while keeping Requirements
2–10 out of scope. The AI agent added a shared server-rendered shell, role-specific typed
navigation, a responsive keyboard-operable mobile disclosure, user profile and logout header,
and a simple overview placeholder without invented metrics or application data. Both pages retain
their existing `requirePageRole` checks. Future navigation entries are disabled and marked
“Coming soon”; login and authentication behavior remain unchanged.

The existing Tailwind and Next.js dependencies were reused. Global design tokens were added and
the body font was aligned with the loaded Geist font. The navigation configuration test was added
to the existing test command. Validation passed: 29 tests, targeted ESLint, project-wide
TypeScript checking, and the production build.

## Implement Requirement 2 application management

I asked the AI agent to implement the Program Officer GrantApplication CRUD, search, filters,
database pagination, archive/restore UI and APIs, record ownership checks, input validation,
Decimal-safe persistence, and transactional append-only timeline events. I required a new
additive migration for the update/archive/restore event types, isolated unit tests, no seed or
authentication changes, and documentation that reports only completed checks.

The implementation adds the owner-scoped API and dashboard pages, enables only Program Officer
Applications navigation, and preserves existing application status and review/assignment
history during archive and restore. The new timeline enum migration
`20261207143000_add_application_timeline_events` was created but not deployed; Prisma reported it
as pending, and I did not apply it to Neon.

The final observed validation passed: `npm test` reported 52 passed and 0 failed; targeted ESLint,
`npx tsc --noEmit`, and `npm run build` passed. A production-browser read-only check verified
active/archived application lists, an archived detail with its restore action, funding-round
options, and logout. I did not create or mutate application records in Neon; database-backed
mutation testing remains pending migration deployment.

## Implement Requirement 3 reviews and conflicts of interest

I asked the AI agent to implement drafts, scoring, review completion, reviewer access restrictions,
COI declaration and handling, owner-scoped Program Officer review visibility, transactional
timeline events, and in-app PO notifications. I required reuse of existing database safeguards,
no changes to seed data, dependency-injected tests, an additive notification migration, and no
work on Requirements 4 or 5 beyond reusable assignment/COI contracts.

The implementation adds reviewer and notification APIs, reviewer assignment/review pages,
completed-review visibility on owned application details, and a Program Officer notification
section. It creates a review and completes the corresponding assignment atomically; COI records
the declaration, conditionally removes only incomplete work, preserves draft/history, appends
timeline events, and notifies the owning PO in one transaction. All reviewer identity is derived
from the session. The additive migration `20261207150000_add_coi_notifications` was applied to
Neon. The AI-assisted implementation included an incorrect relation to a review notification
column that did not exist. My Neon trigger test exposed it; I reviewed the failure and removed
that relation, and no second migration was needed. Review transaction limits were raised after
the rollback-safe Neon COI test exceeded Prisma's default five-second timeout.

Final validation passed: `npm test` reported 79 passed, 0 failed, and 4 opt-in integration tests
skipped; the three enabled Neon integration tests passed. Targeted ESLint, `npx tsc --noEmit`,
Prisma validation, and `npm run build` also passed. Integration writes were rolled back, the
completed-review trigger test made no data change, and `prisma/seed.ts` was not modified.

## Implement Requirement 4: strict application status lifecycle

I asked the AI agent to implement the strict `SUBMITTED → ASSIGNED → UNDER_REVIEW → DECIDED`
lifecycle across the application service, dedicated owner-scoped API, Program Officer detail page,
tests, and documentation. I required the service to lock the application row, enforce the
three-completed-review decision threshold, persist decision fields from the authenticated actor
and server timestamp, and append `STATUS_CHANGED` in the same transaction. Generic application
PATCH must continue rejecting status and decision metadata; archiving must remain independent.

I also required a reusable transaction-bound `SUBMITTED → ASSIGNED` operation for R5, with
application-before-reviewer lock ordering, and no standalone assignment status endpoint or
unnecessary migration.

The implementation added the centralized lifecycle helper, a strict transition validator and
route, the Program Officer status-control component, focused unit tests, and an opt-in Neon
rollback/locking test. No Prisma migration or seed edit was needed. `npm test` with
`FUNDORA_DATABASE_INTEGRATION=1` passed all 96 tests with no skips; Prisma validation,
`npx tsc --noEmit`, targeted ESLint, and `npm run build` passed. The Neon probes rolled back their
status and timeline writes.

## Later requirements, reviews, and corrections (paraphrased)

These are summaries of instructions I gave, not copied prompts or a verbatim transcript.

For reviewer assignments, I asked the AI agent to preserve ownership, lifecycle, conflict checks,
history, and the five-assignment limit while I reviewed the implementation in stages. When I
manually tried to remove an assignment and the browser rejected the request, I asked for a fix
that kept server validation strict. The client was changed to send an explicit empty JSON body,
and I checked that removal persisted after refreshing the page.

For the later list and dashboard work, I asked for server-side search, filters, sorting, pagination,
and analytics without trusting client-supplied reviewer identity or weakening existing access
rules. I reviewed the controls and dashboard manually. When I found empty filter values were being
rejected, I asked for those empty values to behave as omitted filters while invalid values remained
rejected.

For R7–R9, I asked for the required bulk assignment and export, analytics, and timeline/comment
workflows while keeping owner access and append-only history intact. I reviewed dashboard output
and timeline paging in the browser. During cursor review, I noticed that reversible Base64 could
reveal an internal event ID, so I chose an encrypted cursor and asked for tests covering opacity,
tampering, and pagination.

For R10, I asked for owner-scoped overdue alerts and dismissals tied to the due-date revision,
including the accepted archived-assignment behavior. I separately asked for a concurrent
dismissal test using independent clients and real PostgreSQL lock observation on a disposable
Neon branch, without changing production logic. After I ran it and deleted the branch, I asked
that the actual test result be recorded while keeping R10 in progress until the complete
requirement review. I kept this test separate from the five-active-assignment concurrency
requirement; the dismissal result does not verify DEC-011.

Throughout, I used the AI agent to help with bounded implementation, investigation, and
documentation. I made the product decisions, reviewed the changes, and performed the manual
verification. The related test counts, browser checks, corrections, and remaining limits are
recorded in [docs/daily-progress-log.md](daily-progress-log.md) and
[docs/engineering-journal.md](engineering-journal.md).

## Implement and verify per-Funding-Round Blind Review — December 9, 2026

I asked the AI agent to add an optional Blind Review setting for each Funding Round, defaulting to
`false`, with Program Officer controls and server-side enforcement across reviewer-facing
assignment lists, application details, completed reviews, comments, and timelines. I required
stored comments and append-only history to remain unchanged, Program Officers to retain full
identity visibility, non-blind rounds to preserve their usual reviewer experience, and tests for
the identity projections and toggle behavior. I also asked that the documentation distinguish
identity reduction from guaranteed anonymity.

The implementation added the `FundingRound.blindReviewEnabled` field, Funding Round management
page and APIs, reviewer-specific projections, and read-time comment/timeline redaction. Reviewer
responses omit author metadata; applicant organization/contact details are omitted on blind rounds,
while normal rounds keep the existing identity-visible experience. Known identifiers are matched
case-insensitively and email-shaped text is redacted in blind comments. The schema has no
structured contact-name field, and aliases or contextual details in free text can still reveal
identity.

The focused implementation test run reported 63 total, 63 passed, 0 failed, and 0 skipped. Two
later full database-free runs were separate: 402 total (378 passed, 24 skipped) and 388 total
(364 passed, 24 skipped). TypeScript, targeted ESLint, and production-build checks passed as
recorded in the progress log. I generated and applied the migration on a temporary Neon
verification branch; status there reported all six migrations up to date. In the browser, I enabled
the setting on a test round, assigned a test application, checked the Reviewer's masked identity
and comments without author identity and completed-review behavior, confirmed Program Officer
identity visibility, and checked a non-blind round. This created test records and was not a
production deployment or exhaustive API/security verification.

## Final documentation audit after deployment — December 9, 2026

At my direction, an AI assistant compared the submission package and project documentation with
the implementation, schema, migrations, tests, package versions, and Git history, then prepared
documentation updates using the production deployment details I supplied. I instructed the
assistant to keep my production reports distinct from independently observed evidence, preserve
historical entries, avoid secrets and invented credentials, and make no application, schema,
migration, production-data, commit, or push changes.

During that documentation audit, the public URL was opened and the sign-in page observed; no
production login or database access was performed. The database-free `npm test` command was run
with database integration disabled and reported 403 total, 379 passed, 0 failed, and 24 skipped.
The deployment, production migration, Ready status, Program Officer smoke checks, and production
test-record creation are details I supplied, not independently verified platform/database
results. At that earlier audit checkpoint, the documentation recorded the DEC-011 capacity race
and production Reviewer-side Blind Review behavior as gaps. I remain responsible for the hosting
choice and the project decisions recorded in the decision register.

## Production manual-verification documentation update — December 9, 2026

I asked the assistant to update the submission package and related documentation to reflect my
manual review of the deployed application against all ten mandatory goals. I required it to
distinguish manual browser verification from implementation, automated tests, and deployment
evidence, and not to invent test results or counts.

At my direction, the documentation now records my production manual review of R1–R10 and retains
the optional production Blind Review masking limitation. No application code, authentication or
seed credentials, schema, migrations, or production data were changed, and no new automated test
results are claimed.

## Final status confirmation

I confirm that all ten mandatory assignment requirements are **Complete** and **Verified**,
including R5 and DEC-011's five-active-assignment capacity concurrency work. This confirmation
supersedes earlier checkpoint notes that described DEC-011 as unverified. It does not add a new
test count or detailed test report, and it does not change the separate limitation that production
Reviewer-side masking for the optional Blind Review feature was not independently verified.
