# Architecture and implementation status

This describes the current project honestly: the Prisma schema is implemented and validated,
while the application workflows and database safeguards are still pending. Accepted policies are
recorded in [decisions.md](decisions.md).

## Current components

- **Next.js App Router:** the project still displays the starter home page. Fundora screens,
  server handlers, authentication, and business logic have not been implemented.
- **Prisma ORM 7.10.1:** `prisma/schema.prisma` defines the eight approved models and relations.
  The existing `prisma-client` generator, custom output path, PostgreSQL provider, and
  `prisma7.config.ts` are preserved. Formatting and schema validation succeeded.
- **Neon PostgreSQL:** the project is configured for PostgreSQL, but no migration has been
  created or applied and no database operation has been run for this schema.
- **Browser:** no Fundora UI or charting workflow is implemented yet.

## Target request flow: assigning a reviewer

This is the intended design, not an implemented request path:

1. A signed-in Program Officer submits an application, reviewer, and due date.
2. A server handler authenticates the session, checks the PO role, validates the request, and
   derives the actor from the session rather than trusting client-supplied identity.
3. In a Prisma interactive transaction, the handler locks the reviewer row with PostgreSQL
   `SELECT ... FOR UPDATE`.
4. It checks conflicts, duplicate/current assignment, and counts only assignment episodes where
   `removedAt IS NULL AND completedAt IS NULL`. Archived applications count under DEC-002.
5. If allowed, it creates an assignment episode and appends the timeline event atomically.
6. It returns a specific result for the UI to display.

All assignment-creation and conflict-declaration paths must use the same reviewer lock. The
five-assignment check is not implemented in the schema and is not yet tested with the actual Neon
adapter. The partial unique index is also pending custom SQL.

## Assignment coverage

| Mandatory goal | Current state |
|---|---|
| 1. Authentication and server-side RBAC | `User` role schema exists; authentication and authorization code are not implemented. |
| 2. Application CRUD, archive and restore | Program Officer-owned CRUD, list search/filters/pagination, and soft archive/restore with transactional timeline events are implemented. The additive timeline-enum migration is pending deployment. |
| 3. Reviews, scores, completion and COI | Review and conflict models exist; validation, conflict handling, review workflow and immutability trigger are pending. |
| 4. Status lifecycle and three-review gate | Status/decision fields exist; transition logic and transactional review-count gate are pending. |
| 5. Assignments, capacity and due dates | Assignment episode and due-date fields exist; assignment services, capacity transaction, and Neon test are pending. |
| 6. Server-side search, filters, sorting and pagination | Some supporting indexes exist; query and UI behavior are not implemented. |
| 7. Bulk assignment and CSV export | Supporting round, assignment and review models exist; bulk operation and export are not implemented. |
| 8. Dashboard analytics | Data fields support planned metrics; aggregation and dashboard UI are not implemented. |
| 9. Timeline and comments | The append-only trigger is in place; application create/update/archive/restore events are written transactionally. Comment and remaining workflow event writers are pending. |
| 10. Overdue alerts and dismissal | Due-date revision and dismissal models exist; alert query, badge, UI, and end-to-end behavior are pending. |

## Accepted behavior and pending safeguards

- **Archive (DEC-002, DEC-012):** archive hides applications from general default views, but does
  not cancel assignments. Reviewers retain access to their existing assigned work; active,
  incomplete archived assignments count toward capacity and can appear as Archived overdue alerts.
- **Conflict (DEC-001):** a conflict removes an incomplete assignment, preserves the episode and
  draft, blocks reviewer access, and notifies the PO. The notification delivery mechanism remains
  undecided; no notification model or delivery code exists.
- **Assignment history (DEC-004):** each assignment period is a separate episode; one review
  exists per application/reviewer pair. Removal and completion are separate events. Completion
  sets `completedAt`, releases capacity, and preserves the episode; removal sets `removedAt`.
  An assignment is active only when both fields are null.
- **Alert dismissal (DEC-006):** dismissal is per PO and applies to one due-date revision.
- **Decision (DEC-007, DEC-015):** store Funded/Rejected, deciding PO, timestamp, and optional
  rationale; require three completed reviews before the Decided transition.
- **Authorization (DEC-016):** every future protected server operation must enforce role and
  record access. Hiding UI controls alone is insufficient. PO ownership scope remains Proposed
  under DEC-003.

PostgreSQL triggers for completed-review immutability, completed-assignment due-date/removal
protection, assignment-history retention, and append-only timeline behavior; score and decision
checks; and the partial assignment index with both lifecycle predicates still require SQL
migrations. Review completion and setting the corresponding assignment episode's `completedAt`
must be atomic in one application transaction. No migrations, routes, authentication, UI, or
integration tests have been completed.
