# Decisions

I record the decisions that shaped this codebase — choices where a real alternative existed. I
include at least five entries and note what I chose, what I rejected, and why. At least one entry
records a decision I later reversed and what changed my mind. I add a **Later reversed:** line to
that entry.

DEC-002 below records a genuine reversal: the original policy that made archived applications
alertable was later revised to exclude them from Program Officer overdue alerts. The original
decision and its reasoning remain in the record.

**Status note:** Each decision's status distinguishes approval from implementation and verification.
I manually reviewed the deployed application against R1–R10 and confirmed the required
functionality works. I also confirm that R5 and DEC-011, including the five-active-assignment
capacity concurrency work, are complete and verified. This status is distinct from automated test
coverage and does not establish every authorization edge case or database-trigger behavior. R8's
dedicated development Neon test and dashboard review are recorded, as is the tested Reviewer
redirect from the analytics route. R9's automated, database, and browser checks are recorded;
TRUNCATE remains untested. R10's revised archive policy passed the documented Neon and browser
checks.

I report that I deployed the application on Vercel, applied production migrations with
`npx prisma migrate deploy`, and completed the listed Program Officer smoke checks. During this
documentation pass, the public URL was opened to its sign-in page only. DEC-022's migration and
reviewer-facing workflow were separately verified on a temporary Neon branch and in the recorded
browser session; that work is not represented as production Blind Review verification.

## Decision 1 — DEC-001 — Handling a conflict declared after assignment

- **Status:** Accepted and implemented; review/COI behavior covered by unit tests
- **Decision date:** 2026-12-06
- **Requirement / problem:** A reviewer can declare a conflict, and a conflicted reviewer can never
  be assigned to that application. The assignment does not define what to do if the conflict is
  declared after an assignment already exists.
- **Question investigated:** How can the system stop conflicted review work without losing a draft
  or rewriting completed work?
- **Approaches considered:** (1) Block only future assignments and leave an existing assignment in
  place. (2) Require a PO to remove it manually. (3) Automatically remove an incomplete assignment
  while preserving its episode and draft.
- **Chose:** On conflict declaration, atomically remove the reviewer's incomplete active
  assignment, retain its assignment history and draft, prevent that reviewer from accessing the
  application, and notify the PO. A completed review remains untouched and immutable.
- **Rejected:** Leaving the assignment active or relying on a later manual cleanup; deleting the
  assignment or draft; modifying a completed review.
- **Why:** Conflict means the reviewer must stop participating. Automatic removal closes the
  access and capacity loopholes immediately; retaining the episode and draft preserves history;
  leaving completed evidence intact avoids rewriting a completed assessment.
- **Trade-offs and risks:** A reviewer may already have seen or partially evaluated the
  application. A completed conflicted review remains visible to authorized users and may affect a
  decision; the PO is notified through the in-app notification view and decides how to handle it.
  Email and push delivery are out of scope.
- **Implementation implications:** Conflict creation and incomplete-assignment removal must be
  atomic with their timeline events and PO notification. Reviewer read/write authorization must
  require a current assignment and no conflict. Assignment creation and conflict declaration must
  serialize on the reviewer row.
- **Verification:** Unit tests cover active/incomplete and completed-assignment COI, preserved
  draft/history, immediate access revocation, duplicate declaration, notification/timeline
  rollback, and completed review preservation. Concurrent assignment creation belongs to
  Requirement 5.

## Decision 2 — DEC-002 — Archiving does not cancel assignments

- **Status:** Revised; archived applications are excluded from overdue alerts and the current policy has passed targeted Neon tests and manual browser verification. I confirm the R5/DEC-011 capacity concurrency work is complete and verified; no separate archived-assignment test result is added here.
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
- **Original choice (later revised):** Archiving hides an application from default views but does
  not cancel its assignments. Active, incomplete assignments on archived applications continue
  counting toward the reviewer's five-active-assignment limit and continue appearing in Program
  Officer overdue alerts. Label those alerts **Archived**. Completing or explicitly removing an
  assignment removes its overdue alert. A changed due date must allow an alert to reappear when
  that new due date becomes overdue.
- **Rejected:** Excluding archived applications from the active-assignment count and overdue-alert
  query, or silently removing assignments on archive.
- **Why:** The README says archiving hides the application without destroying review history; it
  does not say that archiving cancels outstanding work. The README's overdue definition depends on
  completion and due date, without an archive exception. Excluding archived assignments could
  silently free reviewer capacity and hide missed work. Explicit removal provides a visible way
  for a PO to end an assignment.
- **Trade-offs and risks (original choice):** Archived work can continue consuming a reviewer's
  capacity and can create alerts that a PO may consider stale. The current policy preserves the
  assignment and capacity treatment while suppressing alerts during archive.
- **AI discussion:** The earlier recommendation was to include archived assignments based on the
  README's archive and overdue wording. The implementation-plan DOCX proposes excluding archived
  applications from alerts. I reviewed the alternatives and explicitly accepted the choice
  above; the DOCX proposal was not treated as an assignment requirement.
- **Implementation implications:** Archive/restore does not cancel or delete assignments, episodes,
  reviews, due-date revisions, or dismissal records. Archived applications are excluded from
  overdue-alert retrieval, and dismissal requests for them are rejected. Restoring an overdue
  assignment makes it eligible unless that Program Officer dismissed the same due-date revision;
  changing the due date creates a new revision that can become eligible.
