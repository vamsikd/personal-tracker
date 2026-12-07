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

| ID       | Initiative / Feature                                            | Scope         | Priority | Status  | Spec | Task Tracker (BoW)                                                                                  | Last Updated |
| :------- | :-------------------------------------------------------------- | :------------ | :------- | :------ | :--- | :-------------------------------------------------------------------------------------------------- | :----------- |
| `BOW-03` | `.NET` Web API (Cloud Run) + Neon Postgres Foundation (Phase 2) | `apps/api`    | P1       | Backlog | —    | _Detail via `new-bow` when entering Phase 2_                                                        | 2026-12-04   |
| `BOW-04` | Expense Tracker Adapter Swap & Firestore → Neon Migration       | Repo-wide     | P1       | Backlog | —    | _Go/no-go decision at Phase 2 entry (may stay on Firestore)_                                        | 2026-12-04   |
| `BOW-05` | Extended Modules (Mutual Funds, Gmail, Calendar & Gemini)       | Repo-wide     | P2       | Backlog | —    | _Split into per-module BoWs after `BOW-04`_                                                         | 2026-12-04   |
| `BOW-06` | Biometric & Device PIN App Lock (Local Unlock Gate)             | `apps/mobile` | P1       | Backlog | —    | [06-biometric-and-pin-app-lock.md](../apps/mobile/docs/bow/06-biometric-and-pin-app-lock.md)        | 2026-12-05   |
| `BOW-09` | Native Android Enhancements & Compact Release APK (Background SMS, Clipboard, Notification Icon & R8) | `apps/mobile` | P1 | Backlog | [02-expenses.md](../apps/mobile/docs/specs/02-expenses.md) | [09-background-sms-and-release-apk.md](../apps/mobile/docs/bow/09-background-sms-and-release-apk.md) | 2026-12-07 |

## Completed Work

| ID       | Initiative / Feature              | Scope     | Spec | Task Tracker (BoW)                                           | Completed On |
| :------- | :-------------------------------- | :-------- | :--- | :----------------------------------------------------------- | :----------- |
| `BOW-00` | Workspace & AI-Driven Docs Setup                   | Repo-wide     | —    | [00-workspace-foundation.md](bow/00-workspace-foundation.md)                                                     | 2026-12-04   |
| `BOW-01` | Mobile App Architecture, Scaffold & First Sideload | `apps/mobile` | —    | [01-mobile-app-architecture-and-scaffold.md](../apps/mobile/docs/bow/01-mobile-app-architecture-and-scaffold.md) | 2026-12-05   |
| `BOW-07` | Decouple App Invites & Peer-to-Peer Module Sharing | `apps/mobile` | —    | [07-decouple-invites-and-module-sharing.md](../apps/mobile/docs/bow/07-decouple-invites-and-module-sharing.md)   | 2026-12-06   |
| `BOW-08` | Native Android Capabilities Foundation (SMS Reader, Notifications & Biometrics) | `apps/mobile` | —    | [08-native-sms-notifications-foundation.md](../apps/mobile/docs/bow/08-native-sms-notifications-foundation.md)   | 2026-12-06   |
| `BOW-02` | Expense Tracker + Shared SMS Review Queue (Phase 1 Module) | `apps/mobile` | [02-expenses.md](../apps/mobile/docs/specs/02-expenses.md) | [02-expenses.md](../apps/mobile/docs/bow/02-expenses.md) | 2026-12-07 |

## Status & Priority Legend

- **In Progress:** Active focus—AI sessions resume here.
- **Blocked:** Waiting on manual setup, credentials, or external dependency.
- **Planned:** Spec approved; queued next.
- **Backlog:** Logged idea; no spec yet.
- **Done:** Verified end-to-end and moved to Completed Work.
- **Priorities:** `P0` (Critical / MVP), `P1` (Next milestone), `P2` (Future enhancement).
