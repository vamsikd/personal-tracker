# SPEC-02: Expense Tracker & On-Device SMS Review Queue

- **Scope:** apps/mobile
- **BoW:** [02-expenses.md](../bow/02-expenses.md)
- **Related ADRs:** [ADR-0001](../../../../docs/adr/0001-monorepo-and-zero-cost-architecture.md), [ADR-0002](../../../../docs/adr/0002-mobile-app-architecture.md), [ADR-0004](../../../../docs/adr/0004-decoupled-invites-and-peer-module-sharing.md), [ADR-0005](../../../../docs/adr/0005-on-device-sms-module-and-native-capabilities.md)
- **Status:** Approved
- **Last Updated:** 2026-12-06

## Problem & Goal

Logging personal and family daily expenses across UPI, credit cards, debit cards, and cash breaks down when entry is slow or bank SMS messages are missed. This module delivers ultra-fast manual entry with smart merchant-alias recognition, configurable payment sources and monthly budgets, on-device Indian bank SMS capture (auto-scan + paste SMS) into a private local review queue, and clean monthly/trend analytics—all inside Personal Tracker's existing multi-module shell on a strict **₹0 Firebase Spark** budget.

## User Stories

- As a member (`owner` or `editor`), I want to log an expense, income, internal/spouse transfer, or refund in under 10 seconds with amount, live merchant/category suggestion, today's date by default, and an optional payment source so I never abandon tracking.
- As a member, I want the app to remember my shorthand notes (e.g., `BB` → `BigBasket` under `Groceries`) after I confirm once so repeat entries auto-categorize deterministically without AI API costs.
- As a member, I want to configure my credit cards, debit cards/bank accounts (last 4 digits only), and monthly overall + category budgets inside Expense Settings so SMS matching and budget progress stay tailored to me.
- As a member on Android, I want to either paste a bank SMS or scan my SMS inbox on-device (mode: `Off` | `Manual scan only` | `Scan on app open`) into a local **Review Queue** where I approve, edit, or dismiss transactions—and warn on duplicates—so raw SMS never leaves my phone and never leaks to shared members before approval.
- As a member, I want to search and filter transactions by period, type, category, payment source, and entry method, and view monthly spending analytics (budget ring, category donut, 5-month trend, payment-source breakdown, and top merchants).
- As a `viewer` on a shared Expense Tracker space, I want read-only access to the dashboard, transactions, and insights with all write controls, Expense Settings, and SMS scanning hidden and denied server-side.
- As a member, I want to export my Expense Tracker data as JSON or CSV from global **Settings → Data Export** so I always retain full ownership of my records.

## Scope

### In Scope (MVP / V1)

- **Transactions CRUD:** Expense, Income, Transfer (excluded from spend & income totals), and Refund (reduces net spend), stored in integer paise with soft-delete (`deletedAt`) and `BaseEntity` metadata.
- **Fast Entry (`Manual` | `Paste SMS` | `From SMS`):** Numeric ₹ input, live deterministic merchant/category recognition (user aliases → built-in Indian dictionary → keywords → manual), one-tap *"Remember alias?"* confirmation on save, `@react-native-community/datetimepicker` defaulting to today, optional payment source (`Other` default).
- **Expense Settings (module-scoped via top-bar sliders icon):**
  - **Categories:** Curated Indian expense & income defaults + custom category create, rename, icon/color selection, and active/inactive toggle (never hard-delete used categories).
  - **Payment Sources:** Built-in `Cash`, `UPI`, `Other` + user-configured Credit Cards, Debit Cards, and Bank Accounts (friendly name, bank, source type, optional last-4 digits for SMS matching, active/inactive; never full card number/CVV/PIN).
  - **Budgets & Limits:** Overall monthly budget, per-category monthly limits, and configurable warning threshold % (default `80%` warning / `100%` exceeded), plus local budget-threshold notification alerts.
  - **SMS & Merchant Aliases:** In-app SMS scan mode (`Off` | `Manual scan only` | `Scan on app open`), explicit privacy disclosure before Android `READ_SMS` prompt, and management of learned merchant aliases.