- **Later reversed (December 9, 2026):** I revised the alert part of this decision after
  reconsidering the Goal 10 query policy and approving the explicit archive rule. Archiving still
  does not cancel or delete assignment or review history. Archived applications no longer appear
  in Program Officer overdue alerts, and dismissal requests for archived applications are rejected.
  Restoring an overdue assignment makes it eligible again unless a dismissal exists for the same
  Program Officer and due-date revision. A new overdue due-date revision can become eligible while
  the prior dismissal record remains intact. The capacity decision was not changed.
- **Affected files:** This decision record, [architecture.md](architecture.md),
  [daily-progress-log.md](daily-progress-log.md), and [SUBMISSION.md](../SUBMISSION.md) record the
  revised policy. No schema change was required.
- **Verification plan/results:** The current targeted Neon integration tests passed (2 passed,
  0 failed, 0 skipped), and the dedicated concurrent-dismissal Neon test passed (1 passed,
  0 failed, 0 skipped). Focused automated tests cover archived dismissal rejection and alert-list
  and navigation-badge refresh. Manual browser verification confirmed alert suppression on archive,
  eligibility after restoration when the revision was not dismissed, dismissal persistence through
  archive and restore for the same revision, eligibility after a new overdue due-date revision, and
  preservation of assignment and completed-review history. I confirm the R5/DEC-011 capacity
  verification is complete; no separate archived-assignment test count is added here.
