# Database schema

`prisma/schema.prisma` contains the implemented models and validates with Prisma 7.10.1. Migration
status is environment-specific: on December 9, 2026, the additive blind-review migration was
applied to a temporary Neon verification branch, where all six migrations were reported up to
date. Separately, I report that production migrations were successfully applied with
`npx prisma migrate deploy`; this documentation pass did not query the production migration table.
Accepted product choices are in
[decisions.md](decisions.md); pending behavior and workflow code are summarized in
[architecture.md](architecture.md).

## Implemented Prisma enums and models

### Enums

- `UserRole`: `PROGRAM_OFFICER`, `REVIEWER`.
- `ApplicationStatus`: `SUBMITTED`, `ASSIGNED`, `UNDER_REVIEW`, `DECIDED`.
- `ReviewStatus`: `DRAFT`, `COMPLETED`.
- `DecisionOutcome`: `FUNDED`, `REJECTED`.
- `TimelineEventType`: `APPLICATION_CREATED`, `STATUS_CHANGED`, `REVIEWER_ASSIGNED`,
  `REVIEWER_REMOVED`, `COMMENT`, `CONFLICT_DECLARED`, `APPLICATION_UPDATED`,
  `APPLICATION_ARCHIVED`, `APPLICATION_RESTORED`, `DUE_DATE_CHANGED`.

### `User`

`id UUID`, unique `email VARCHAR(320)`, `passwordHash TEXT`, `displayName TEXT`, `role
UserRole`, `createdAt TIMESTAMPTZ`, nullable `disabledAt TIMESTAMPTZ`. Relations distinguish
owned applications, decisions, reviewer/assigner assignment roles, reviews, conflicts, timeline
actors, alert dismissals, and Program Officer notifications. Business-history relations restrict
hard deletion; the `Session` relation cascades when its user is deleted.

### `Session`

`id UUID`, `userId UUID`, unique `tokenHash CHAR(64)`, `createdAt TIMESTAMPTZ`,
`expiresAt TIMESTAMPTZ`, and nullable `revokedAt TIMESTAMPTZ`. Each session belongs to one user;
the `(userId, expiresAt)` index supports session lookup. The model was added by
`20261207070409_add_sessions`.

### `FundingRound`

`id UUID`, unique `name TEXT`, `blindReviewEnabled BOOLEAN NOT NULL DEFAULT false`, and
`createdAt TIMESTAMPTZ`; one-to-many with `GrantApplication`. Program Officers configure the
setting independently for each round. Existing rounds receive `false` when the additive migration
is applied. Migration `20261209135247_add_funding_round_blind_review` adds this column with the
database default; it was applied to the temporary Neon verification branch noted above. I report
that production migration execution succeeded; production migration history was not independently
queried in this documentation pass.

### `GrantApplication`

`id UUID`, `organizationName TEXT`, `contactEmail VARCHAR(320)`, `amountRequested
NUMERIC(12,2)`, `submissionDate DATE`, `fundingRoundId UUID`, `ownerId UUID`, `status
ApplicationStatus` default `SUBMITTED`, nullable `archivedAt TIMESTAMPTZ`, `createdAt` and
`updatedAt TIMESTAMPTZ`, nullable `decisionOutcome`, `decidedAt`, `decidedById`, and
`decisionRationale`. The allowed lifecycle is `SUBMITTED → ASSIGNED → UNDER_REVIEW → DECIDED`.
The shared server-side lifecycle service owns transitions and decision metadata; archiving remains
an independent timestamp and does not change workflow status.
`amountRequested` is denominated in USD by the application-wide product rule; the schema stores
the exact numeric value without a currency column, and the application does not convert currencies.

Relations: many-to-one round and owning PO; optional deciding PO; one-to-many assignment episodes,
reviews, conflict declarations, and timeline events. Archive is a timestamp, not deletion.
Indexes: `(fundingRoundId, status)`, `ownerId`, `submissionDate`, `amountRequested`, `status`,
and `(archivedAt, status)`.

### `ReviewerAssignmentEpisode`

`id UUID`, `applicationId UUID`, `reviewerId UUID`, `assignedById UUID`, `dueDate DATE`,
`dueDateRevision INT` default `1`, `assignedAt TIMESTAMPTZ`, nullable `removedAt TIMESTAMPTZ`,
and nullable `completedAt TIMESTAMPTZ`.

Relations to application, reviewer, assigning PO, alert dismissals, and timeline events. A new
episode records reassignment; removal and completion are distinct lifecycle events, and neither
deletes the episode. An active assignment is one where `removedAt IS NULL AND completedAt IS NULL`.
Completed episodes no longer count toward the five-active-assignment limit, but remain in history.
The review remains unique by application/reviewer rather than being recreated per episode.

Indexes: `(reviewerId, removedAt, completedAt)`, `applicationId`, and
`(dueDate, removedAt, completedAt)`. A partial unique index on
`(applicationId, reviewerId) WHERE removedAt IS NULL AND completedAt IS NULL` is **not** in the
Prisma schema; it requires custom SQL.

### `Review`

`id UUID`, `applicationId UUID`, `reviewerId UUID`, nullable integer `impactScore`,
`feasibilityScore`, `budgetJustificationScore`, nullable `comments TEXT`, `status ReviewStatus`
default `DRAFT`, `createdAt`/`updatedAt TIMESTAMPTZ`, nullable `completedAt TIMESTAMPTZ`.

Relations to application and reviewer. Unique `(applicationId, reviewerId)` prevents a second
review across assignment episodes. Indexes `(applicationId, status)` and `(reviewerId, status)`.
Drafts may be incomplete; completion requires three scores from 1–5 and nonblank written comments.
PostgreSQL checks and the completed-review immutability trigger provide database backstops.