- **On-Device SMS Parsing & Local Review Queue:** Shared pure-TS Indian bank/UPI/card SMS parser + SHA-256 `smsMessageHash` duplicate detection (`expo-crypto`); local-only queue/watermark/dismissed hashes in `AsyncStorage` scoped by `uid`; local notification when new drafts await review.
- **Home Dashboard:** Month switcher, pending SMS review banner (when drafts > 0), SVG monthly budget progress ring + 3-up KPI strip (`Expenses`, `Income`, `Savings`), Category Budgets progress list, Recent Transactions (latest 5), and floating `+ Add Expense` button.
- **Transactions Feed:** Search (merchant/notes), filter chips & sheet (Period, Type, Category, Payment Source, Entry Method), date-grouped sections with daily totals, tap to edit or soft-delete with `ConfirmDialog`.
- **Insights (Analytics):** `TabBar` (`Overview` | `Categories` | `Trends`), month/period selector, Spend/Income/Net KPIs + vs-previous-month delta, SVG donut chart + legend, 5-month spend bar trend, budget health summary, payment-source breakdown, and top merchants—computed in-memory from queried transactions (zero Cloud Functions).
- **Sharing & Global Data Export:** Full `owner`/`editor`/`viewer` enforcement in UI and `firestore.rules`; wire Expenses module data into `src/core/export/` and activate **Settings → Data Export** (JSON/CSV via native share sheet).

### Out of Scope

- Cloud Functions, server-side `monthlySummaries` aggregation, or Android Room DB.
- Syncing raw SMS text or pending unapproved SMS drafts to Firestore.
- Recurring/scheduled transactions, subscriptions, split-expense balances ("who owes whom"), investment/loan tracking, or multi-currency conversion.
- Subcategories, drag-to-reorder categories, credit-limit/billing-cycle utilization tracking, receipt photo uploads, AI/Gemini categorization fallback (`BOW-05`), and weekly/yearly budget periods.

## Domain Model

All Firestore entities extend `BaseEntity` (`id` UUIDv4, `createdByUid`, `createdAt` UTC ISO 8601, `updatedAt` UTC ISO 8601, `deletedAt: string | null`, `schemaVersion: 1`). Money is stored in integer paise (`₹2,499.00` → `249900`); `transactionDate` uses local calendar `YYYY-MM-DD` to prevent timezone midnight shifts while remaining lexicographically sortable.

