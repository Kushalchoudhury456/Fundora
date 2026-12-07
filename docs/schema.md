# Database schema

`prisma/schema.prisma` contains the approved models and validates with Prisma 7.10.1. The initial
schema and Session migrations are applied to Neon. The additive migration for the application
timeline enum values has been created but is not yet applied. Accepted product choices are in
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
  `APPLICATION_ARCHIVED`, `APPLICATION_RESTORED`. The last three enum values are in a pending
  additive migration.

### `User`

`id UUID`, unique `email VARCHAR(320)`, `passwordHash TEXT`, `displayName TEXT`, `role
UserRole`, `createdAt TIMESTAMPTZ`. Relations distinguish owned applications, decisions,
reviewer/assigner assignment roles, reviews, conflicts, timeline actors, and alert dismissals.
Hard deletes are restricted by referencing relations.

### `FundingRound`

`id UUID`, unique `name TEXT`, `createdAt TIMESTAMPTZ`; one-to-many with `GrantApplication`.

### `GrantApplication`

`id UUID`, `organizationName TEXT`, `contactEmail VARCHAR(320)`, `amountRequested
NUMERIC(12,2)`, `submissionDate DATE`, `fundingRoundId UUID`, `ownerId UUID`, `status
ApplicationStatus` default `SUBMITTED`, nullable `archivedAt TIMESTAMPTZ`, `createdAt` and
`updatedAt TIMESTAMPTZ`, nullable `decisionOutcome`, `decidedAt`, `decidedById`, and
`decisionRationale`.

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
Those checks and post-completion immutability are not implemented by Prisma schema alone.

### `ConflictDeclaration`

`id UUID`, `applicationId UUID`, `reviewerId UUID`, `reason TEXT`, `createdAt TIMESTAMPTZ`.
Belongs to an application and reviewer. Unique `(applicationId, reviewerId)`; index `reviewerId`.
Conflict blocking, removal of an incomplete assignment, draft preservation, and reviewer-access
revocation require application logic and a transaction.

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

No `InAppNotification` model is present; its delivery mechanism remains proposed.

## Relationships and referential behavior

- `User` (PO) 1-to-many owned applications and assigned/decided records; `FundingRound`
  1-to-many applications.
- Application and reviewer have many assignment episodes over time, but at most one active
  episode (`removedAt IS NULL AND completedAt IS NULL`); a partial unique SQL index is pending.
- Application and reviewer have at most one review and one conflict declaration, each protected
  by a Prisma unique constraint.
- Applications have many timeline events; events reference one actor and optionally an assignment
  episode.
- Assignment episodes have many PO/revision-specific alert dismissals.
- All explicit relations use `onDelete: Restrict` and `onUpdate: Cascade`, protecting historical
  references from deletion.

## Enforcement status

**Represented in Prisma schema:** UUID primary keys; PostgreSQL `NUMERIC(12,2)`, `DATE`,
`TIMESTAMPTZ`, and `JSONB`; enums; foreign keys; unique user email, review pair, conflict pair,
and dismissal key; ordinary indexes; assignment history and due-date revision fields.

**Requires custom SQL before production use:**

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
- Optional checks for positive due-date revisions and nonblank conflict reasons.

**Requires application transactions and server validation:** five-active-assignment limit and
reviewer-row locking, counting only episodes with both lifecycle timestamps null; atomic completion
of a review and its corresponding assignment episode; COI blocking/removal and access revocation;
three-completed-review decision gate; legal lifecycle transitions; role/record-level authorization;
incrementing the due-date revision on an actual date change; review-completion field validation;
timeline event payload validation. Review completion and setting the assignment episode's
`completedAt` must occur in the same transaction so neither can persist alone.

## Validation and remaining work

The Prisma schema was formatted and validated with:

```text
npx prisma format --config prisma7.config.ts
npx prisma validate --config prisma7.config.ts
```

Both commands succeeded. This does not validate custom SQL, apply migrations, connect to Neon, or
verify application behavior. No database or concurrency tests have been run. The reviewer-row
lock still needs testing with the actual Neon adapter; the policy for whether zero requested
amount is valid and the PO ownership visibility decision also remain unresolved.
