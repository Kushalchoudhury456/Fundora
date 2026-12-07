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
| December 7 / Day 3 | R1–R4 core platform work and R5 reviewer assignments. | R1–R4 complete and pushed. R5 Step 1 is implemented, validated, committed, and pushed in `375fd1b`. Step 2 implements the backend assignment service, Prisma repository support, input validation, assignment creation with future due dates, five-active-assignment capacity enforcement, and owner-scoped assignment-history listing. Step 2 remains uncommitted and has not received final approval. Validation: 104 tests passed, 0 failed, 7 skipped; the opt-in Neon assignment rollback integration test passed; TypeScript and targeted ESLint passed. A production build has not been run for Step 2. |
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
| 5 | Reviewer assignments | Partial | Step 1 lock ordering is implemented, validated, committed, and pushed in `375fd1b`. Step 2 backend assignment service, repository support, validation, creation, capacity enforcement, and owner-scoped history listing are implemented and tested in the uncommitted worktree; Step 2 has not received final approval, been committed, or been pushed. Remaining: assignment API routes, Program Officer assignment UI, due-date updates and append-only audit events, assignment removal, reviewer-facing due-date verification, live Neon concurrency verification, and a production build. |
| 6 | Search, filtering, sorting, and pagination | Not done | Planned for Day 4. |
| 7 | Bulk reviewer assignment and CSV export | Not done | Planned for Day 4. |
| 8 | Dashboard analytics | Not done | Planned for Day 4. |
| 9 | Append-only timeline and comments | Partial | Append-only events support implemented workflows; full timeline/comment scope remains incomplete. |
| 10 | Overdue review alerts | Not done | Planned for Day 4. |

## How much time did you actually spend?

## What would you do next, with another 12 hours?

## What are you least happy with in this codebase, and why?