| Entity | Field | Type | Rules / Validation |
| :----- | :---- | :--- | :----------------- |
| `Expense` | `amountPaise` | `int` | `> 0` (positive integer paise) |
| `Expense` | `type` | `enum` | `'expense' \| 'income' \| 'transfer' \| 'refund'` |
| `Expense` | `categoryId` | `string` | Non-empty ID referencing built-in or custom category |
| `Expense` | `categoryName` | `string` | Denormalized display snapshot (`1..50` chars) |
| `Expense` | `merchant` | `string \| null` | Optional normalized/display merchant (`<= 80` chars) |
| `Expense` | `notes` | `string \| null` | Optional user notes (`<= 240` chars) |
| `Expense` | `transactionDate` | `string` | `YYYY-MM-DD` local calendar date |
| `Expense` | `paymentSourceId` | `string \| null` | Optional ID (`'cash'`, `'upi'`, `'other'`, or custom source ID) |
| `Expense` | `paymentSourceName` | `string` | Denormalized label (`'Other'` when unspecified; `<= 60` chars) |
| `Expense` | `sourceType` | `enum` | `'credit_card' \| 'debit_card' \| 'bank_account' \| 'upi' \| 'cash' \| 'other'` |
| `Expense` | `cardLastFour` | `string \| null` | Optional 4 digits (`^\d{4}$`) preserved from SMS even if source is `'other'` |
| `Expense` | `entryMethod` | `enum` | `'manual' \| 'sms_auto' \| 'sms_paste'` |
| `Expense` | `smsMessageHash` | `string \| null` | Optional SHA-256 hex digest of normalized SMS for duplicate detection |
| `ExpenseCategory` | `name` | `string` | `1..40` chars |
| `ExpenseCategory` | `kind` | `enum` | `'expense' \| 'income'` |
| `ExpenseCategory` | `icon` | `string` | Curated `lucide-react-native` icon key |
| `ExpenseCategory` | `colorToken` | `string` | Curated semantic/chart palette key (never arbitrary raw hex in UI) |
| `ExpenseCategory` | `isActive` | `boolean` | Soft-disable instead of hard-deleting used categories |
| `PaymentSource` | `friendlyName` | `string` | `1..50` chars (e.g., `HDFC Regalia`) |
| `PaymentSource` | `institutionName` | `string \| null` | Optional bank/issuer name (`<= 50` chars) |
| `PaymentSource` | `sourceType` | `enum` | `'credit_card' \| 'debit_card' \| 'bank_account' \| 'upi' \| 'cash' \| 'other'` |
| `PaymentSource` | `lastFourDigits` | `string \| null` | Optional `^\d{4}$` (never full card number, CVV, or PIN) |
| `PaymentSource` | `isActive` | `boolean` | Soft-disable when closed/replaced |
| `MerchantAlias` | `alias` | `string` | User shorthand (`1..50` chars, e.g., `BB`) |
| `MerchantAlias` | `normalizedAlias` | `string` | Lowercase trimmed key (`id` / lookup key, e.g., `bb`) |
| `MerchantAlias` | `merchantName` | `string` | Canonical merchant name (`1..60` chars, e.g., `BigBasket`) |
| `MerchantAlias` | `categoryId` | `string` | Target category ID |
| `MerchantAlias` | `usageCount` | `int` | `>= 1`, incremented on confirmed match |
| `BudgetConfig` | `monthlyLimitPaise` | `int \| null` | Overall monthly limit (`> 0` or `null` when unset) |
| `BudgetConfig` | `warningThresholdPct` | `int` | `50..99` (default `80`) |
| `BudgetConfig` | `categoryLimits` | `Record<string, int>` | Map of `categoryId -> positive integer paise` |
| `LocalSmsDraft` *(device-only)* | `messageHash` | `string` | SHA-256 hex digest (local dedupe key; never synced to Firestore while pending) |
| `LocalSmsDraft` *(device-only)* | `sender` | `string` | SMS sender address (e.g., `AD-HDFCBK`) |
| `LocalSmsDraft` *(device-only)* | `receivedAt` | `string` | UTC ISO 8601 from Android inbox |
| `LocalSmsDraft` *(device-only)* | `parsedAmountPaise` | `int` | Extracted positive paise |
| `LocalSmsDraft` *(device-only)* | `parsedType` | `enum` | `'expense' \| 'income' \| 'transfer' \| 'refund'` |
| `LocalSmsDraft` *(device-only)* | `parsedMerchant` | `string \| null` | Extracted merchant/description |
| `LocalSmsDraft` *(device-only)* | `parsedLastFour` | `string \| null` | Extracted 4 digits, if present |
| `LocalSmsDraft` *(device-only)* | `parsedDate` | `string` | Extracted `YYYY-MM-DD` |
| `LocalSmsDraft` *(device-only)* | `status` | `enum` | `'pending' \| 'approved' \| 'dismissed'` |

## Repository Interface

All methods are Promise-based and reject only with `RepositoryError` (no realtime subscriptions). Adapters resolve the target `spaceOwnerUid` via `src/core/access/`.

