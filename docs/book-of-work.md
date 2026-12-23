# Master Book of Work

<!--
AI MAINTENANCE CONTRACT (DO NOT REMOVE):
1. Only ONE item may have Status = "In Progress" at any time unless explicitly overridden by the user.
2. Allowed Status values ONLY: In Progress | Blocked | Planned | Backlog | Done.
3. Allowed Priority values ONLY: P0 | P1 | P2 | P3.
4. ID format: BOW-NN (zero-padded sequential, e.g., BOW-00, BOW-01). Never reuse IDs.
5. Keep table column order and Markdown formatting intact.
6. Order of work & executive status live here; detailed Epics, Features, Stories, Bugs, and checklists live in GitHub Issues (linked via the GitHub column). Historical Markdown trackers (`BOW-00..09`) remain archived in `docs/bow/` and `apps/<app-name>/docs/bow/`.
7. When an item reaches "Done", move its row from Active & Planned Workboard to Completed Work and close its GitHub Feature Issue.
8. Always update "Last Updated" (YYYY-MM-DD) whenever a row changes.
-->

> **How We Track Work:** This file controls the **order of work and priority** (`BOW-NN`). All detailed Stories, Bugs, acceptance criteria, and checklists live in **GitHub Issues** using a 3-tier **Module Epic → Feature (`BOW-NN`) → Story / Bug** Sub-issue hierarchy.

## Module Epics (GitHub)