- **Learning:** See [engineering-journal.md](engineering-journal.md#product-decisions-that-affect-later-work).

## Decision 3 — DEC-003 — Program Officer application visibility

- **Status:** Accepted and implemented
- **Topic:** Whether a PO can access applications owned by another PO.
- **Chose:** Program Officers can access only applications they own, including application
  details and completed reviews.
- **Rejected:** Allowing every Program Officer to inspect all applications.
- **Why:** Owner-scoped access is consistent with the application management boundary and avoids
  exposing grant and reviewer data across officers.

## Decision 4 — DEC-004 — Assignment episodes and review records

- **Status:** Accepted and implemented; draft/completion behavior covered by unit tests
- **Decision date:** 2026-12-06
- **Requirement / problem:** The same reviewer may be removed and later reassigned, while only one
  review may exist for that reviewer/application pair and an eligible draft must be resumable.
- **Question investigated:** Should reassignment overwrite one assignment row, create a new review,
  or preserve assignment episodes separately from the review?
- **Approaches considered:** (1) Reactivate and overwrite one assignment row. (2) Create a new
  review for every assignment. (3) Keep assignment episodes as history and one review per
  application/reviewer.
- **Chose:** Use separate assignment episodes and review records. Removal timestamps an episode;
  reassignment creates a new episode. Completion sets a separate `completedAt`; it does not set
  `removedAt` or delete the episode. An episode is active only when both `removedAt IS NULL` and
  `completedAt IS NULL`. The review is unique on `(applicationId, reviewerId)`, so a draft remains
  one record and can resume after valid reassignment.
- **Rejected:** Overwriting prior assignment details and creating a second review on reassignment.
- **Why:** Assignment responsibility and assessment content have different lifecycles. Keeping
  them separate preserves due dates/removals while enforcing the one-review requirement.
- **Trade-offs and risks:** Active assignment uniqueness needs a PostgreSQL partial unique index
  using both lifecycle conditions; historical episode and review queries require joining on
  application/reviewer identity. A completed episode releases reviewer capacity but remains in
  history. A draft must not be editable unless the reviewer again has an eligible active assignment.
- **Implementation implications:** Add an assignment episode table with nullable `removedAt` and
  `completedAt`, a partial unique index on `(applicationId, reviewerId)` where both
  `removedAt IS NULL` and `completedAt IS NULL`, and a review unique constraint on the pair.
  Completing the review and setting its episode's `completedAt` must be atomic. Custom SQL must
  prevent a completed episode from later being removed or having its due date changed, and must
  preserve episode history against hard deletion.
- **Verification plan:** Remove/reassign a reviewer and confirm both episodes remain, the same
  draft resumes, only one review exists, and two active episodes cannot be created. Confirm a
  completed episode releases capacity but remains in history, and its due date and lifecycle
  cannot later be changed. Not run.
- **Learning:** See [engineering-journal.md](engineering-journal.md#from-workflow-requirements-to-data-model),
  [engineering-journal.md](engineering-journal.md#separating-assignment-completion-from-removal),
  and [engineering-journal.md](engineering-journal.md#integrity-that-a-schema-does-not-provide-by-itself).

## Decision 5 — DEC-005 — Visibility of completed reviews

- **Status:** Accepted and implemented
- **Topic:** Whether assigned reviewers see other completed reviews before submitting their own.
- **Chose:** Reviewers see only their own completed reviews; completed-review details on an
  application are visible only to its owning Program Officer.
- **Rejected:** Exposing peer reviews to reviewers.
- **Why:** This preserves reviewer privacy while fulfilling Program Officer oversight.

## Decision 6 — DEC-006 — Per-PO alert dismissal and due-date revisions

- **Status:** Accepted; per-PO, due-date-revision-specific dismissal implemented and verified for the recorded scenarios
- **Decision date:** 2026-12-06
- **Requirement / problem:** A PO can dismiss an overdue alert, but a changed due date that later
  passes must make the alert return.
- **Question investigated:** Should dismissal be shared or personal, and how should a dismissal
  distinguish a new deadline from a prior deadline?
- **Approaches considered:** (1) Shared dismissal. (2) Per-PO dismissal keyed to the date value.
  (3) Per-PO dismissal keyed to a monotonically increasing due-date revision.
- **Chose:** Dismissals are per PO and tied to the assignment episode's due-date revision. Changing
  the due date increments the revision in the same transaction. An alert is suppressed only for
  the same PO and revision they dismissed.
- **Rejected:** Shared dismissal and matching only the current date value.
- **Why:** A shared dismissal could hide work from another PO. A revision distinguishes successive
  deadline generations, including a date changed back to a previously used date.
- **Trade-offs and risks:** This stores more dismissal history and requires every due-date mutation
  to increment the revision atomically. The alert is derived from assignment/review state rather
  than stored as a separate alert row.
- **Implementation implications:** Store `dueDateRevision` on each assignment episode. Store
  `assignmentEpisodeId`, `programOfficerId`, `dismissedRevision`, and dismissal timestamp in
  `AlertDismissal`; enforce uniqueness per episode/PO/revision. Exclude archived applications from
  overdue-alert retrieval under the revised DEC-002 policy; restoration reuses the same
  revision-specific dismissal.
- **Verification plan/results:** The targeted Neon tests passed (2 passed, 0 failed, 0 skipped)
  and verified overdue-alert ownership, assignment lifecycle eligibility, the UTC overdue
  boundary, revision-aware and owner-scoped dismissal, and idempotency. Earlier manual browser
  verification of overdue-alert dismissal covered the previous archived-alert policy; it does not
  verify the current archive-exclusion behavior. The dedicated concurrent-dismissal Neon test passed
  (1 passed, 0 failed, 0 skipped; approximately 8.24 seconds; exit code 0): it observed PostgreSQL
  lock contention between independent transactions, both requests succeeded, and exactly one
  dismissal record existed for the same assignment, Program Officer, and revision. The disposable
  branch was deleted after verification. These results cover the recorded scenarios, not every
  case in the original plan; in particular, they do not establish every independent-PO,
  changed-back-date, completion, or removal combination.
- **Learning:** See [engineering-journal.md](engineering-journal.md#product-decisions-that-affect-later-work).

## Decision 7 — DEC-007 — Funding decision fields

- **Status:** Accepted and implemented in reviewer assignment paths; manual archived-workflow
  verification remains unrecorded.
- **Decision date:** 2026-12-06
- **Requirement / problem:** A PO must record a funding decision, but the assignment does not
  specify its values or additional fields.
- **Question investigated:** What is the smallest explicit record that distinguishes funding from
  rejection without adding an unrequested award workflow?
- **Approaches considered:** (1) Store only `DECIDED`. (2) Store outcome, decision time, deciding
  PO, and optional rationale. (3) Also require an awarded amount.
- **Chose:** Store `FUNDED` or `REJECTED`, decision timestamp, deciding PO, and optional rationale.
  Do not store an award amount for now.
- **Rejected:** Status-only decisions and a required award amount.
- **Why:** The outcome records what the PO decided; timestamp and actor support accountability.
  Award amount is not required by the assignment and would expand the funding workflow.
- **Trade-offs and risks:** Other real-world outcomes are not represented. If the program requires
  deferred/withdrawn decisions or awards later, revise the model through a new decision.
- **Implementation implications:** Add nullable decision fields and require them transactionally
  when entering `DECIDED`; clear or reject inconsistent decision data on non-decided records.
- **Verification plan:** Test both outcomes, optional rationale, missing outcome rejection,
  deciding PO attribution, and the three-review threshold. Not run.
- **Learning:** See [engineering-journal.md](engineering-journal.md#product-decisions-that-affect-later-work).

## Decision 8 — DEC-008 — Bulk assignment due date

- **Status:** Accepted; implemented and verified
- **Topic:** How a bulk assignment chooses its due date.
- **Chose:** The Program Officer supplies one due date with the bulk request, applied to each
  attempted pair that is successfully assigned.
- **Rejected:** Inferring a due date from the current date or funding round; the assignment brief
  does not establish such a default.
- **Why:** The existing assignment workflow requires an explicit due date, and reusing that
  validated input avoids introducing a separate or surprising bulk default.
- **Verification:** Covered by bulk validation and handler tests; bulk assignment was verified
  through the browser and targeted Neon integration tests.

## Decision 9 — DEC-009 — Duplicate assignment behavior

- **Status:** Accepted; implemented and verified
- **Topic:** Reporting an attempt to assign a reviewer who already has an assignment or review.
- **Chose:** Refuse a duplicate active assignment as a per-pair `duplicate` outcome. A reviewer
  with an already completed review receives the existing `already_reviewed` refusal outcome.
- **Rejected:** Treating an existing assignment or review as a successful no-op, or failing the
  whole batch because one pair is a duplicate.
- **Why:** The response identifies the affected application/reviewer pair while allowing unrelated
  pairs to complete independently.
- **Verification:** Covered by bulk service tests and targeted Neon integration verification.

## Decision 10 — DEC-010 — Application timeline visibility and comments

- **Status:** Accepted
- **Decision date:** 2026-12-09
- **Implementation status:** Complete and verified
- **Topic:** The event types, access rules, projections, and comment behavior for the R9
  application timeline.
- **Decision:** Expose only
  `APPLICATION_CREATED`, `STATUS_CHANGED`, `REVIEWER_ASSIGNED`,
  `REVIEWER_REMOVED`, and `COMMENT`. A Program Officer can access their own applications,
  including archived applications. A Reviewer can access an application only while the existing
  active-assignment and COI eligibility rules permit it; check eligibility on every read and
  comment write. Keep timeline comments separate from `Review.comments`, derive the comment actor
  from the authenticated principal, cap trimmed comments at 5,000 characters, and use stable
  `(createdAt DESC, id DESC)` keyset pagination. Encrypt versioned cursors with AES-256-GCM,
  a random nonce, and application/order-bound authenticated data; use the deployment-managed
  32-byte base64url `APPLICATION_TIMELINE_CURSOR_ENCRYPTION_KEY` consistently across app instances.
  Return explicit allowlisted projections, with generic assignment/removal events. Program
  Officers see the comment author's display name; Reviewer projections omit author metadata and
  redact known applicant and commenter identities.
- **Alternatives considered:** Displaying other stored event types, returning raw event payloads
  or internal identifiers in display
  projections or client-readable cursors, allowing reviewers to read after their assignment
  becomes ineligible, or updating/deleting existing timeline events. These alternatives were
  considered but not adopted.
- **Implementation rationale:** This approach is intended to preserve existing authorization
  rules and PostgreSQL's append-only event history while limiting the information exposed to each
  participant. Implementation and verification are complete.

## Decision 11 — DEC-011 — Reviewer-capacity concurrency

- **Status:** Accepted, implemented, and verified. I confirm the five-active-assignment capacity
  concurrency work is complete; this status update adds no test count or detailed test output.
- **Decision date:** 2026-12-06
- **Requirement / problem:** The five-active-assignment limit must hold when assignment requests
  arrive simultaneously; count-then-insert alone can over-assign.
- **Question investigated:** Which PostgreSQL/Prisma mechanism serializes competing assignments
  without adding another service?
- **Approaches considered:** (1) Count then insert without locking. (2) Lock the reviewer row in a
  transaction. (3) Serializable transactions with bounded retries. (4) External distributed lock.
- **Chose:** In an interactive Prisma transaction, lock the target reviewer row using PostgreSQL
  `SELECT ... FOR UPDATE`, then check conflict, duplicate/current assignment, and active count
  before inserting the episode and timeline event. The active count includes only episodes where
  both `removedAt IS NULL` and `completedAt IS NULL`. Assignment creation and conflict
  declaration use the same reviewer lock. I confirm the implementation and verification work with
  the project's Neon adapter is complete.
- **Rejected:** Unlocked count-then-insert and an external lock service. Serializable isolation
  remains an alternative if the adapter/locking test fails or transaction contention warrants it.
- **Why:** The database remains the source of truth, and requests for one reviewer serialize
  without blocking unrelated reviewers. A partial unique index separately protects duplicate
  active assignments.
- **Trade-offs and risks:** Correctness depends on every relevant writer using the same lock
  protocol and the lock/query sharing one transaction connection. Adapter behavior, pooler mode,
  deadlocks, and timeouts must be tested. The row lock does not itself enforce the cap if a
  future write path bypasses this service.
- **Implementation implications:** Use the Prisma interactive transaction client for the raw
  lock and all subsequent reads/writes. For bulk operations, acquire locks in deterministic
  reviewer order or process each pair transactionally. Handle only known serialization/business
  errors explicitly; surface unexpected failures.
- **Verification:** I confirm DEC-011 is implemented and verified. Earlier test planning covered
  PostgreSQL concurrency, capacity boundaries, duplicate assignment, conflict races, and completed
  or removed episodes. I am not adding new test counts or claiming additional scenarios beyond my
  completion confirmation.
- **Learning:** See [engineering-journal.md](engineering-journal.md#integrity-that-a-schema-does-not-provide-by-itself).

## Decision 12 — DEC-012 — Reviewer access to archived assignments

- **Status:** Accepted (implementation pending; not verified)
- **Decision date:** 2026-12-06
- **Requirement / problem:** DEC-002 keeps archived assignments active, but hiding those
  applications from reviewers could strand work while it still consumes capacity. The revised
  DEC-002 policy excludes archived applications from PO overdue alerts.
- **Question investigated:** Can a reviewer finish an existing assignment when its application is
  archived?
- **Approaches considered:** (1) Hide archived applications from every reviewer view. (2) Keep
  assigned archived applications available in the reviewer's assignment workflow while hiding
  them from default application browsing.
- **Chose:** Reviewers can continue completing existing assignments on archived applications.
  Active, incomplete archived work continues to count toward capacity under DEC-002, but is
  excluded from PO overdue alerts while the application is archived.
- **Rejected:** Treating archive as a barrier to existing review work.
- **Why:** Archive is not cancellation under DEC-002; retaining reviewer access lets the reviewer
  complete work and release capacity rather than leaving an inaccessible active assignment.
- **Trade-offs and risks:** The application is hidden from general default views but remains
  visible in an assigned-review context. UI must clearly label it archived. New assignments to an
  archived application should be rejected unless a future policy explicitly permits them.
- **Implementation implications:** Reviewer assignment queries include active assignments for
  archived applications; general application lists continue excluding archived records by
  default. Server authorization remains assignment-scoped.
- **Verification plan:** Verify archived assigned work remains openable and reviewable and confirm
  its capacity treatment. Confirm it is excluded from PO overdue alerts while archived and, after
  restoration, is eligible only when no matching revision-specific dismissal exists. Not run.
- **Learning:** See [engineering-journal.md](engineering-journal.md#product-decisions-that-affect-later-work).

## Decision 13 — DEC-013 — Draft completeness and completion validation

- **Status:** Accepted and implemented; validation and completion tests cover these rules
- **Decision date:** 2026-12-06
- **Requirement / problem:** Reviews may be saved as drafts and later completed; the assignment
  requires three 1–5 scores and written comments but does not specify whether drafts can be partial.
- **Question investigated:** Which fields must be present in a draft versus a completed review?
- **Approaches considered:** (1) Require all fields even for drafts. (2) Allow incomplete drafts,
  require every score and nonblank comments at completion.
- **Chose:** Drafts may be incomplete. Completion requires all three scores in the range 1–5 and
  written comments. A completed review cannot be modified.
- **Rejected:** Requiring a fully populated review before saving any draft.
- **Why:** Partial drafts preserve interrupted work while completion remains a well-defined
  assessment.
- **Trade-offs and risks:** UI must distinguish draft from completed and explain missing fields.
  Server validation and database constraints must agree on completion invariants.
- **Implementation implications:** Draft score/comment columns may be nullable. Database checks
  constrain non-null scores to 1–5 and require all scores, nonempty comments, and `completedAt`
  when status is completed. A database trigger protects completed rows from update/delete; server
  validation gives usable errors.
- **Verification plan:** Test partial draft save/resume, invalid score values, completion with
  missing fields/comments, successful completion, and attempted update/delete after completion.
  Not run.
- **Learning:** See [engineering-journal.md](engineering-journal.md#integrity-that-a-schema-does-not-provide-by-itself).

## Decision 14 — DEC-014 — Database protection for immutable records

- **Status:** Accepted and implemented; the existing completed-review and timeline triggers remain in force
- **Decision date:** 2026-12-06
- **Requirement / problem:** Completed reviews cannot be changed and timeline events cannot be
  edited or deleted, including by a PO.
- **Question investigated:** Are server-only guards enough to preserve these records?
- **Approaches considered:** (1) Hide edit/delete controls and reject mutations in application
  handlers. (2) Add database triggers as a second enforcement layer.
- **Chose:** Enforce the rules in server logic and add PostgreSQL triggers that reject updates or
  deletes to timeline events and to completed reviews. The trigger must still permit a draft's
  transition to completed.
- **Rejected:** Relying only on UI or application handlers.
- **Why:** Database protection reduces the chance that another code path or accidental direct
  write rewrites audit evidence.
- **Trade-offs and risks:** Triggers are custom SQL outside the Prisma model and need migration,
  deployment, and integration tests. They do not replace authorization or validation.
- **Implementation implications:** Add trigger functions in a SQL migration; keep event writes
  append-only and preserve foreign-key targets for history.
- **Verification:** The R9 PostgreSQL test rejected timeline-event UPDATE and DELETE attempts and
  verified rollback. TRUNCATE, completed-review trigger attempts, and draft completion were not
  tested by this R9 verification.
- **Learning:** See [engineering-journal.md](engineering-journal.md#integrity-that-a-schema-does-not-provide-by-itself).

## Decision 15 — DEC-015 — Transactional decision threshold

- **Status:** Accepted and implemented; unit and Neon rollback/locking tests passed
- **Decision date:** 2026-12-06
- **Requirement / problem:** An application cannot become `DECIDED` until at least three reviews
  are completed.
- **Question investigated:** How should the server enforce the cross-row count while recording the
  status and audit event consistently?
- **Approaches considered:** (1) Count in the UI or before the transaction. (2) Count and update
  within a transaction while locking the application row. (3) Add a database trigger for every
  status update.
- **Chose:** Enforce the threshold in the lifecycle transaction: lock and owner-scope the
  application row, validate the next lifecycle edge, count completed reviews, reject if fewer than
  three, then conditionally update the status and decision metadata and append `STATUS_CHANGED`
  atomically. Completed reviews are immutable, so a concurrent completion can cause a conservative
  rejection if its commit is not yet visible to the count; retrying is safe.
- **Rejected:** Client-only checks or a count performed outside the decision transaction.
- **Why:** This prevents a status/decision write from succeeding on stale counts and keeps
  decision metadata and audit history consistent.
- **Trade-offs and risks:** The transition graph is enforced by server application paths, not a
  new database trigger. Direct database writes outside those paths do not receive the same graph
  validation; the existing decision-field consistency constraint remains a database backstop.
- **Implementation implications:** Use the shared transaction-bound lifecycle helper for every
  status change. It locks the application row, conditionally updates the expected status, counts
  reviews in the same transaction, and inserts the timeline event with the authenticated actor.
- **Verification:** Unit tests reject zero, one, and two completed reviews and allow both outcomes
  at three; rollback and actual Neon row-lock tests passed.
- **Learning:** See [engineering-journal.md](engineering-journal.md#integrity-that-a-schema-does-not-provide-by-itself).

## Decision 16 — DEC-016 — Server-side RBAC and record-level authorization

- **Status:** Accepted and implemented; reviewer and Program Officer scopes have handler/service tests
- **Decision date:** 2026-12-06
- **Requirement / problem:** The assignment explicitly requires role differences enforced on the
  server and reviewers limited to assigned applications.
- **Question investigated:** Should the browser hide actions, should the application server
  authorize requests, or should PostgreSQL row-level security also be used?
- **Approaches considered:** (1) UI-only controls. (2) Server role and record checks on every
  protected operation. (3) Server checks plus PostgreSQL row-level security.
- **Chose:** Enforce authentication, role checks, and record-level reviewer assignment checks in
  server-side handlers/services on every request. Do not rely on hidden controls. PostgreSQL RLS
  is not part of the initial design.
- **Rejected:** UI-only authorization. RLS is deferred because it adds identity propagation and
  connection-pool complexity without being required by the assignment.
- **Why:** Server checks satisfy the explicit requirement and protect direct API requests. RLS
  could provide defense in depth but must be designed carefully with pooled database connections.
- **Trade-offs and risks:** A missed server authorization check could expose data; centralize
  authorization helpers and test direct requests. If the threat model grows, revisit RLS as a
  separate decision.
- **Implementation implications:** Derive the actor from the verified session, check roles, and
  scope reviewer queries to active eligible assignments, except conflict-declared reviewers are
  denied. PO ownership scope is owner-only under DEC-003.
- **Verification plan:** Test each role against permitted and forbidden server actions, guessed
  application IDs, removed assignments, and conflicted assignments. Not run.
- **Learning:** See [engineering-journal.md](engineering-journal.md#product-decisions-that-affect-later-work).

## Decision 17 — DEC-017 — Narrow in-app notifications for COI

- **Status:** Accepted and implemented; additive migration applied
- **Requirement / problem:** A Program Officer must be informed when a reviewer declares a COI.
- **Approaches considered:** (1) Email or push notifications. (2) A general notification platform.
  (3) A small persistent in-app record scoped to the owning Program Officer.
- **Chose:** Persist one concise notification per conflict declaration, reference its application
  and COI, and provide created/read timestamps in the Program Officer interface.
- **Rejected:** Email, push, and a generalized notification platform.
- **Why:** The requirement needs reliable in-app visibility, not additional delivery channels or
  a broad notification subsystem.
- **Implementation implications:** Create the notification in the same transaction as the COI
  declaration and timeline events; enforce one notification per COI and scope reads by owner.
- **Verification:** Handler/service tests verify owner-only visibility and transactional rollback;
  migration `20261207150000_add_coi_notifications` was deployed successfully.

## Decision 18 — DEC-018 — Application-before-reviewer lock ordering

- **Status:** Accepted and implemented as the R5 transaction contract
- **Requirement / problem:** R5 assignment creation must transition `SUBMITTED` to `ASSIGNED`
  atomically while checking reviewer eligibility and capacity. Future operations that need both
  rows must avoid opposite lock order.
- **Chose:** In the same Prisma interactive transaction, lock and validate the application first,
  call the transaction-bound lifecycle helper when an actual `SUBMITTED → ASSIGNED` transition is
  needed, and only then acquire the reviewer row lock. If the application is already `ASSIGNED` or
  `UNDER_REVIEW`, assignment creation must not emit a same-state transition.
- **Why:** The helper keeps lifecycle updates, decision rules, and status timeline events
  centralized; a shared lock order reduces deadlock risk between assignment operations.
- **Implementation implications:** R5 must call `transitionApplicationStatusInTransaction` with
  the same transaction client used to create the assignment. It must not expose a standalone
  `SUBMITTED → ASSIGNED` status endpoint. The current COI path locks the reviewer only.

## Decision 19 — DEC-019 — Allowlisted, deterministic list sorting

- **Status:** Accepted; implemented for the Program Officer application list and the Reviewer active assignment list (R6); PostgreSQL integration tests passed for both
- **Requirement / problem:** R6 needs server-side sorting without letting clients choose Prisma
  fields or query shapes.
- **Chose:** Validate `sort` against an allowlist and `direction` against `asc`/`desc`. Program
  Officer list: `createdAt`, `submissionDate`, `amountRequested`, `organizationName`, `status`,
  mapped through `buildApplicationOrderBy` to `[{ <field>: direction }, { id: "asc" }]`; default
  `createdAt` descending. Reviewer list: `dueDate`, `assignedAt`, `organizationName`, `status`,
  mapped through `buildReviewerAssignmentOrderBy`, which always ends with `{ id: "asc" }`; default
  `dueDate` ascending. When only `sort` is supplied, each field uses its own default direction.
  Invalid, empty (except empty filter values from the Reviewer form, which mean "no filter") or
  repeated values are rejected like other list parameters.
- **Why:** The `id` tie-breaker makes page boundaries stable when sort values repeat, and an
  allowlist keeps arbitrary field names out of the query.
- **Rejected:** Passing client field names to Prisma, and sorting in JavaScript, which would break
  with pagination.
- **Implications:** `status` sorts by PostgreSQL enum declaration order, not alphabetically, and
  `organizationName` follows the database collation. This applies to both lists.

## Decision 20 — DEC-020 — Program Officer dashboard analytics

- **Status:** Accepted; implementation and dedicated live database verification complete; dashboard display reviewed in screenshots; authenticated Reviewer direct-access attempt to `/program-officer/analytics` redirected to Reviewer Overview. This verifies the tested restriction only, not every role or authorization scenario.
- **Decision date:** 2026-12-08
- **Requirement / problem:** R8 requires Program Officer dashboard counts for open, overdue, and
  decision-ready applications, requested amounts for the current month, status and funding-round
  breakdowns, and weekly decisions over eight weeks.
- **Chose:** Open counts include distinct, owner-scoped, non-archived applications in `SUBMITTED`,
  `ASSIGNED`, or `UNDER_REVIEW`. Overdue counts include distinct owner-scoped applications with at
  least one active assignment episode (`removedAt IS NULL AND completedAt IS NULL`) whose date-only
  `dueDate` is before the current UTC calendar date; archived and decided applications remain
  eligible. Decision-ready counts include only non-archived, owner-scoped `UNDER_REVIEW`
  applications with at least three `COMPLETED` reviews, matching the existing review status and
  lifecycle gate. Drafts do not count.
- **Chose:** The current-month requested amount is the exact database sum of `amountRequested`
  where owner-scoped `submissionDate` is in the UTC month range `[month start, next month start)`.
  Archived and decided applications remain included. The service returns a fixed-decimal numeric
  string without a currency symbol because this is the machine-readable backend contract. The
  application-wide product currency is USD; presentation uses the shared USD formatter without
  changing the returned Decimal string.
- **Chose:** Status and funding-round breakdowns include owner-scoped, non-archived applications.
  Status presentation contains every `ApplicationStatus`, including zero-count statuses. Funding
  rounds use their schema IDs and names. `fundingRoundId` is required in the current schema, so no
  null-round category is synthesized.
- **Chose:** Weekly decisions use `decidedAt` and `DECIDED` status across eight consecutive
  Monday-start UTC buckets, including the current partial week. The query interval is
  `[first-week start, next-week start)`, and all eight buckets are returned with zeroes where
  needed. Timeline events are not used to infer decisions.
- **Security and architecture:** The server runtime requires an authenticated Program Officer and
  derives the owner ID from that session. Every application aggregate is owner-scoped in the
  database. Results contain aggregate counts, dates, status, round IDs/names and amount only; no
  reviewer identities, review content, scores, emails, contact details or COI information. A
  bounded set of aggregate queries avoids loading application rows or issuing per-round queries.
  Prisma performs the amount sum and filtered funding-round relation counts; parameterized
  PostgreSQL queries provide owner-scoped status groups, the completed-review threshold, and the
  zero-filled UTC weekly series. I used SQL for status grouping because the installed generated
  Prisma `groupBy` typing did not type-check this query shape without an unsafe cast. No schema or
  migration change is needed.
- **Rejected:** Client-supplied owner IDs, browser-side aggregation, reviewer analytics,
  application-level review data, timeline-derived decision counts, local-time boundaries, and
  unrequested date filters or outcome breakdowns.
- **Implications:** The authenticated dashboard caller must use the server-only runtime entry
  point. The amount is not a JavaScript floating-point value; the UI presents it as USD through
  the shared exact-string formatter, while the backend contract remains unchanged.

## Decision 21 — DEC-021 — Identity-masked reviewer experience

- **Status:** Accepted; the identity-masking baseline is implemented. See DEC-022 for the
  per-round setting and temporary-branch migration verification.
- **Requirement / problem:** Reduce reviewer exposure to applicant identities and peer/Program
  Officer authorship without disabling assignment workflows, reviews, comments, timeline history,
  or Program Officer oversight.
- **Chose:** Use explicit reviewer DTOs, stable generic application references, and read-time
  projections. Redact known comment-author names/emails from reviewer-visible text and omit
  reviewer-visible author metadata. Preserve original comments and actor identity in append-only
  history for internal audit and Program Officer views.
- **Rejected:** Frontend-only masking, deleting or rewriting stored timeline history, disabling
  comments, and claiming guaranteed anonymity through arbitrary free-text redaction.
- **Why:** Server-side projections prevent structured identity fields and author metadata from
  entering reviewer responses while preserving the existing server-side authorization and
  append-only audit model. Applicant identity handling is configured per Funding Round under
  DEC-022. The schema has no structured contact-name field, and aliases or contextual details in
  free text can remain, so the feature is identity-masked/blind review rather than guaranteed
  anonymity.
- **Alternatives and trade-offs:** NLP or heuristic redaction could catch more unstructured
  references but is not reliable enough to promise anonymity. Known values are matched
  case-insensitively; email-shaped strings are redacted in blind rounds. Aliases and indirect clues
  may remain.

## Decision 22 — DEC-022 — Per-Funding-Round blind-review setting

- **Status:** Accepted and implemented. The additive migration was applied to a temporary Neon
  verification branch, where migration status reported all six migrations up to date. I separately
  report that production migrations were applied; this documentation pass did not inspect the
  production migration table. The bounded Program Officer/Reviewer browser workflow is recorded
  below; exhaustive API or identity-leak testing is not claimed.
- **Requirement / problem:** Allow Program Officers to choose applicant identity visibility
  independently for each Funding Round without changing existing round behavior or weakening
  reviewer assignment, COI, review, comment, or timeline workflows.
- **Chose:** Add `FundingRound.blindReviewEnabled Boolean @default(false)` and a Program Officer-only
  Funding Rounds management page/API. Reviewer repositories read the flag on each request. Blind
  rounds omit applicant organization/contact data, restrict identity search, use generic
  application-reference sorting when blind rows are present, and redact known applicant values and
  email-shaped free text at response time. Standard rounds retain the prior identity-visible
  reviewer experience. Reviewer-facing comments always omit author metadata and mask known author
  names/emails, regardless of applicant-blind mode. Program Officer projections and stored history
  remain complete.
- **Rejected:** A global toggle, UI-only hiding, applicant-identity sorting/search on blind rows,
  and rewriting comments or append-only timeline history.
- **Why:** Per-round configuration lets a program choose a review policy that fits its process.
  The false default preserves existing behavior when the additive migration is applied; server-side
  query and DTO projections enforce the policy for APIs as well as pages.
- **Consequences:** Each Funding Round stores its own setting. Existing rounds receive `false`
  from the migration default, while Program Officers can enable or disable the option per round.
  Reviewer-facing responses apply the persisted setting; stored comments and append-only history
  are preserved, and Program Officers retain complete identity visibility.
- **Alternatives and trade-offs:** Guaranteed anonymity is not possible with arbitrary free text,
  aliases, or identifying context. The temporary verification branch does not establish production
  migration status; I separately report successful production migration execution. Known
  identifiers and email-shaped text are redacted where applicable, but aliases and identifying
  context may remain.

## Decision 23 — DEC-023 — Vercel and Neon production hosting

- **Status:** Accepted and implemented; I report the deployment and smoke-test results.
- **Decision date:** Not recorded.
- **Requirement / problem:** Host the Next.js application and PostgreSQL database so the required
  workflows are reachable outside the local development environment.
- **Chose:** Host the Next.js App Router application on Vercel and use Neon PostgreSQL for the
  production database, accessed through Prisma ORM 7 and `@prisma/adapter-neon`.
- **Why:** I selected this production combination. It runs the existing
  Next.js application and relational data model without adding a separate API server. The
  production build explicitly generates Prisma Client before `next build`, and database
  migrations are applied separately with `npx prisma migrate deploy`.
- **Alternatives and trade-offs:** No provider comparison or rejected hosting alternative is
  recorded, so this decision does not claim that competing providers were evaluated. Production
  requires separate application and database configuration, and migration execution must be
  coordinated with deployment.
- **Consequences:** Vercel hosts the application; Neon hosts PostgreSQL; deployment secrets are
  configured outside source control. The build script is `prisma generate && next build`.
- **Verification:** I report Vercel Ready status, successful production migration execution,
  production build success, Program Officer login/dashboard and Funding Round checks, and creation
  of a test Funding Round/application. I also manually reviewed the deployed application against
  all ten mandatory goals. During an earlier documentation pass, the public URL was opened and the
  sign-in page observed, but no production login or database access was performed in that pass.
  I have not queried the production migration table, separately verified the optional Blind Review
  identity masking in production, or deleted the production test records.

## Decision status register

The original five numbered prompts above are retained. The concrete decisions are recorded below;
Statuses distinguish approval from implementation and verification.

| Decision ID | Topic | Status |
|---|---|---|
| DEC-001 | Conflict declared after assignment | Accepted; implemented and unit-tested |
| DEC-002 | Archived assignments remain active; archived applications are excluded from overdue alerts | Revised; current alert policy passed targeted Neon tests and recorded browser checks; R5/DEC-011 capacity work is confirmed complete and verified |
| DEC-003 | PO visibility by application owner | Accepted; implemented |
| DEC-004 | Separate assignment episodes and review records | Accepted; implemented |
| DEC-005 | Visibility of completed reviews to reviewers | Accepted; implemented |
| DEC-006 | Per-PO alert dismissal tied to due-date revision | Accepted; implemented and verified for the recorded scenarios |
| DEC-007 | Funded/Rejected decision fields | Accepted |
| DEC-008 | Bulk assignment due date | Accepted; implemented and verified |
| DEC-009 | Duplicate assignment behavior/report reason | Accepted; implemented and verified |
| DEC-010 | Application timeline visibility and comments | Accepted; implemented and verified |
| DEC-011 | Reviewer-row lock for capacity/concurrency | Accepted, implemented, and verified; I confirm completion |
| DEC-012 | Reviewer access to assigned archived applications | Accepted; reviewer assignment paths support archived work; manual archived-workflow verification remains unrecorded |
| DEC-013 | Incomplete drafts and completion requirements | Accepted; implemented and unit-tested |
| DEC-014 | Database immutability protection | Accepted; existing triggers preserved |
| DEC-015 | Transactional three-review decision threshold | Accepted; implemented and unit/Neon tested |
| DEC-016 | Server-side RBAC and record-level authorization | Accepted |
| DEC-017 | Narrow in-app notifications for COI | Accepted; implemented and migration applied |
| DEC-018 | Application-before-reviewer lock ordering | Accepted; R5 transaction contract |
| DEC-019 | Allowlisted, deterministic list sorting | Accepted; implemented for the PO and Reviewer lists; unit-tested; PostgreSQL integration tests passed for both |
| DEC-020 | Program Officer dashboard analytics | Accepted; implemented; dedicated development Neon integration test passed; dashboard screenshots reviewed; authenticated Reviewer direct navigation to `/program-officer/analytics` redirected to Reviewer Overview (tested path only) |
| DEC-021 | Identity-masked Reviewer experience | Accepted; implemented with explicit server DTOs and role-aware projections; automated regression tests added |
| DEC-022 | Per-Funding-Round blind-review setting | Accepted and implemented; temporary-branch migration and bounded browser workflow verified; I report production migration application, not independently queried |
| DEC-023 | Vercel and Neon production hosting | Accepted and implemented; I report deployment and smoke checks and manually reviewed R1–R10; production sign-in page independently opened during an earlier audit |

R1–R10 are **Complete** and **Verified**. I manually reviewed the deployed application against
all ten goals. R5 and DEC-011's five-active-assignment capacity concurrency work are complete and
verified; I am not adding new test counts or detailed test output here. R8 implementation and
dedicated live database verification
are complete; visual dashboard screenshots were reviewed, and the tested authenticated Reviewer
direct-access attempt redirected to Reviewer Overview. This does not claim that every
authorization scenario was tested. R9 implementation and verification are complete: five focused
test suites reported 39 passed, 0 failed, 0 skipped; the full database-independent regression
reported 342 total, 321 passed, 0 failed, 21 skipped; real PostgreSQL pagination verification
against the disposable Neon branch passed 13 checks; and browser verification included the Load
Older action. `npx tsc --noEmit`, `npm run lint`, `npm run build`, and `git diff --check` passed.
The disposable Neon branch was deleted and the normal development environment restored. R10's
revised archive-exclusion policy is implemented; targeted Neon integration tests and the dedicated
concurrent-dismissal test passed, and manual browser verification confirmed archive/restore
eligibility, revision-specific dismissal persistence, and history preservation. The disposable
concurrency branch was manually deleted after verification. I confirm the R5 and DEC-011 capacity
verification is complete; no separate archived-assignment test count is added here.
DEC-002 is the genuine reversed decision documented above.

DEC-022's schema field is present in `prisma/schema.prisma`, and the Prisma Client was regenerated.
The additive migration was applied and checked on a temporary Neon verification branch; all six
migrations were reported up to date there. The recorded browser checks covered the Funding Rounds
setting, assignment to a Reviewer, masked applicant identity and comments without author identity,
completed-review behavior, Program Officer identity visibility, and a non-blind round. The workflow
created test records. Separately, I report that production migrations were applied with
`npx prisma migrate deploy`; this documentation pass did not query the production migration table
or verify reviewer-side masking in production. The temporary-branch/browser evidence does not
establish exhaustive API or identity-leak coverage.