```ts
export interface ExpenseListFilter {
  startDate?: string; // YYYY-MM-DD inclusive
  endDate?: string;   // YYYY-MM-DD inclusive
  includeDeleted?: boolean;
}

export interface ExpensesRepository {
  // Transactions
  listExpenses(spaceOwnerUid: string, filter?: ExpenseListFilter): Promise<Expense[]>;
  getExpenseById(spaceOwnerUid: string, id: string): Promise<Expense | null>;
  findBySmsHash(spaceOwnerUid: string, smsMessageHash: string): Promise<Expense | null>;
  createExpense(spaceOwnerUid: string, input: Expense): Promise<Expense>;
  updateExpense(spaceOwnerUid: string, input: Expense): Promise<Expense>;
  removeExpense(spaceOwnerUid: string, id: string, updatedAt: string): Promise<void>;

  // Configuration collections (scoped to spaceOwnerUid)
  listCategories(spaceOwnerUid: string): Promise<ExpenseCategory[]>;
  upsertCategory(spaceOwnerUid: string, category: ExpenseCategory): Promise<ExpenseCategory>;

  listPaymentSources(spaceOwnerUid: string): Promise<PaymentSource[]>;
  upsertPaymentSource(spaceOwnerUid: string, source: PaymentSource): Promise<PaymentSource>;

  listMerchantAliases(spaceOwnerUid: string): Promise<MerchantAlias[]>;
  upsertMerchantAlias(spaceOwnerUid: string, alias: MerchantAlias): Promise<MerchantAlias>;
  removeMerchantAlias(spaceOwnerUid: string, normalizedAlias: string, updatedAt: string): Promise<void>;

  getBudgetConfig(spaceOwnerUid: string): Promise<BudgetConfig | null>;
  saveBudgetConfig(spaceOwnerUid: string, config: BudgetConfig): Promise<BudgetConfig>;
}
```

## Screens & UX States

All screens handle Loading (`CardSkeleton`), Empty (`EmptyState`), Error/Offline (`ErrorBanner` with Retry), and destructive confirmation (`ConfirmDialog`), strictly using semantic tokens and hiding write actions when `ModulePermission === 'viewer'`.

| Screen | Route | Purpose | Primary Action | Empty State Copy |
| :----- | :---- | :------ | :------------- | :--------------- |
| **Home (Dashboard)** | `/(tabs)/index` | Monthly budget ring, Expenses/Income/Savings KPIs, category budget bars, pending SMS banner, latest 5 transactions | Floating `+ Add Expense` button; top-bar sliders icon → Expense Settings | *"No expenses recorded for [Month]. Tap + Add Expense or scan SMS to get started."* |
| **Transactions** | `/(tabs)/transactions` | Searchable, filterable, date-grouped transaction ledger | Tap `+ Add Expense` or tap row to edit/delete | *"No matching transactions. Adjust your filters or add a new entry."* |
| **Insights** | `/(tabs)/insights` | `Overview` (KPIs + SVG donut + 5-month bar trend + budget health), `Categories`, and `Trends` (payment sources + top merchants) | Switch month or sub-tab | *"Add expenses for [Month] to see category breakdowns and spending trends."* |
| **Add / Edit Transaction** | `/expenses/entry` | Fast 3-mode entry (`Manual` \| `Paste SMS` \| `From SMS` review queue) and editing existing entries | `Save Expense` / `Approve & Save` | `From SMS`: *"No pending SMS drafts. Tap Scan Now to check recent bank messages."* |
| **Expense Settings** | `/expenses/settings` | Hub linking Categories, Payment Sources, Budgets & Limits, and SMS & Aliases *(owner/editor only)* | Navigate to sub-config screens | N/A (grouped hub) |
| **Categories Config** | `/expenses/categories` | Manage default & custom expense/income categories | `+ Add Category` / toggle active | Built-in defaults always present |
| **Payment Sources Config** | `/expenses/payment-sources` | Configure credit cards, debit cards, bank accounts (last-4 matching) | `+ Add Payment Source` | *"Add your credit or debit cards (last 4 digits only) for automatic SMS matching."* |
| **Budgets Config** | `/expenses/budgets` | Set overall monthly limit, per-category limits, and warning threshold % | `Save Budgets` | *"No monthly budget set yet. Enter a limit to track progress on Home."* |
| **SMS & Aliases Config** | `/expenses/sms-settings` | Choose SMS scan mode (`Off` \| `Manual` \| `On app open`), manage `READ_SMS` permission, view/delete learned merchant aliases | Toggle scan mode / delete alias | *"No learned aliases yet. Confirm a shorthand while adding an expense to save one."* |
| **Global Data Export** | `/settings` → export sheet | Export Expense Tracker data (JSON or CSV) via native share sheet | `Export JSON` / `Export CSV` | *"No expense records to export yet."* |

