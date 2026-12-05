# Master Book of Work

<!--
AI MAINTENANCE CONTRACT (DO NOT REMOVE):
1. Only ONE item may have Status = "In Progress" at any time unless explicitly overridden by the user.
2. Allowed Status values ONLY: In Progress | Blocked | Planned | Backlog | Done.
3. Allowed Priority values ONLY: P0 | P1 | P2.
4. ID format: BOW-NN (zero-padded sequential, e.g., BOW-00, BOW-01). Never reuse IDs.
5. Keep table column order and Markdown formatting intact.
6. Repo-wide BoWs live in `docs/bow/`; app-specific BoWs live in `apps/<app-name>/docs/bow/`.
7. When an item reaches "Done", move its row from Active & Planned Workboard to Completed Work.
8. Always update "Last Updated" (YYYY-MM-DD) whenever a row changes.
-->

## Active & Planned Workboard

| ID       | Initiative / Feature                           | Scope         | Priority | Status          | Spec | Task Tracker (BoW)                                                                                 | Last Updated |
| :------- | :--------------------------------------------- | :------------ | :------- | :-------------- | :--- | :------------------------------------------------------------------------------------------------- | :----------- |
| `BOW-01` | Mobile App Architecture, Scaffold & Sideload   | `apps/mobile` | P0       | **In Progress** | —    | [01-mobile-app-architecture-and-scaffold.md](../apps/mobile/docs/bow/01-mobile-app-architecture-and-scaffold.md) | 2026-12-04   |
| `BOW-02` | Expense Tracker (First Feature Module)         | `apps/mobile` | P0       | Planned         | —    | _To be created via `new-bow` after `BOW-01`_                                                       | 2026-12-04   |

## Completed Work

| ID       | Initiative / Feature              | Scope     | Spec | Task Tracker (BoW)                                           | Completed On |
| :------- | :-------------------------------- | :-------- | :--- | :----------------------------------------------------------- | :----------- |
| `BOW-00` | Workspace & AI-Driven Docs Setup  | Repo-wide | —    | [00-workspace-foundation.md](bow/00-workspace-foundation.md) | 2026-12-04   |

## Status & Priority Legend

- **In Progress:** Active focus—AI sessions resume here.
- **Blocked:** Waiting on manual setup, credentials, or external dependency.
- **Planned:** Spec approved; queued next.
- **Backlog:** Logged idea; no spec yet.
- **Done:** Verified end-to-end and moved to Completed Work.
- **Priorities:** `P0` (Critical / MVP), `P1` (Next milestone), `P2` (Future enhancement).
