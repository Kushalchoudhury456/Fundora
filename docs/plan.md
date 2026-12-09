# Plan

I answer each of these in my own words.

- How did I break the work into sessions?
- What order did I build in, and why that order?
- What did I estimate versus what it actually took?
- What did I cut when I ran short?

## Mandatory assignment requirements

These are the ten required goals from the assignment. This list tracks scope, not implementation
status; record progress only when supported by actual work and verification.

1. Email/password accounts and Program Officer/Reviewer roles, enforced with server-side RBAC;
   reviewers can access only assigned applications.
2. Program Officer application creation/editing, archiving, and restoration.
3. One review per reviewer/application; draft and completed reviews with 1–5 scores for Impact,
   Feasibility, and Budget Justification; comments, COI declarations that block assignment, and
   display of every completed review with reviewer name, scores, and comments.
4. `Submitted → Assigned → Under Review → Decided` lifecycle; reject invalid transitions and
   prevent decisions until at least three reviews are complete.
5. Reviewer assignments, a maximum of five active assignments, due dates changeable only before
   review completion, overdue status, reviewer assignment lists, and removal only before completion.
6. Server-side application lists, organization/contact search, round/status/owner/overdue filters,
   submission-date/amount/status sorting, and paginated totals.
7. Bulk assignment by round and reviewer set with per-assignment success or COI/capacity refusal;
   CSV export of completed reviews by criterion.
8. Dashboard counts for open, overdue, and decision-ready applications and amounts requested this
   month; status/round breakdowns and weekly decisions over the last eight weeks.
9. Application timeline for creation, status changes, assignments/removals, and comments, with
   append-only history.
10. Program Officer overdue alerts with a navigation badge, dismissal, and reappearance when a
    changed due date later passes before review completion.

## Sessions and build order

I organized the work around the five-day plan recorded in
[daily-progress-log.md](daily-progress-log.md). I built the authentication and server-side
authorization foundation first, then application and review workflows, lifecycle transitions, and
reviewer assignments. Those are prerequisites for filtering, bulk operations, analytics, timeline
history, and overdue alerts. I implemented the required workflows before adding the optional
per-Funding-Round Blind Review setting and final deployment documentation. I confirm that all ten
mandatory requirements are complete and verified, including the R5/DEC-011 five-active-assignment
capacity concurrency work. This status confirmation adds no test count or detailed test report.

The log distinguishes repository-backed milestones from earlier historical work that cannot be
independently established from Git. In particular, Day 1 is marked historically unverified; later
dated commits and verification records are described at the evidence level available.

## Estimated versus actual effort

My overall estimate is approximately 15–18 hours, including implementation, debugging, testing,
deployment, production verification, and documentation. I did not record time by session, so I
cannot provide a measured duration for each day or feature. The five-day schedule is a sequence of
work sessions, not evidence that each day took a fixed number of hours.

## Work carried forward

I kept the scope focused on the ten mandatory goals. The optional Blind Review feature was also
implemented. Email notifications, funding-round budget tracking, and reviewer expertise matching
remain future work; the current COI notification is in-app only. No applicant-facing submission
portal, appeals workflow, public funded-project directory, or reviewer calibration report is
documented as implemented.
