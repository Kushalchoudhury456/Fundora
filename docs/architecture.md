# Architecture

Answer each of these, in your own words, once the system has taken real shape.

- What are the moving pieces, and how do they talk to each other?
- Where does each piece run?
- What is the request path for one representative user action, end to end?
- What did you decide *not* to build, and why?

## Accepted product policy — DEC-002 (implementation pending)

Archiving an application hides it from default views; it does not cancel or remove its
assignments. An incomplete assignment on an archived application continues to count toward the
reviewer's five-active-assignment limit. If it becomes overdue, it remains in Program Officer
alerts and must be clearly labelled **Archived**. Completing or explicitly removing the
assignment removes the overdue alert.

The alert and assignment-cap queries must therefore not exclude an assignment solely because its
application is archived. A due-date change must permit the alert to reappear when the changed
deadline becomes overdue. The exact dismissal scope remains **Proposed**; a due-date revision
field is one proposed schema approach, described in [schema.md](schema.md).

This is an accepted product rule, not an implemented or tested behavior. The README's Goals 2, 5,
and 10 define the relevant archive, active-assignment, and overdue-alert requirements. The
implementation-plan DOCX proposes a non-archived-only alert query; DEC-002 records why that
proposal was not selected.