## Security & Data

- **Firestore path(s):**
  - `users/{ownerUid}/expenses/{docId}`
  - `users/{ownerUid}/expenseCategories/{docId}`
  - `users/{ownerUid}/paymentSources/{docId}`
  - `users/{ownerUid}/merchantAliases/{docId}`
  - `users/{ownerUid}/expenseConfig/{docId}` (singleton doc `budgets`)
- **Sharing & Permissions:** Shareable via `users/{ownerUid}/moduleGrants/{granteeUid}.modules.expenses` (`viewer` read-only / `editor` read+write) plus tenant owner (`isTenantOwner(targetOwnerUid)`). Uninvited/non-granted users are denied by default.
- **Rule validations:**
  - `expenses`: `validBaseEntityCreate`/`Update` + `amountPaise is int && amountPaise > 0`, valid `type` enum, non-empty `categoryId` & `categoryName`, `transactionDate` matches `YYYY-MM-DD`, valid `sourceType` & `entryMethod`, optional `cardLastFour` is null or 4 digits, immutable `id`/`createdByUid`/`createdAt`.
  - `expenseCategories`, `paymentSources`, `merchantAliases`, `expenseConfig`: `hasModuleRead`/`hasModuleWrite(targetOwnerUid, 'expenses')` + required keys, field length/type bounds, and `lastFourDigits` 4-digit regex check (rejecting full card numbers).
  - Local SMS drafts (`AsyncStorage`) never touch Firestore and are blocked from running when `canUseSmsIngestion(permission)` is `false` (`viewer`/`none`).
- **Export:** `src/core/export/` aggregates `expenses`, `expenseCategories`, `paymentSources`, `merchantAliases`, and `budgets` for the active `spaceOwnerUid` into downloadable/shareable JSON (full fidelity) and CSV (transactions ledger with `en-IN` formatted rupees + raw paise).

## Acceptance Criteria

- [ ] Manual entry creates, edits, and soft-deletes Expense, Income, Transfer, and Refund entries in integer paise with optimistic offline-first updates
- [ ] Live merchant alias recognition suggests category while typing Notes/Merchant and prompts once to save new aliases to `merchantAliases`
- [ ] Indian bank/UPI/card SMS parser accurately extracts amount, type, merchant, last-4 digits, and date across common HDFC/ICICI/SBI/Axis/UPI formats, matches configured payment sources (defaulting unknown to `Other` while preserving last-4), and warns on `smsMessageHash` duplicates
- [ ] Auto-SMS scan respects `Off` | `Manual scan only` | `Scan on app open`, shows privacy disclosure before requesting `READ_SMS`, stores pending drafts strictly on-device, and notifies when new drafts await review
- [ ] Home dashboard renders SVG monthly budget ring, KPI strip, category budget bars, and recent 5 transactions; Insights renders Overview donut + 5-month trend, Categories, and Trends tabs
- [ ] Read-only (`viewer`) hides `+ Add`, Edit, Delete, Expense Settings, and SMS scan; `editor` allows add/edit/soft-delete with `createdByUid` attribution
- [ ] Shared repository contract test suite passes against Firestore emulator for `ExpensesRepository`
- [ ] Firestore rules tests cover owner allow, editor allow, viewer read-only (write deny), non-granted/uninvited deny, and invalid payload deny across all 5 expense paths
- [ ] Global **Settings → Data Export** exports valid JSON and CSV of Expense Tracker data
- [ ] `pnpm verify` and `pnpm --filter mobile test:rules` pass cleanly with zero secrets in `git status`
- [ ] Verified end-to-end on a physical Android device (online and airplane mode, dark and light themes)

## Open Questions

- None — ready for approval to begin BOW-02 Phase 1.
