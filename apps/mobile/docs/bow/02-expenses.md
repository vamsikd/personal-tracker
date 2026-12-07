# BOW-02: Expense Tracker + On-Device SMS Review Queue (Phase 1 Module)

- **Scope:** apps/mobile
- **Status & Priority:** Tracked in [book-of-work.md](../../../../docs/book-of-work.md)
- **Spec:** [02-expenses.md](../specs/02-expenses.md)
- **Related ADRs:** [ADR-0001](../../../../docs/adr/0001-phased-zero-cost-architecture.md), [ADR-0002](../../../../docs/adr/0002-mobile-app-architecture.md), [ADR-0004](../../../../docs/adr/0004-decoupled-invites-and-peer-module-sharing.md), [ADR-0005](../../../../docs/adr/0005-on-device-sms-module-and-native-capabilities.md), [ADR-0006](../../../../docs/adr/0006-shared-firestore-sms-review-queue.md)
- **Created:** 2026-12-06
- **Last Updated:** 2026-12-07

## Session Handoff (Resume Here)

- **Last Completed:** Completed all 4 phases plus live-device refinements (composable 7-stage SMS parser, 3-tier transfer detection with muted `From → To` review cards, `AmountText` fintech typography, inline Bank dropdown, `sourceSms`, and `ADR-0006` shared ephemeral Firestore `smsDrafts` review queue with Viewer opt-in scan). `firestore.rules` deployed live to `personal-tracker-7ae26`; `pnpm verify` (14/14 suites, 88/88 tests) and `test:rules` (6/6 emulator tests) green.
- **Next Immediate Step:** None — `BOW-02` is complete and ready to merge to `main`. Next queued mobile initiatives: `BOW-06` (Biometric & PIN App Lock) and `BOW-09` (Batched Native Update: Background `RECEIVE_SMS`, Clipboard Copy, Notification Icon & Compact Release APK).
- **Open Blockers / Decisions:** None.

## Goal & Definition of Done

Build the complete Phase 1 **Expense Tracker** feature module (`apps/mobile/src/modules/expenses/`)—fast manual entry with deterministic merchant-alias learning, configurable categories/payment sources/monthly budgets inside module-scoped Expense Settings, on-device Indian bank SMS capture (auto-scan + paste SMS) into a local-only review queue, date-grouped Transactions feed, SVG-backed Insights analytics, and JSON/CSV Data Export—verified end-to-end on a physical Android phone at **₹0 infrastructure cost**.

- [x] `SPEC-02` approved by user (`Status: Approved`)
- [x] Domain models, Zod schemas, Indian SMS parser, merchant recognizer, and analytics aggregators covered by Jest unit tests
- [x] `ExpensesRepository` interface + Firestore adapter pass the shared repository contract test suite against the Firestore emulator
- [x] `firestore.rules` updated and all emulator rules unit tests pass (`owner`, `editor`, `viewer`, non-granted/uninvited, invalid payloads)
- [x] Home, Transactions, Insights, Add/Edit (`Manual` | `Paste SMS` | `From SMS`), Expense Settings, and Global Data Export wired with semantic tokens, dark/light themes, and all 4 UI states
- [x] `pnpm verify` and `pnpm --filter mobile test:rules` pass cleanly; `git status` verified clean with zero exposed secrets
- [x] Verified on a physical Android device (online, dark & light themes, real Indian bank SMS scan/paste, 3-tier transfer detection, swipe review queue, and shared Firestore `smsDrafts`)

## Task Breakdown

### Phase 0: Spec & Tracker Setup

- [x] Create branch `feat/bow-02-expenses` from `main`
- [x] Author `apps/mobile/docs/specs/02-expenses.md` (Draft) and `apps/mobile/docs/bow/02-expenses.md`, linked in `docs/book-of-work.md`
- [x] Obtain user approval on `SPEC-02` and mark `Status: Approved`

### Phase 1: Domain Models, Merchant Recognizer, SMS Parser & Analytics Logic

