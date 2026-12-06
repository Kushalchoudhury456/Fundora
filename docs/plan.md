# Plan

Answer each of these, in your own words.

- How did you break the work into sessions?
- What order did you build in, and why that order?
- What did you estimate versus what it actually took?
- What did you cut when you ran short?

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
