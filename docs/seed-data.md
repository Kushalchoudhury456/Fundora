# Demo seed data

The Prisma 7 seed creates development/demo records for Fundora. The target database must
already have the current migration applied; seeding does not run migrations.

## Neon execution verification

The seed was successfully executed against Neon. Read-only PostgreSQL queries verified the
database counts and scenarios below; the seed was not rerun for this documentation update.

## Seeded records and scenarios

| Record | Count | Details |
| --- | ---: | --- |
| Users | 7 | 2 Program Officers and 5 Reviewers |
| Funding rounds | 3 | `2026-Q3-Climate`, `2026-Q4-Education`, `2026-Q4-Health` |
| Grant applications | 25 | 5 `SUBMITTED`, 5 `ASSIGNED`, 7 `UNDER_REVIEW`, 8 `DECIDED`; 2 archived |
| Reviews | 43 | 30 `COMPLETED` and 13 `DRAFT` |
| Assignment episodes | 43 | 30 completed and 13 active; 3 overdue active assignments |
| Conflict declarations | 2 | Conflicts are not assigned to those reviewers |
| Reviewer capacity | 5 maximum | One reviewer has 5 active assignments; none has more than 5 |
| Under-review threshold | 2 applications | Each has at least 3 completed reviews |
| Decisions | 8 | One in each ISO week from `2026-W42` through `2026-W49` |

Each decided application has at least three completed reviews. Dates are derived from the seed
execution date so overdue and recent-decision scenarios remain useful over time; the verified
run's decision dates covered the eight ISO weeks listed above.

## Demo credentials

All seeded users use the shared development-only password `FundoraDemo!2026-Review`.
Passwords are stored as salted Node `scrypt` hashes; hashes are not printed by the seed.
These accounts and credentials are for local or isolated demo use only, not production.

| Role | Email |
| --- | --- |
| Program Officer | `maya.chen@fundora.test` |
| Program Officer | `luis.rivera@fundora.test` |
| Reviewer | `amina.patel@fundora.test` |
| Reviewer | `marcus.green@fundora.test` |
| Reviewer | `laila.haddad@fundora.test` |
| Reviewer | `ethan.chen@fundora.test` |
| Reviewer | `sofia.alvarez@fundora.test` |

## Run and rerun

Set `DATABASE_URL` for the seed client's Neon connection, then run:

```bash
npx prisma db seed --config prisma7.config.ts
```

The seed uses stable UUIDs for records without a natural unique key, upserts users by email
and rounds by name without updating existing rows, and uses duplicate-safe inserts for the
remaining records. Related records are inserted in one transaction. It never deletes or
truncates data; a database constraint or incompatible existing record causes the transaction
to fail rather than being cleaned up.

The application Prisma singleton is server-only and intended for Next.js runtime use. The
standalone seed creates and disconnects its own Prisma client so it can run through `tsx`
outside the Next.js compiler.

## Scope

This script supplies test data only. It does not implement authentication, authorization,
application workflows, reviewer-capacity enforcement under concurrent requests, or the
transactional business services that enforce those rules.
