# Submission

Fill this in and commit it. This is the first file we open.

## Five-day development schedule

This schedule reflects the updated five-day plan as of December 7, 2026. Day 1 work is not
independently verified in the repository history. Day 2 entries are limited to dated repository
evidence. The detailed daily record is in [docs/daily-progress-log.md](docs/daily-progress-log.md).

| Date / day | Planned work | Current status |
|---|---|---|
| December 5 / Day 1 | Project foundation, scope, setup, stack, environment, and folder structure. | Historical completion is unverified. |
| December 6 / Day 2 | Architecture, schema, migrations/constraints, and seed/demo data. | Repository setup, schema, and seed commits are dated December 6; no additional historical claims are made. |
| December 7 / Day 3 | R1–R4 core platform work and R5 reviewer assignments. | R1–R4 complete and pushed. R5 Steps 1 and 2 are implemented, validated, committed, and pushed in `375fd1b` and `34781ca`. Step 3 backend due-date updates, revision increments, append-only `DUE_DATE_CHANGED` events, and the additive migration are implemented in the uncommitted worktree; the migration has not been applied to Neon. I ran `npm test`: 120 total, 119 passed, 0 failed, 1 skipped; the skipped Neon due-date revision/timeline rollback probe requires the pending migration. I independently ran TypeScript, ESLint, and the production build; all passed. Earlier Copilot-reported checks: focused assignment tests 21 passed, 0 failed; opt-in Neon tests 2 passed, 1 skipped; Prisma validation and `git diff --check` passed. API/UI functionality remains pending. |
| December 8 / Day 4 | R6 search/filter/sort/pagination; R7 bulk assignment/CSV; R8 analytics; R9 timeline/comments; R10 overdue alerts. | Planned; not yet implemented. Remaining R5 work is still pending. |
| December 9 / Day 5 | Deployment, environment verification, regression tests, evidence, final report, and submission. | Planned; not yet completed. |

## Links

- **GitHub repository:** <public repo URL>
- **Live application:** <deployed URL>

## Notes for the reviewer

<Anything we should know before opening the link — e.g. your host sleeps when idle and the first
request can take up to a minute.>

## Demo credentials

| Role | Email | Password |
|------|-------|----------|
| <role 1> | | |
| <role 2> | | |

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | | |
| Backend | | |
| Database | | |
| Hosting | | |

## Goal checklist

Mark each honestly. Partial is fine — say what is partial.

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Authentication and RBAC | Done | Implemented and tested; commit `5bffc2e`. |
| 2 | Grant application management | Done | Implemented and tested; commit `0ed1fef`. |
| 3 | Reviews and conflicts of interest | Done | Implemented and tested; commit `d83557d`. |
| 4 | Strict application status lifecycle | Done | Implemented and tested; commit `b39a4b6`. |
| 5 | Reviewer assignments | Partial | Steps 1 and 2 are implemented, validated, committed, and pushed in `375fd1b` and `34781ca`. Step 3 backend due-date updates, revision increments, append-only `DUE_DATE_CHANGED` events, and migration are implemented and tested in the uncommitted worktree; the migration has not been applied to Neon. I ran the full suite: 120 total, 119 passed, 0 failed, 1 skipped; the skipped due-date rollback probe requires the pending migration. I independently ran TypeScript, ESLint, and the production build; all passed. Earlier Copilot-reported checks: focused assignment tests 21 passed, 0 failed; opt-in Neon tests 2 passed, 1 skipped; Prisma validation and `git diff --check` passed. Remaining: assignment API routes, Program Officer assignment UI, assignment removal, reviewer-facing due-date verification, migration application, and live Neon due-date/concurrency verification. |
| 6 | Search, filtering, sorting, and pagination | Not done | Planned for Day 4. |
| 7 | Bulk reviewer assignment and CSV export | Not done | Planned for Day 4. |
| 8 | Dashboard analytics | Not done | Planned for Day 4. |
| 9 | Append-only timeline and comments | Partial | Append-only events support implemented workflows; full timeline/comment scope remains incomplete. |
| 10 | Overdue review alerts | Not done | Planned for Day 4. |

## How much time did you actually spend?

## What would you do next, with another 12 hours?

## What are you least happy with in this codebase, and why?
