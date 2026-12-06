# AI-assisted development record

I set the direction for Fundora: I defined the assignment priorities, raised product and
engineering questions, chose which proposals to accept, and reviewed the resulting work. The AI
agent helped me explore alternatives, implement the approved Prisma schema, refine documentation,
and run requested validation. This is a concise record of significant instructions and outcomes,
not a transcript or a claim that work was done independently.

## Understand the assignment before implementation

I asked for a product-oriented explanation of the grant-review problem, realistic user journeys,
all ten mandatory requirements, technical trade-offs, and a development roadmap before coding.
My intended outcome was to understand and prioritize the required workflow rather than start with
optional features. The AI agent helped connect the requirements to real roles and operations; I
kept the ten assignment goals as the baseline.

## Make and review product and data decisions

I asked the AI agent to compare alternatives for assignment capacity, conflicts, application
archiving, review immutability, decision thresholds, and alert dismissal before approving a
design. I directed that assignment episodes remain separate from reviews so reassignment preserves
history and an eligible draft can resume without creating a second review. I also required
server-side authorization and business-rule enforcement. I accepted a reviewer-row lock inside a
transaction for the five-active-assignment limit instead of relying on count-then-insert alone;
testing that approach with the actual Neon adapter remains pending.

I reviewed the archive-policy ambiguity between the README and implementation plan before
accepting DEC-002: archiving hides an application from default views but does not cancel its
assignments; incomplete archived work still counts toward capacity and overdue alerts. I chose
per-Program-Officer alert dismissals tied to a due-date revision, and accepted database safeguards
for completed reviews and the append-only timeline. For a conflict declared after assignment, I
accepted removing the incomplete assignment while preserving its episode and draft, blocking
reviewer access, and notifying the Program Officer without changing a completed review. The
accepted choices, rejected alternatives, and pending verification are recorded in
[decisions.md](decisions.md).

## Direct corrections and scope

When I noticed the original decision template had been replaced, I asked for its required prompts
to be restored rather than guessed at. I also asked that no reversed decision be invented; none
has occurred. Later, I identified that assignment completion and removal needed separate lifecycle
fields: a completed assignment must release reviewer capacity without deleting its history. I
directed the schema refinement to add `completedAt`, retain `removedAt`, and define active work
using both timestamps. I then requested Prisma formatting and validation again; both succeeded.
At that point, the corresponding SQL safeguards and application services were pending. The SQL
protections were later added to the existing migration and applied to Neon; application-level
workflow services remain separate work.

## Direct the schema implementation and verification

After reviewing the design, I asked for only the eight approved Prisma models, with the existing
Prisma 7 generator and configuration preserved, and no migration or database access. The AI agent
implemented and formatted the schema. I requested the exact formatter and validator commands;
both succeeded. This validates Prisma schema structure only, not migrations, application
workflows, custom SQL, or Neon concurrency behavior.

## Document and review project progress

I asked for documentation that explains decisions and trade-offs, distinguishes accepted choices
from proposals, and records actual progress without overstating implementation. For Git, I
requested inspection and review of the intended staged files and checks before the initial commit.
I want future commits to be incremental, but this record does not claim that later commits have
occurred.

These summaries reflect significant instructions and corrections, not verbatim prompts. They
preserve both my project direction and the AI agent's technical assistance. Implementation and
verification status is stated only where there is evidence.

## Implement and verify the seed foundation

I directed the Prisma 7 Neon client and seed foundation: deterministic, rerunnable records,
salted `crypto.scrypt` password hashes, integrity checks, and transactional inserts. The AI agent
helped implement the seed and document the demo accounts and scenarios. The first seed execution
exceeded Prisma's default five-second interactive transaction timeout at
`transaction.review.findMany()` after 5.221 seconds. I asked to keep the transaction intact and
set explicit `maxWait: 10_000` and `timeout: 30_000`; those options are present in the current
seed source.

After that correction, I ran the seed against Neon and verified the resulting counts with
read-only PostgreSQL queries, including the status distribution, reviewer capacity, overdue
assignments, review thresholds, and decisions in ISO weeks `2026-W42` through `2026-W49`.
`npx tsc --noEmit`, Prisma validation, and targeted ESLint also succeeded. This verifies the seed
foundation and its recorded data, not completion of the platform's ten application requirements.
