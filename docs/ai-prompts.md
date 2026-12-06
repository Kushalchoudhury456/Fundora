# AI-assisted development notes

I set the direction for Fundora: I defined the assignment priorities, raised product ideas,
compared options, and decided which requirements and proposals to accept. The AI agent helped me
explore technical trade-offs, translate approved choices into implementation and documentation,
and verify specific work. These are selected examples of that collaboration, not a transcript.

## Turning the assignment into a product and plan

I wanted to understand the real grant-review workflow before building features. I identified the
ten mandatory requirements as the scope to prioritize before optional enhancements, and asked for
practical user journeys, technical implications, and a time-bounded development plan. The AI agent
helped explain how the requirements connect and surfaced questions to resolve. I used that
exploration to guide subsequent design discussions; the assignment requirements remained the
baseline.

## Choosing data and authorization safeguards

I raised data-integrity and access-control concerns rather than treating this as basic CRUD. I
directed that protected operations and business rules be enforced server-side, not trusted to the
browser or direct client-to-database access. I also asked to preserve assignment history across
removal and reassignment without creating duplicate reviews, and to make completed reviews
immutable.

The AI agent compared schema, SQL, and transactional approaches, including the concurrency risk in
a simple count-then-insert capacity check. I accepted a separate assignment-episode model, one
review per application/reviewer, database safeguards requiring custom SQL, and a reviewer-row
lock strategy whose Neon behavior still needs integration testing. These choices and their
statuses are recorded in [decisions.md](decisions.md).

## Defining archive and alert behavior

I decided that archiving would hide applications from default views without cancelling
assignments. Existing archived work would still count toward reviewer capacity and overdue
alerts, with alerts clearly labelled Archived. I also chose per-Program-Officer dismissals tied to
a due-date revision, so a changed due date can make an alert eligible to reappear.

The AI agent helped trace how these policies affect assignment episodes, due dates, and alert
dismissals, then updated the design records at my direction. DEC-002 and the related decisions
document the accepted behavior; implementation and end-to-end testing remain pending.

## Directing implementation and documentation

After reviewing and approving the database design, I asked the AI agent to implement only the
eight approved Prisma models, preserve the Prisma 7 configuration, and avoid migrations or
database access. The agent implemented and formatted the schema. The commands
`npx prisma format --config prisma7.config.ts` and
`npx prisma validate --config prisma7.config.ts` succeeded. This verifies schema formatting and
validation only—not migrations, application workflows, or Neon concurrency behavior.

I also directed a careful Git workflow: inspect the candidate files, stage the intended project
contents, review status and staged checks, and commit only after reviewing them. I want to keep
future changes incremental and reviewable. Throughout development, I have asked for documentation
to preserve assignment requirements, explain decisions and trade-offs, and distinguish accepted
choices from proposals and verified implementation.

## Keeping this record honest

These entries summarize meaningful interactions; they are not verbatim prompts. I will add a
correction or reversed decision only if it genuinely occurs, with the original issue and outcome
recorded accurately. No decision reversal has occurred yet; see [decisions.md](decisions.md).