- [x] Define pure domain entities (`Expense`, `ExpenseCategory`, `PaymentSource`, `MerchantAlias`, `BudgetConfig`, `LocalSmsDraft`) extending `BaseEntity` and matching Zod schemas in `src/modules/expenses/domain/`
- [x] Add curated Indian default categories, payment sources (`Cash`, `UPI`, `Other`), and built-in merchant/keyword dictionary
- [x] Implement deterministic merchant & category recognizer (exact user alias → built-in merchant dictionary → keyword rules → null)
- [x] Implement pure-TS Indian bank/UPI/card SMS parser + payment source matcher (last-4 matching with `Other` fallback) + normalized SMS hash helper
- [x] Implement pure-TS analytics & budget calculators (monthly totals, budget utilization/thresholds, category breakdown, 5-month trend, payment-source breakdown, top merchants, previous-month delta)
- [x] Add comprehensive Jest unit tests for domain validation, SMS parsing (HDFC/ICICI/SBI/Axis/UPI/refund/transfer/OTP ignore), merchant recognition, and analytics calculations

### Phase 2: Repository Contract, Firestore Adapter, DI & Security Rules

- [x] Define `ExpensesRepository` interface and shared contract test suite (`expenses.repository.contract.ts`) in `src/modules/expenses/repositories/`
- [x] Implement Firestore adapter (`firestoreExpensesRepository.ts`) for `expenses`, `expenseCategories`, `paymentSources`, `merchantAliases`, and `expenseConfig/budgets` with `RepositoryError` mapping
- [x] Wire `src/core/di/repositories.ts` composition root
- [x] Update `apps/mobile/firestore.rules` with strict field/type validation for all 5 expense paths (`owner`, `editor`, `viewer` rules) and add emulator rules tests in `apps/mobile/tests/rules/`
- [x] Run `pnpm verify` and `pnpm --filter mobile test:rules` (and deploy updated `firestore.rules` to `personal-tracker-7ae26`)

### Phase 3: Local SMS Queue, TanStack Query Hooks & Core Entry/Ledger UI

- [x] Implement local-only SMS Review Queue store (`src/modules/expenses/repositories/localSmsQueue.ts` using `AsyncStorage` scoped by `uid`, watermark, dismissed hashes, scan mode preference `Off` | `Manual` | `On app open`, and `expo-crypto` SHA-256 hashing)
- [x] Build TanStack Query hooks (`src/modules/expenses/hooks/`) with `networkMode: 'offlineFirst'` and optimistic updates for transactions, categories, payment sources, aliases, and budgets
- [x] Update `app/(tabs)/_layout.tsx` to add Expense Settings sliders button in `ModuleShell`'s `topBarRightSlot` (hidden for `viewer`)
- [x] Build **Add / Edit Transaction** screen (`Manual` | `Paste SMS` | `From SMS`) with live alias suggestion chip, one-tap alias learning confirmation, native date picker, payment-source picker, and duplicate SMS warning
- [x] Build **Home Dashboard** (`/(tabs)/index`) with month switcher, pending SMS review banner, SVG monthly budget ring, Expenses/Income/Savings KPI strip, Category Budgets bars, Recent 5 transactions, and floating `+ Add Expense` button
- [x] Build **Transactions** screen (`/(tabs)/transactions`) with search, type segmented filter, filter modal (Category, Payment Source, Entry Method), date-grouped feed with daily totals, and tap-to-edit / confirm soft-delete

### Phase 4: Expense Settings, Insights Analytics, Data Export & Verification

- [x] Build **Expense Settings** hub (`/expenses/settings`) and sub-screens: Categories (`/expenses/categories`), Payment Sources (`/expenses/payment-sources`), Budgets & Limits (`/expenses/budgets`), and SMS & Merchant Aliases (`/expenses/sms-settings`) with privacy disclosure before `READ_SMS` prompt
- [x] Wire local notifications (when new SMS drafts are detected or monthly/category budgets cross configured warning threshold) respecting the master Notifications toggle
- [x] Build **Insights** screen (`/(tabs)/insights`) with `TabBar` (`Overview` | `Categories` | `Trends`), SVG donut chart + legend, 5-month bar trend, budget health summary, payment-source breakdown, and top merchants
- [x] Implement `src/core/export/` JSON & CSV exporter and enable **Settings → Data Export** in `apps/mobile/app/settings.tsx`
- [x] Refactor SMS parser into composable 7-stage pipeline (`domain/sms/`) with 3-tier self-transfer & CC bill payment detection (`From → To` muted review cards), `smsMatchPatterns`, `sourceSms`, and `AmountText` fintech formatting
- [x] Author `ADR-0006` and migrate SMS **In Review** queue to shared ephemeral Firestore `users/{spaceOwnerUid}/smsDrafts/{smsMessageHash}` + `expenseConfig/dismissedSms` (atomic delete on Approve/Dismiss; least-privilege Viewer opt-in scan rules verified in emulator & deployed live)
- [x] Export public module API in `src/modules/expenses/index.ts`, sync architecture/design/spec docs, log `BOW-09`, run `pnpm verify` + `pnpm --filter mobile test:rules` + `git status`, verify live on physical Android device, and open PR to `main`

