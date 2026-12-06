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
episodes with both lifecycle timestamps null. It is not implemented or verified against the actual
Neon adapter yet (DEC-011).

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

## Still to learn and verify

- Implement migrations for the SQL-only safeguards and test them against PostgreSQL.
- Implement the reviewer-cap transaction and verify lock behavior with the configured Neon
  adapter, including simultaneous assignments and conflict declarations.
- Build and test authentication, record-level authorization, lifecycle operations, review
  completion, decisions, alert behavior, and the remaining assignment requirements.
- Record a genuinely reversed decision only if an accepted or proposed choice is later changed
  because new evidence or implementation experience justifies it. No reversal has occurred yet.
