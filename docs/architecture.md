# Architecture and implementation status

This describes the current project honestly: Requirements 1–3 are implemented, including
authentication, Program Officer application management, reviewer workflows, and COI handling.
Assignment management and Requirements 4–10 remain future work. Accepted policies are recorded
in [decisions.md](decisions.md).

## Current components

- **Next.js App Router:** authenticated dashboard pages and server APIs implement Requirements
  1–3. Reviewer review and COI operations are role- and record-scoped on the server.
- **Prisma ORM 7.10.1:** `prisma/schema.prisma` uses the existing generated-client output and
  `prisma7.config.ts`; review writes and COI handling use interactive transactions.
- **Neon PostgreSQL:** the additive notification migration has been deployed and Prisma reports
  the migration history up to date.
- **Browser:** the shared dashboard provides application management, reviewer assignments and
  review forms, completed reviews, and a Program Officer notification section.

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
| 1. Authentication and server-side RBAC | Database-backed sessions, login/logout, disabled-user checks, and server-side role helpers are implemented. |
| 2. Application CRUD, archive and restore | Owner-scoped APIs and pages, validation, database pagination, and transactional application timeline events are implemented. |
| 3. Reviews, scores, completion and COI | Drafts, scoring, completion, COI, transactional timeline/notification writes, owner-scoped PO visibility, and reviewer access revocation are implemented. |
| 4. Status lifecycle and three-review gate | Status/decision fields exist; transition logic and transactional review-count gate are pending. |
| 5. Assignments, capacity and due dates | Assignment episode and due-date fields exist; assignment services, capacity transaction, and Neon test are pending. |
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
  rationale; require three completed reviews before the Decided transition.
- **Authorization (DEC-016):** every future protected server operation must enforce role and
  record access. Hiding UI controls alone is insufficient. Completed-review visibility on
  application details is scoped to the owning Program Officer.

The existing PostgreSQL safeguards enforce score bounds, completed-review immutability,
assignment history, and append-only timeline behavior. Review completion and setting the
corresponding assignment episode's `completedAt` are atomic. Assignment management, decision
workflows, and Requirements 4–10 remain unimplemented.