## Verification Log

| Date       | Check / Command | Result | Notes |
| :--------- | :-------------- | :----- | :---- |
| 2026-12-06 | `SPEC-02` & `BOW-02` initialized | Pass | Created `feat/bow-02-expenses`, drafted spec & phased BoW aligned with `ADR-0001`–`ADR-0005`. |
| 2026-12-06 | Phase 1 `pnpm verify` | Pass | `tsc --noEmit`, ESLint + boundaries (0 warnings), Jest 11/11 suites (50/50 tests), `gitleaks` 0 leaks. |
| 2026-12-06 | Phase 2 `pnpm verify` + `test:rules` | Pass | Jest 12/12 suites (54/54 tests incl. `ExpensesRepository` contract suite); Firestore emulator rules tests 6/6 passing across all 5 expense collections. |
| 2026-12-06 | Phase 3 & 4 `pnpm verify` | Pass | `tsc --noEmit`, ESLint + boundaries (0 warnings), Jest 13/13 suites (56/56 tests incl. export formatters), `gitleaks` 0 leaks. |
| 2026-12-07 | Live-device UX polish + `firestore.rules` deploy + `pnpm verify` | Pass | Verified real Android SMS scanning (18 bank SMS), `BottomSheet`, `FloatingActionButton`, `SwipeableRow`, `SegmentedControl` `tiles`, 2-level Categories drill-down, `Planned` payment source, and shared module-scoped Expense Settings; Jest 13/13 suites (58/58 tests). |
| 2026-12-07 | 7-stage SMS parser + 3-tier transfer detection + `ADR-0006` shared `smsDrafts` | Pass | `pnpm verify`: 14/14 suites (88/88 tests), 0 TS/lint/gitleaks issues; `pnpm --filter mobile test:rules`: 6/6 emulator rules tests passing (incl. Viewer scan-only `smsDrafts` + Editor atomic dismiss); `firestore.rules` deployed live to `personal-tracker-7ae26`. |

## Key Decisions & Notes

- **Zero Cloud Functions / no `monthlySummaries` in v1:** Direct date-range queries served from Firestore's native disk cache + in-memory TypeScript aggregation avoid Firebase Blaze costs and offline/multi-editor summary drift bugs.
- **Shared Ephemeral Firestore SMS Review Queue (`ADR-0006`):** OTPs, promos, and non-financial SMS are filtered strictly on-device. Parsed transactional drafts sync to `users/{spaceOwnerUid}/smsDrafts/{smsMessageHash}` (mirroring `Expense` 1:1) and are hard-deleted atomically on Approve (creating `expenses/{id}`) or Dismiss (recording the opaque hash in `expenseConfig/dismissedSms`, max 500 hashes). Viewers may opt in to scan bank SMS on their phone (`create`/`update` own `createdByUid` only) while only Owner/Editor can approve, edit, or delete.
- **Module-scoped Expense Settings as module data:** Hosted as the 4th bottom tab (`/(tabs)/expense-settings`) so global `/settings` stays strictly app-wide (`BOW-05`). Firestore-backed module settings (`expenseCategories`, `paymentSources`, `merchantAliases`, `expenseConfig/budgets`) are scoped to `users/{spaceOwnerUid}/...` and shared with family Viewers (read-only) and Editors (read-write); only device-local SMS Detection scan mode stays per-phone.
- **Zero extra native rebuilds in `BOW-02`:** Batched native enhancements (`RECEIVE_SMS` instant background capture, `expo-clipboard` 1-tap Copy on `Source SMS`, monochrome `PT` `notification-icon.png`, and R8 + `arm64-v8a` compact release APK) are tracked cleanly in [09-background-sms-and-release-apk.md](09-background-sms-and-release-apk.md).
