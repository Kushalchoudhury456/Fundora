# Architecture and implementation status

I have implemented Requirements 1–4, including authentication, Program Officer application
management, reviewer workflows, COI handling, and the strict application status lifecycle. R5 is
partially implemented: assignment services, APIs, and Program Officer assignment management on
application details are in place. R5 verification remains incomplete, and Requirements 6–10 remain
future work. Accepted policies are recorded in [decisions.md](decisions.md).

## Current components

- **Next.js App Router:** authenticated dashboard pages and server APIs implement Requirements
  1–4. Reviewer review and COI operations are role- and record-scoped; the Program Officer
  status-transition endpoint is owner-scoped on the server.
- **Prisma ORM 7.10.1:** `prisma/schema.prisma` uses the existing generated-client output and
  `prisma7.config.ts`; review writes, COI handling, and lifecycle transitions use interactive
  transactions.
- **Neon PostgreSQL:** the additive notification migration has been deployed and Prisma reports
  the migration history up to date.
- **Browser:** the shared dashboard provides application management, reviewer review forms,
  completed reviews, a Program Officer notification section, and an owner-facing status control.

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
   where `removedAt IS NULL AND completedAt IS NULL`. Archived applications count under DEC-002.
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
| 5. Assignments, capacity and due dates | Backend services, owner-scoped Program Officer APIs, and the Program Officer assignment UI on the application detail page support creation/listing, due-date updates, and soft removal with transactional timeline events. The `DUE_DATE_CHANGED` migration is applied on the development Neon branch, and due-date update and persistence were verified in the browser. Live removal-concurrency verification passed on the disposable branch on December 8, 2026 (1 test, 1 passed, 0 failed, 0 skipped); that branch still needs to be deleted. |
| 6. Server-side search, filters, sorting and pagination | Some supporting indexes exist; query and UI behavior are not implemented. |
| 7. Bulk assignment and CSV export | Supporting round, assignment and review models exist; bulk operation and export are not implemented. |
| 8. Dashboard analytics | Data fields support planned metrics; aggregation and dashboard UI are not implemented. |
| 9. Timeline and comments | The append-only trigger is in place; application and review/COI events are written transactionally. Comment workflows remain future work. |
| 10. Overdue alerts and dismissal | Due-date revision and dismissal models exist; alert query, badge, UI, and end-to-end behavior are pending. |

## Accepted behavior and pending safeguards

- **Archive (DEC-002, DEC-012):** archive hides applications from general default views, but does
  not cancel assignments. Reviewers retain access to their existing assigned work; active,
  incomplete archived assignments count toward capacity and can appear as Archived overdue alerts.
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
Live removal-concurrency verification was completed on December 8, 2026 by the opt-in test on the disposable `fundora-r5-concurrency-test` Neon branch (1 passed, 0 failed, 0 skipped); the test and its package script are uncommitted. The R5 diagnostic commit `54af042` is pushed and all five R5 commits are on `origin/master`. The test intentionally committed fixture records to that branch because append-only history prevents row cleanup, so the branch still needs to be deleted. R5 stays in progress until final review, the commit and push, and confirmed deletion of the temporary branch; Requirements 6–10 remain incomplete.
