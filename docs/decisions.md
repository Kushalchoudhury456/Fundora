# Decisions

Log the decisions that actually shaped this codebase — the ones where a real alternative existed and
you picked one. At least five entries. For each: what you chose, what you rejected, and why. At least
one entry must be a decision you later reversed — say what changed your mind. It can be any entry
below, not necessarily the last one; add a **Later reversed:** line to whichever one it is.

## Decision 1

- **Chose:**
- **Rejected:**
- **Why:**

## Decision 2

- **Chose:**
- **Rejected:**
- **Why:**

## Decision 3

- **Chose:**
- **Rejected:**
- **Why:**

## Decision 4

- **Chose:**
- **Rejected:**
- **Why:**

## Decision 5

- **Chose:**
- **Rejected:**
- **Why:**

## Recorded decision — DEC-002 — Archiving does not cancel assignments

- **Status:** Accepted
- **Decision date:** 2026-12-06
- **Requirement / problem:** The assignment distinguishes archiving an application from
  destroying its review history, but does not state that archiving cancels assignments. It also
  defines an active assignment by review completion and an overdue assignment by missing its due
  date.
- **Question investigated:** Should archiving hide only the application, or also stop its
  assignments from consuming reviewer capacity and appearing in overdue alerts?
- **Assignment references:**
  - [README.md](../README.md), Goal 2: archiving hides an application from default views without
    destroying review history.
  - [README.md](../README.md), Goal 5: an assignment is active until its review is completed; an
    incomplete review past its due date is overdue.
  - [README.md](../README.md), Goal 10: assignments that count as overdue appear in PO alerts;
    the alert can return after a due-date change and a later missed deadline.
  - [implementation-plan.docx](implementation-plan.docx): the proposed Goal 10 query specifies
    assignments on “non-archived apps.” Its Goal 5 note separately says to decide and document
    whether archived applications count toward the active-assignment limit.
- **Approaches considered:**
  1. Treat archive as visibility-only; keep incomplete assignments active and alertable.
  2. Treat archive as cancellation; exclude its assignments from capacity and alerts, or remove
     those assignments automatically.
- **Chosen:** Archiving hides an application from default views but does not cancel its
  assignments. Incomplete assignments on archived applications continue counting toward the
  reviewer's five-active-assignment limit and continue appearing in Program Officer overdue
  alerts. Label those alerts **Archived**. Completing or explicitly removing an assignment removes
  its overdue alert. A changed due date must allow an alert to reappear when that new due date
  becomes overdue.
- **Rejected:** Excluding archived applications from the active-assignment count and overdue-alert
  query, or silently removing assignments on archive.
- **Why:** The README says archiving hides the application without destroying review history; it
  does not say that archiving cancels outstanding work. The README's overdue definition depends on
  completion and due date, without an archive exception. Excluding archived assignments could
  silently free reviewer capacity and hide missed work. Explicit removal provides a visible way
  for a PO to end an assignment.
- **Trade-offs and risks:** Archived work can continue consuming a reviewer's capacity and can
  create alerts that a PO may consider stale. The UI must identify archived applications and make
  the assignment-removal path clear. This decision assumes archive is not a cancellation action.
  If the organization later defines archive as cancellation, that behavior should be reconsidered
  as a new decision rather than inferred.
- **AI discussion:** The earlier recommendation was to include archived assignments based on the
  README's archive and overdue wording. The implementation-plan DOCX proposes excluding archived
  applications from alerts. The user reviewed the alternatives and explicitly accepted the choice
  above; the DOCX proposal was not treated as an assignment requirement.
- **Implementation implications:** Archive/restore changes application visibility only. Capacity
  and overdue queries must not exclude records solely because the application is archived. The
  alert UI must display an Archived label. Completion and explicit assignment removal must stop
  the alert. Due-date changes must create a new alert-eligible deadline generation.
- **Affected files:** This decision record, [architecture.md](architecture.md), and
  [schema.md](schema.md) document the accepted policy. Application code and migrations have not
  been changed.
- **Verification plan:** With an archived application and an incomplete assignment, verify that
  the assignment still consumes capacity and appears as an Archived overdue alert after its due
  date. Verify completion and explicit removal clear the alert. Dismiss an alert, change its due
  date, and verify it returns when the new deadline passes. These tests have **not** been run.
- **Learning:** To be recorded after implementation and verification; no implementation learning
  is claimed yet.

## Decision status register

The five numbered sections above are the original assignment template prompts. Until filled with
actual decisions, they do not represent accepted decisions. DEC-002 is the only Accepted decision.
All other discussed decisions remain Proposed:

| Decision ID | Topic | Status |
|---|---|---|
| DEC-001 | Handling a conflict declared after assignment | Proposed |
| DEC-003 | Whether POs can see applications owned by other POs | Proposed |
| DEC-004 | Assignment-episode and review-record schema | Proposed |
| DEC-005 | Visibility of completed reviews to assigned reviewers | Proposed |
| DEC-006 | Per-PO versus shared overdue-alert dismissal | Proposed |
| DEC-007 | Funding decision outcome and supporting fields | Proposed |
| DEC-008 | Due date for bulk assignment | Proposed |
| DEC-009 | Duplicate assignment behavior | Proposed |
| DEC-010 | Additional timeline event types and visibility | Proposed |
| DEC-011 | PostgreSQL concurrency strategy for assignment limits | Proposed |

No decision has actually been reversed yet. Do not invent a reversal; record one only if an
accepted decision is later reconsidered and reversed. The assignment's genuine-reversal
requirement remains outstanding, as does the requirement for at least five actual decision
entries. Proposed entries do not count as decisions that shaped the implemented codebase.
