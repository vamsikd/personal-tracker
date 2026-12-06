# BOW-02: Expense Tracker + On-Device SMS Review Queue (Phase 1 Module)

- **Scope:** apps/mobile
- **Status & Priority:** Tracked in [book-of-work.md](../../../../docs/book-of-work.md)
- **Spec:** [02-expenses.md](../specs/02-expenses.md)
- **Related ADRs:** [ADR-0001](../../../../docs/adr/0001-monorepo-and-zero-cost-architecture.md), [ADR-0002](../../../../docs/adr/0002-mobile-app-architecture.md), [ADR-0004](../../../../docs/adr/0004-decoupled-invites-and-peer-module-sharing.md), [ADR-0005](../../../../docs/adr/0005-on-device-sms-module-and-native-capabilities.md)
- **Created:** 2026-12-06
- **Last Updated:** 2026-12-06

## Session Handoff (Resume Here)

- **Last Completed:** Phase 3 & Phase 4 implementation complete — local SMS review queue, offline-first TanStack Query hooks, Home Dashboard (SVG budget ring, KPI strip, category budgets, recent 5), Transactions feed (search, filters, date groups), 3-mode Add/Edit (`Manual` | `Paste SMS` | `From SMS`), Expense Settings hub & 4 sub-screens (Categories, Payment Sources, Budgets, SMS & Aliases), Insights (`Overview` donut + 5-month trend, `Categories`, `Trends`), and Global Data Export (JSON/CSV). `pnpm verify` green (`56/56` tests).
- **Next Immediate Step:** Start Metro and verify the Expense Tracker end-to-end on a physical Android device (manual entry, alias learning, Paste SMS, Auto SMS scan/review, budgets, Insights, offline airplane mode, Dark/Light themes, and Data Export), then mark `BOW-02` complete and open PR to `main`.
- **Open Blockers / Decisions:** Ready for live physical-device verification via Metro.

## Goal & Definition of Done

Build the complete Phase 1 **Expense Tracker** feature module (`apps/mobile/src/modules/expenses/`)—fast manual entry with deterministic merchant-alias learning, configurable categories/payment sources/monthly budgets inside module-scoped Expense Settings, on-device Indian bank SMS capture (auto-scan + paste SMS) into a local-only review queue, date-grouped Transactions feed, SVG-backed Insights analytics, and JSON/CSV Data Export—verified end-to-end on a physical Android phone at **₹0 infrastructure cost**.

- [x] `SPEC-02` approved by user (`Status: Approved`)
- [x] Domain models, Zod schemas, Indian SMS parser, merchant recognizer, and analytics aggregators covered by Jest unit tests
- [x] `ExpensesRepository` interface + Firestore adapter pass the shared repository contract test suite against the Firestore emulator
- [x] `firestore.rules` updated and all emulator rules unit tests pass (`owner`, `editor`, `viewer`, non-granted/uninvited, invalid payloads)
- [x] Home, Transactions, Insights, Add/Edit (`Manual` | `Paste SMS` | `From SMS`), Expense Settings, and Global Data Export wired with semantic tokens, dark/light themes, and all 4 UI states
- [x] `pnpm verify` and `pnpm --filter mobile test:rules` pass cleanly; `git status` verified clean with zero exposed secrets
- [ ] Verified on a physical Android device (online, airplane mode, dark & light themes, and real SMS scan/paste)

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
- [ ] Export public module API in `src/modules/expenses/index.ts`, run `pnpm verify` + `pnpm --filter mobile test:rules` + `git status`, verify live on physical Android device (online & airplane mode), and open PR to `main`

## Verification Log

| Date       | Check / Command | Result | Notes |
| :--------- | :-------------- | :----- | :---- |
| 2026-12-06 | `SPEC-02` & `BOW-02` initialized | Pass | Created `feat/bow-02-expenses`, drafted spec & phased BoW aligned with `ADR-0001`–`ADR-0005`. |
| 2026-12-06 | Phase 1 `pnpm verify` | Pass | `tsc --noEmit`, ESLint + boundaries (0 warnings), Jest 11/11 suites (50/50 tests), `gitleaks` 0 leaks. |
| 2026-12-06 | Phase 2 `pnpm verify` + `test:rules` | Pass | Jest 12/12 suites (54/54 tests incl. `ExpensesRepository` contract suite); Firestore emulator rules tests 6/6 passing across all 5 expense collections. |
| 2026-12-06 | Phase 3 & 4 `pnpm verify` | Pass | `tsc --noEmit`, ESLint + boundaries (0 warnings), Jest 13/13 suites (56/56 tests incl. export formatters), `gitleaks` 0 leaks. |
| 2026-12-07 | Live-device UX polish + `firestore.rules` deploy + `pnpm verify` | Pass | Verified real Android SMS scanning (18 bank SMS), `BottomSheet`, `FloatingActionButton`, `SwipeableRow`, `SegmentedControl` `tiles`, 2-level Categories drill-down, `Planned` payment source (rules deployed to `personal-tracker-7ae26`), and shared module-scoped Expense Settings; Jest 13/13 suites (58/58 tests), 0 TS/lint/gitleaks issues. |

## Key Decisions & Notes

- **Zero Cloud Functions / no `monthlySummaries` in v1:** Direct date-range queries served from Firestore's native disk cache + in-memory TypeScript aggregation avoid Firebase Blaze costs and offline/multi-editor summary drift bugs.
- **Local-only SMS Review Queue:** Raw SMS and pending drafts never sync to Firestore (`AsyncStorage` scoped per `uid` only), protecting privacy in shared family spaces. Only approved transactions carry `smsMessageHash` into Firestore for duplicate warnings.
- **Module-scoped Expense Settings as module data:** Hosted as the 4th bottom tab (`/(tabs)/expense-settings`) so global `/settings` stays strictly app-wide (`BOW-05`). Firestore-backed module settings (`expenseCategories`, `paymentSources`, `merchantAliases`, `expenseConfig/budgets`) are scoped to `users/{spaceOwnerUid}/...` and shared with family Viewers (read-only) and Editors (read-write); only device-local SMS Detection stays per-phone.
- **Zero extra native rebuilds:** Uses already-bundled `react-native-svg` (budget ring & donut chart), `expo-crypto` (SHA-256 SMS hash), `@react-native-community/datetimepicker`, `expo-notifications`, and local Kotlin `modules/sms-reader`.

## Session Handoff

- **Current state:** All 4 phases implemented and live-device UX polish checkpointed on `feat/bow-02-expenses`; `firestore.rules` (including `'planned'` `sourceType`) deployed to `personal-tracker-7ae26`.
- **Resume tomorrow morning:**
  1. Start Metro (`pnpm --filter mobile start`) and finish remaining live-device testing (shared space Viewer/Editor, offline airplane mode, Data Export).
  2. Once testing is signed off: codify module-scoped settings rule + new UI primitives in architecture/design docs, sync `SPEC-02`, mark `BOW-02` `Completed` in `docs/book-of-work.md`, log `BOW-09` (instant `RECEIVE_SMS` background capture + release APK shrinking), run final `pnpm verify` + `pnpm --filter mobile test:rules`, and open PR to `main`.
