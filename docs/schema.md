# Schema

Answer each of these, in your own words.

- Table by table: what columns and types does each one have?
- Which relationships are one-to-many, and which are many-to-many?
- Which constraints are enforced by the database, and which by application code — and why did you draw the line there?
- What did you deliberately denormalise?
- What would break first if this had 100x the data?

## Accepted product invariant — DEC-002 (implementation pending)

Archiving does not cancel assignments or alter review records. An incomplete assignment continues
to count toward the five-active-assignment limit and can become overdue even when its application
is archived. The overdue-alert query must not filter out archived applications; the UI obtains
the application archive state to label the alert **Archived**. A completed or explicitly removed
assignment is no longer eligible for an overdue alert.

This is an accepted behavior, not a finalized physical schema, migration, or tested
implementation. See [DEC-002](decisions.md#dec-002--archiving-does-not-cancel-assignments).

## Proposed schema implications — not yet accepted

The following is a candidate representation for review; DEC-002 does not accept these unrelated
schema and alert-dismissal choices:

- **ReviewerAssignmentEpisode:** `id`, `application_id`, `reviewer_id`, `assigned_by_id`,
  `due_date`, `assigned_at`, and nullable `removed_at`. Each reassignment after removal creates
  another episode, preserving the earlier one.
- **Review:** `id`, `application_id`, `reviewer_id`, criterion scores, comments, draft/completed
  state, and completion time. A database unique constraint on
  `(application_id, reviewer_id)` prevents a second review when a reviewer is reassigned. A draft
  remains associated with that application/reviewer and can be resumed after a valid new
  assignment.
- A partial unique index on `(application_id, reviewer_id)` for assignment episodes where
  `removed_at IS NULL` is one candidate way to prevent duplicate current assignments while
  retaining removed episodes. Prisma may require this index to be expressed in a SQL migration.
- The candidate active-cap query counts episodes that are not removed and do not have a
  completed review. It deliberately does not exclude archived applications.
- The candidate overdue query requires an unremoved assignment episode, no completed review, and
  a due date before the applicable current date. It deliberately does not exclude archived
  applications; the query returns archive state for the UI label.
- **AlertDismissal:** if per-PO dismissal is selected, a candidate record has
  `assignment_episode_id`, `program_officer_id`, `dismissed_due_date_revision`, and
  `dismissed_at`. One possible uniqueness rule is one current dismissal per
  `(assignment_episode_id, program_officer_id)`.
- A `due_date_revision` on the assignment episode, incremented whenever its due date actually
  changes, would let a dismissal apply only to the deadline generation it dismissed. This also
  handles a due date changing back to a previously used date. The implementation-plan DOCX
  instead proposes matching `dismissed_for_due_date` to the current date; that is simpler but
  does not distinguish repeated uses of the same date. The revision approach is a technical
  proposal, not an accepted decision.

No schema, database constraint, or migration has been implemented or verified yet.