### `ConflictDeclaration`

`id UUID`, `applicationId UUID`, `reviewerId UUID`, `reason TEXT`, `createdAt TIMESTAMPTZ`.
Belongs to an application and reviewer. Unique `(applicationId, reviewerId)`; index `reviewerId`.
The review service transaction records the declaration, removes only an incomplete assignment,
preserves its draft and history, appends timeline events, creates the PO notification, and
immediately blocks subsequent reviewer access.

### `TimelineEvent`

`id UUID`, `applicationId UUID`, `actorId UUID`, nullable `assignmentEpisodeId UUID`,
`eventType TimelineEventType`, nullable `payload JSONB`, `createdAt TIMESTAMPTZ`.
Relations to application, actor, and optional assignment episode. Indexes
`(applicationId, createdAt)` and `(actorId, createdAt)`. Append-only behavior requires a custom
SQL trigger; event payload validation is application logic.

### `AlertDismissal`

`id UUID`, `assignmentEpisodeId UUID`, `programOfficerId UUID`, `dismissedRevision INT`,
`dismissedAt TIMESTAMPTZ`. Relations to assignment episode and PO. Unique
`(assignmentEpisodeId, programOfficerId, dismissedRevision)` and index
`(programOfficerId, dismissedAt)`.

### `InAppNotification`

`id UUID`, `programOfficerId UUID`, `applicationId UUID`, `conflictDeclarationId UUID`,
`message VARCHAR(240)`, `createdAt TIMESTAMPTZ`, and nullable `readAt TIMESTAMPTZ`. Each conflict
declaration can create at most one notification. Recipient/read-state and application indexes
support the Program Officer view; foreign keys preserve the related history.

## Relationships and referential behavior

- `User` (PO) 1-to-many owned applications and assigned/decided records; `FundingRound`
  1-to-many applications.
- Application and reviewer have many assignment episodes over time, but at most one active
  episode (`removedAt IS NULL AND completedAt IS NULL`); a partial unique SQL index exists in
  PostgreSQL but is not represented in the Prisma schema.
- Application and reviewer have at most one review and one conflict declaration, each protected
  by a Prisma unique constraint.
- Applications have many timeline events and notifications; events reference one actor and
  optionally an assignment episode.
- Each notification belongs to the owning Program Officer and references its application and COI.
- Assignment episodes have many PO/revision-specific alert dismissals.
- Business-history relations use `onDelete: Restrict` and `onUpdate: Cascade`, protecting
  application, review, assignment, notification, timeline, and dismissal references. The
  `Session.user` relation is the exception: it uses `onDelete: Cascade` so deleting a user removes
  that user's sessions.

## Enforcement status

**Represented in Prisma schema:** UUID primary keys; PostgreSQL `NUMERIC(12,2)`, `DATE`,
`TIMESTAMPTZ`, and `JSONB`; enums; foreign keys; unique user email, review pair, conflict pair,
and dismissal key; ordinary indexes; assignment history and due-date revision fields.

**Existing PostgreSQL safeguards (preserved):**

- Partial unique index for one active assignment episode per application/reviewer, using both
  `removedAt IS NULL` and `completedAt IS NULL`.
- A check constraint preventing an episode from being both completed and removed.
- A trigger preventing due-date changes or removal after completion, and preventing hard deletion
  of assignment episodes so history is preserved.
- Score `CHECK` constraints for each non-null score being between 1 and 5.
- Completion check requiring all scores, nonblank comments, and `completedAt` for completed
  reviews.
- Trigger rejecting updates/deletes to completed reviews while allowing draft completion.
- Trigger rejecting updates/deletes to all timeline events.
- Decision-field consistency check (a Decided application must have an outcome, timestamp, and
  deciding PO; undecided applications must not).
- Nonblank conflict reason and assignment lifecycle protections.
-   The allowed status-transition graph is enforced by the shared server-side lifecycle service,
  not by an additional schema trigger. Its status API and assignment creation use the
  transaction-bound helper.

**Implemented application transactions and server validation:** review completion and its
assignment episode update are atomic; COI declaration, incomplete-assignment removal, timeline
events, and the Program Officer notification are atomic. Reviewer identity comes from the
authenticated session, and reviewer access requires an eligible assignment with no COI. Program
Officer review and notification reads are owner-scoped. Lifecycle transitions lock the
application row, check the current status and owner, count completed reviews before a decision,
update decision fields, and append `STATUS_CHANGED` in one interactive transaction. The
transaction also conditionally updates the expected current status as a concurrency backstop.
R4 required no schema change or migration. Assignment capacity is enforced by application
transactions and locking rather than a Prisma constraint. I confirm the R5/DEC-011 capacity
concurrency work is complete and verified; this confirmation does not add a test count or alter
the distinction between application-level enforcement and database constraints. Due-date updates,
assignment workflows, and overdue alerts are implemented.

## Validation and remaining work

The Prisma schema was formatted and validated with:

```text
npx prisma format --config prisma7.config.ts
npx prisma validate --config prisma7.config.ts
```

Both commands succeeded in the recorded validation. The COI notification migration was recorded
as applied to Neon during its implementation stage; the current branch for that historical status
is not specified here. The blind-review migration status was checked on the temporary verification
branch, where all six migrations were reported up to date. I report successful production
migration execution, but this documentation pass did not inspect the production database migration
table. Unit tests cover review validation, authorization, draft and completion behavior, COI edge
cases, lifecycle transitions, transactional rollback, and owner scoping. The opt-in Neon
integration suite verifies transaction rollback and application-row locking for the lifecycle
transition.