| Module / Domain | GitHub Epic | Scope |
| :-------------- | :---------- | :---- |
| Expense Tracker | [#9 — Epic: Expense Tracker Module](https://github.com/vamsikd/personal-tracker/issues/9) | `apps/mobile` |
| Backend & Cloud Run (Phase 2) | [#13 — Epic: .NET API & Cloud Run Platform (Phase 2)](https://github.com/vamsikd/personal-tracker/issues/13) | `apps/api` |
| Extended Modules (Backlog) | [#14 — Epic: Extended Modules (Backlog)](https://github.com/vamsikd/personal-tracker/issues/14) | `apps/mobile` |

## Active & Planned Workboard

| ID       | Initiative / Feature                                                                                | Scope         | Priority | Status      | Spec                                                      | GitHub Feature                                                                                      | Historical BoW                                                                                | Last Updated |
| :------- | :-------------------------------------------------------------------------------------------------- | :------------ | :------- | :---------- | :-------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- | :----------- |
| `BOW-17` | Generic .NET 10 Modular Monolith API (`apps/api`) & Notifications Module Migration | `apps/api` | P1 | In Progress | — | [#133](https://github.com/vamsikd/personal-tracker/issues/133) (Epic [#13](https://github.com/vamsikd/personal-tracker/issues/13)) | — | 2026-12-23 |
| `BOW-13` | Automated Email Transaction Ingestion & Cross-Channel Deduplication | Repo-wide | P1 | Planned | [02-expenses.md](../apps/mobile/docs/specs/02-expenses.md) | [#77](https://github.com/vamsikd/personal-tracker/issues/77) (Epic [#9](https://github.com/vamsi.krishna.d/personal-tracker/issues/9)) | — | 2026-12-17 |
| `BOW-03` | `.NET` Web API (Cloud Run) + Neon Postgres Foundation (Phase 2)                                     | `apps/api`    | P1       | Backlog     | —                                                         | [#16](https://github.com/vamsikd/personal-tracker/issues/16) (Epic [#13](https://github.com/vamsikd/personal-tracker/issues/13)) | —                                                                                             | 2026-12-08   |
| `BOW-04` | Expense Tracker Adapter Swap & Firestore → Neon Migration                                           | Repo-wide     | P1       | Backlog     | —                                                         | [#11](https://github.com/vamsikd/personal-tracker/issues/11) (Epic [#13](https://github.com/vamsikd/personal-tracker/issues/13)) | —                                                                                             | 2026-12-08   |
| `BOW-05` | Extended Modules (Mutual Funds, Gmail, Calendar & Gemini)                                           | Repo-wide     | P2       | Backlog     | —                                                         | [#12](https://github.com/vamsikd/personal-tracker/issues/12) (Epic [#14](https://github.com/vamsikd/personal-tracker/issues/14)) | —                                                                                             | 2026-12-08   |
| `BOW-16` | Automated Advance ↔ Receivables Bucket Allocation Transfers                                         | `apps/mobile` | P3       | Backlog     | [02-expenses.md](../apps/mobile/docs/specs/02-expenses.md) | [#127](https://github.com/vamsikd/personal-tracker/issues/127) (Epic [#9](https://github.com/vamsikd/personal-tracker/issues/9)) | —                                                                                             | 2026-12-22   |

## Completed Work

| ID       | Initiative / Feature                                                            | Scope         | Spec                                                       | Task Tracker / GitHub                                                                                             | Completed On |
| :------- | :------------------------------------------------------------------------------ | :------------ | :--------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- | :----------- |
| `BOW-00` | Workspace & AI-Driven Docs Setup                                                | Repo-wide     | —                                                          | [00-workspace-foundation.md](bow/00-workspace-foundation.md)                                                      | 2026-12-04   |
| `BOW-01` | Mobile App Architecture, Scaffold & First Sideload                              | `apps/mobile` | —                                                          | [01-mobile-app-architecture-and-scaffold.md](../apps/mobile/docs/bow/01-mobile-app-architecture-and-scaffold.md) | 2026-12-05   |
| `BOW-07` | Decouple App Invites & Peer-to-Peer Module Sharing                              | `apps/mobile` | —                                                          | [07-decouple-invites-and-module-sharing.md](../apps/mobile/docs/bow/07-decouple-invites-and-module-sharing.md)   | 2026-12-06   |
| `BOW-08` | Native Android Capabilities Foundation (SMS Reader, Notifications & Biometrics) | `apps/mobile` | —                                                          | [08-native-sms-notifications-foundation.md](../apps/mobile/docs/bow/08-native-sms-notifications-foundation.md)   | 2026-12-06   |
| `BOW-02` | Expense Tracker + Shared SMS Review Queue (Phase 1 Module)                      | `apps/mobile` | [02-expenses.md](../apps/mobile/docs/specs/02-expenses.md) | [02-expenses.md](../apps/mobile/docs/bow/02-expenses.md)                                                          | 2026-12-07   |
| `BOW-06` | Biometric & Device PIN App Lock (Local Unlock Gate)                             | `apps/mobile` | —                                                          | [06-biometric-and-pin-app-lock.md](../apps/mobile/docs/bow/06-biometric-and-pin-app-lock.md)                     | 2026-12-07   |
| `BOW-09` | Native Android Enhancements & Compact Release APK (Background SMS, Clipboard, Notification Icon & R8) | `apps/mobile` | [02-expenses.md](../apps/mobile/docs/specs/02-expenses.md) | [09-background-sms-and-release-apk.md](../apps/mobile/docs/bow/09-background-sms-and-release-apk.md) · [#15](https://github.com/vamsikd/personal-tracker/issues/15) | 2026-12-13   |
| `BOW-10` | Unified Real-Money Ledger, Rollover Insights, Advances & Shared Expenses                            | `apps/mobile` | [02-expenses.md](../apps/mobile/docs/specs/02-expenses.md) | [#20](https://github.com/vamsikd/personal-tracker/issues/20) (Epic [#9](https://github.com/vamsikd/personal-tracker/issues/9)) | 2026-12-13   |
| `BOW-11` | Background SMS Sync to Shared Firestore Queue | `apps/mobile` | [02-expenses.md](../apps/mobile/docs/specs/02-expenses.md) | [#45](https://github.com/vamsikd/personal-tracker/issues/45) (Epic [#9](https://github.com/vamsikd/personal-tracker/issues/9)) | 2026-12-17 |
| `BOW-12` | Generic .NET Notification Service (Cloud Run) & Mobile FCM Push | Repo-wide | — | [#46](https://github.com/vamsikd/personal-tracker/issues/46) (Epic [#13](https://github.com/vamsikd/personal-tracker/issues/13)) | 2026-12-17 |
| `BOW-14` | Account Statements, Virtual Allocations & Month-End Reconciliation | `apps/mobile` | [02-expenses.md](../apps/mobile/docs/specs/02-expenses.md) | [#87](https://github.com/vamsikd/personal-tracker/issues/87) (Epic [#9](https://github.com/vamsikd/personal-tracker/issues/9)) | 2026-12-21 |
| `BOW-15` | Stateful Virtual Allocation Ledger, Bucket Transfers & Month-End Closing Entries | `apps/mobile` | [02-expenses.md](../apps/mobile/docs/specs/02-expenses.md) | [#106](https://github.com/vamsikd/personal-tracker/issues/106) (Epic [#9](https://github.com/vamsikd/personal-tracker/issues/9)) | 2026-12-21 |

## Status & Priority Legend

- **In Progress:** Active focus—AI sessions resume here.
- **Blocked:** Waiting on manual setup, credentials, or external dependency.
- **Planned:** Spec approved; queued next.
- **Backlog:** Logged idea; no spec yet.
- **Done:** Verified end-to-end and moved to Completed Work.
- **Priorities:** `P0` (Critical / MVP), `P1` (Next milestone), `P2` (Future enhancement), `P3` (Nice-to-have / low-priority backlog).
