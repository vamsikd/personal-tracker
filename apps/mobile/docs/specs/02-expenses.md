# SPEC-02: Expense Tracker & On-Device SMS Review Queue

- **Scope:** apps/mobile
- **BoW:** [02-expenses.md](../bow/02-expenses.md)
- **Related ADRs:** [ADR-0001](../../../../docs/adr/0001-phased-zero-cost-architecture.md), [ADR-0002](../../../../docs/adr/0002-mobile-app-architecture.md), [ADR-0004](../../../../docs/adr/0004-decoupled-invites-and-peer-module-sharing.md), [ADR-0005](../../../../docs/adr/0005-on-device-sms-module-and-native-capabilities.md), [ADR-0006](../../../../docs/adr/0006-shared-firestore-sms-review-queue.md), [ADR-0007](../../../../docs/adr/0007-background-sms-sync-and-generic-notification-service.md), [ADR-0008](../../../../docs/adr/0008-gmail-apps-script-email-ingestion-and-cross-channel-dedupe.md)
- **Status:** Approved
- **Last Updated:** 2026-12-21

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

- **Transactions CRUD:** Expense, Income, Transfer (excluded from spend & income totals), and Refund (reduces net spend), stored in integer paise with soft-delete (`deletedAt`), optional read-only `sourceSms` (≤ 600 chars), and `BaseEntity` metadata.
- **Fast Entry (`Manual` | `Paste SMS`):** Numeric ₹ input, live deterministic merchant/category recognition (user aliases → built-in Indian dictionary → keywords → manual), one-tap *"Remember alias?"* learning (mapping raw SMS counterparty → clean note & category), `@react-native-community/datetimepicker` defaulting to today, optional payment source (`Other` default), and explicit **Parse SMS** preview reusing `SmsDraftReviewRow`.
- **Expense Settings (4th bottom tab `/(tabs)/expense-settings`, module-scoped & shared as module data):**
  - **Categories:** Curated Indian expense & income defaults (sorted alphabetically) + custom category create, rename, icon/color selection, and active/inactive toggle (never hard-delete used categories).
  - **Payment Sources:** Built-in `Cash`, `Other` + user-configured **Credit Cards** and **Bank Accounts** (friendly name, inline Bank dropdown: `HDFC Bank`, `ICICI Bank`, `SBI`, `IDBI Bank`, `Other`; optional last-4 digits + comma-separated `smsMatchPatterns` for 3-digit masked accounts like `XX130`; optional `creditLimitPaise` on Credit Cards for Available-to-Swipe tracking; active/inactive; never full card number/CVV/PIN).
  - **Budgets & Limits:** Overall monthly budget, per-category monthly limits, and configurable warning threshold % (default `80%` warning / `100%` exceeded), plus local budget-threshold notification alerts.
  - **Merchant Aliases (`/expenses/aliases`):** Standalone screen to create, edit, and delete learned shorthand/SMS-counterparty → canonical merchant & category mappings.
  - **SMS Detection (`/expenses/sms-settings`):** Device-local scan mode (`Off` | `Manual` | `On Open` | `Instant`), explicit privacy disclosure before Android `READ_SMS`/`RECEIVE_SMS` prompts, available to Owner, Editor, and opt-in Viewer. In `Instant` mode, a single Kotlin `WorkManager` worker (`SmsBackgroundSyncWorker`) parses transactional SMS locally and syncs drafts directly to `users/{spaceOwnerUid}/smsDrafts/{smsMessageHash}` even when the app is closed (`BOW-11`, `ADR-0007`).
  - **Email Detection (`/expenses/email-settings`, `BOW-13`, `ADR-0008`):** Available to Owner, Editor, and opt-in Viewer. Members choose a target Expense Space and Gmail label (default `Transactions`), generate/rotate/revoke a personal `<uid>.<secret>` ingest key (only `SHA-256(secret)` stored in `users/{uid}/emailIngestConfig/default`), and copy a pre-filled ~45-line Google Apps Script. The co-hosted `.NET 10` Cloud Run `EmailIngestion` endpoint (`POST /api/v1/ingest/email`) cleans HTML, discards OTPs/promos/statements, parses core fields + `transactionRef` (UTR/RRN), runs 2-tier cross-channel deduplication against `dismissedSms`, `smsDrafts`, and `expenses`, writes `email_auto` drafts to `users/{spaceOwnerUid}/smsDrafts/{hash}`, and dispatches in-process FCM notifications.
- **Composable 7-Stage On-Device SMS Parser, 3-Tier Transfer Detection, Cross-Channel Deduplication & Shared Review Queue (`ADR-0006`, `ADR-0008`):**
  - Modular pure-TS pipeline (`domain/sms/`: `filter`, `amount`, `direction`, `date`, `paymentSource`, `counterparty`, `category`, `transferDetector`) filtering OTPs/promos/boilerplate locally and parsing HDFC/ICICI/SBI/IDBI/Axis/Kotak UPI, card, NEFT, IMPS, and `IB FUNDS TRANSFER` formats alongside `transactionRef` (UTR/RRN) extraction.
  - **Symmetric 2-Tier Cross-Channel Deduplication (SMS <-> Email):** Both Cloud Run email ingestion and TS SMS scanning suppress cross-channel duplicates via Tier 1 (exact `transactionRef` UTR/RRN match) and Tier 2 (tight fuzzy `amountPaise + type + accountSuffix/cardLastFour + ±30 min` window).
  - **3-Tier Transfer Detection:** (1) Single-SMS CC bill payments & two-source cross-account detection (`From → To`), (2) 24-hour cross-SMS/Email batch pairing across two configured Payment Sources (keeping both muted transfer cards with `From → To` direction on Line 2), and (3) learned Merchant Aliases mapped to `Transfer`.
  - **Shared Firestore Staging Queue (`users/{spaceOwnerUid}/smsDrafts/{smsMessageHash}`):** Ephemeral invite-queue lifecycle—approving atomically creates `expenses/{id}` and hard-deletes the draft; dismissing atomically appends the opaque hash to `expenseConfig/dismissedSms` (bounded 500-hash ring buffer) and hard-deletes the draft. Viewers may scan SMS or ingest emails and submit/refresh their own drafts (`createdByUid == auth.uid`) but cannot approve, edit, or delete.
- **Home Dashboard:** Month switcher, pending SMS review banner (when drafts > 0), SVG monthly budget progress ring + 3-up KPI strip (`Expenses`, `Income`, `Savings`, rounded whole rupees), Category Budgets progress list, Recent Transactions (latest 5), and floating `+` FAB.
- **Transactions Feed (`All` | `In Review`):**
  - **All:** Search (merchant/notes), filter icon with active count + dismissible filter chips (`BottomSheet` for Type, Category, Payment Source, Entry Method including `Email`), date-grouped sections with whole-rupee daily net flow, tap to edit/delete.
  - **In Review:** Shared Firestore queue with `Scan`, subtle `Email` vs `SMS` badge, swipe-right **Approve**, swipe-left **Delete**, tap to edit (read-only list + `Scan` for Viewers).
- **Insights (Analytics & Month-End Reconciliation — `BOW-14`):** `TabBar` (`Accounts` [default] | `Categories` | `Allocations`), month selector, and all-client in-memory computation (zero Cloud Functions):
  - **Accounts:** Segmented toggle between **`Account Ledger`** (full real-money statement view per Bank Account, Credit Card, and `Cash` using unified signed formula `Closing = Opening + Inflows − Outflows` at full `amountPaise` across all 6 transaction types, Credit Cards as negative outstanding due + optional `creditLimitPaise` Available-to-Swipe bar, chronological running-balance drill-down, pre-filled `+ Add Missing`, bulk per-month Opening Balances sheet, and warning banners for `Other` exclusions or missing `transferDirection`) and **`Spend Only`** (expenses + advances-given breakdown, clearly labeled as spend-only).
  - **Categories:** Monthly Net Balance & Rollover report (`Regular`, `Investments`, `One-Time`) with 2-level drill-down (and Android hardware back support).
  - **Allocations:** Hybrid Virtual Sinking-Fund buckets (`category`-linked, `investment`-linked, and `standalone` e.g. Buffer Savings) computing `Closing = Opening + Contribution − ActualUsed + Adjustment` with a top **Month-End Reconciliation Equation Card** (`Bank & Cash − CC Due + Pending Receivables (as of month-end) = Real Net Position` vs `Total Allocations` → `Balanced ✓` / `Unallocated` / `Over-allocated`), plus a shared **Close Month → Carry to Next Month** preview sheet. Extended in **`BOW-15`** with a **stateful virtual allocation ledger** (`allocationEntries`, strictly isolated from real-money `expenses` and `AccountStatement`, negative balances allowed): atomic paired zero-sum bucket-to-bucket Transfers (`transfer_out` + `transfer_in`, with 1-tap refill pre-fill from `Buffer` when negative) and single-bucket Adjustments (`adjustment`), per-bucket `monthEndPolicy` (`rollover` default vs `sweep_to_buffer`), atomic month-end closing entries (`monthly_closing`, paired `closing_sweep_out`/`closing_sweep_in`, `savings_sweep`) posted in the closing month so `Current Closing === Next Month Opening` with idempotent Re-close and stale-close detection, and bucket drill-down sub-tabs (`Ledger` with `This Month` | `All Time` + open-month `Pending Closing` preview, and `Transactions`; standalone/Buffer buckets show `Ledger` directly).
- **Sharing & Global Data Export:** Full `owner`/`editor`/`viewer` enforcement in UI and `firestore.rules`; wire Expenses module data (including `allocationBuckets`, `allocationEntries`, and `monthlySnapshots` in JSON export) into `src/core/export/` and activate **Settings → Data Export** (JSON/CSV via native share sheet).

### Out of Scope

- Cloud Functions, server-side `monthlySummaries` aggregation, or Android Room DB.
- Syncing raw SMS text or pending unapproved SMS drafts to Firestore.
- Recurring/scheduled transactions, subscriptions, investment/loan tracking, or multi-currency conversion.
- Drag-to-reorder categories, credit card billing-cycle dates / due-date reminders, paired two-leg manual transfer auto-creation, CSV/PDF bank statement auto-import, multi-month Net Worth / Allocation growth trend charts, receipt photo uploads, AI/Gemini categorization fallback (`BOW-05`), and weekly/yearly budget periods.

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
| `Expense` | `entryMethod` | `enum` | `'manual' \| 'sms_auto' \| 'sms_paste' \| 'email_auto'` |
| `Expense` | `smsMessageHash` | `string \| null` | Optional SHA-256 hex digest of normalized SMS/email snippet for duplicate detection |
| `Expense` | `transactionRef` | `string \| null` | Optional 12-digit UTR/RRN/IMPS/NEFT reference (`<= 64` chars) for cross-channel dedupe |
| `ExpenseCategory` | `name` | `string` | `1..40` chars |
| `ExpenseCategory` | `kind` | `enum` | `'expense' \| 'income'` |
| `ExpenseCategory` | `icon` | `string` | Curated `lucide-react-native` icon key |
| `ExpenseCategory` | `colorToken` | `string` | Curated semantic/chart palette key (never arbitrary raw hex in UI) |
| `ExpenseCategory` | `isActive` | `boolean` | Soft-disable instead of hard-deleting used categories |
| `PaymentSource` | `friendlyName` | `string` | `1..50` chars (e.g., `HDFC Regalia`) |
| `PaymentSource` | `institutionName` | `string \| null` | Optional bank/issuer name (`<= 50` chars) |
| `PaymentSource` | `sourceType` | `enum` | `'credit_card' \| 'debit_card' \| 'bank_account' \| 'upi' \| 'cash' \| 'other'` |
| `PaymentSource` | `lastFourDigits` | `string \| null` | Optional `^\d{4}$` (never full card number, CVV, or PIN) |
| `PaymentSource` | `creditLimitPaise` | `int \| null` | Optional positive integer paise (`> 0`) for Credit Card Available-to-Swipe (`BOW-14`) |
| `PaymentSource` | `isActive` | `boolean` | Soft-disable when closed/replaced |
| `AllocationBucket` | `name` | `string` | Virtual sinking-fund bucket name (`1..40` chars, `BOW-14`) |
| `AllocationBucket` | `kind` | `enum` | `'category' \| 'investment' \| 'standalone'` |
| `AllocationBucket` | `linkedCategoryId` | `string \| null` | Target expense category ID when `kind === 'category'` (unique across active buckets) |
| `AllocationBucket` | `defaultMonthlyAllocationPaise` | `int \| null` | Optional default monthly allocation (`>= 0` integer paise) |
| `AllocationBucket` | `icon` | `string` | Curated `lucide-react-native` icon key |
| `AllocationBucket` | `colorToken` | `string` | Curated semantic/chart palette key |
| `AllocationBucket` | `monthEndPolicy` | `enum` *(optional)* | `'rollover' \| 'sweep_to_buffer'` (default `'rollover'`; standalone/Buffer stays `'rollover'`, `BOW-15`) |
| `AllocationBucket` | `isActive` | `boolean` | Soft-disable instead of hard-deleting historical buckets |
| `AllocationBucket` | `sortOrder` | `int` | Display order (`>= 0`) |
| `AllocationEntry` | `bucketId` | `string` | Target virtual `AllocationBucket` ID (`BOW-15`, strictly isolated from real-money `expenses`) |
| `AllocationEntry` | `monthKey` | `string` | Accounting month key (`YYYY-MM`; closing entries post in the closing month) |
| `AllocationEntry` | `entryDate` | `string` | Local calendar date (`YYYY-MM-DD`) |
| `AllocationEntry` | `entryKind` | `enum` | `'transfer_out' \| 'transfer_in' \| 'adjustment' \| 'monthly_closing' \| 'closing_sweep_out' \| 'closing_sweep_in' \| 'savings_sweep'` |
| `AllocationEntry` | `amountPaise` | `int` | Signed/positive integer paise depending on `entryKind` (negative balances allowed) |
| `AllocationEntry` | `transferGroupId` | `string \| null` | Optional shared ID pairing both legs of a transfer or closing sweep |
| `AllocationEntry` | `counterpartyBucketId` | `string \| null` | Optional paired bucket ID for transfers and closing sweeps |
| `AllocationEntry` | `note` | `string \| null` | Optional description/reason (`<= 240` chars) |
| `MonthlyBalanceSnapshot` | `id` | `string` | `YYYY-MM` month key (`id === monthKey`, `BOW-14`) |
| `MonthlyBalanceSnapshot` | `accountOpeningsPaise` | `Record<string, int>` | Map of `paymentSourceId -> signed integer paise` (CC due stored negative) |
| `MonthlyBalanceSnapshot` | `allocationOpeningsPaise` | `Record<string, int>` | Map of `allocationBucketId -> signed integer paise` |
| `MonthlyBalanceSnapshot` | `allocationContributionOverridesPaise` | `Record<string, int>` | Per-month non-negative contribution overrides (`bucketId -> int >= 0`) |
| `MonthlyBalanceSnapshot` | `allocationAdjustmentsPaise` | `Record<string, int>` | Per-month manual `+/−` signed adjustments (`bucketId -> int`) |
| `MonthlyBalanceSnapshot` | `closedAt` | `string \| null` | Optional UTC ISO timestamp stamped on Close Month carry-forward |
| `MonthlyBalanceSnapshot` | `closedByUid` | `string \| null` | Auth UID of member who closed the month |
| `MerchantAlias` | `alias` | `string` | User shorthand (`1..50` chars, e.g., `BB`) |
| `MerchantAlias` | `normalizedAlias` | `string` | Lowercase trimmed key (`id` / lookup key, e.g., `bb`) |
| `MerchantAlias` | `merchantName` | `string` | Canonical merchant name (`1..60` chars, e.g., `BigBasket`) |
| `MerchantAlias` | `categoryId` | `string` | Target category ID |
| `MerchantAlias` | `usageCount` | `int` | `>= 1`, incremented on confirmed match |
| `BudgetConfig` | `monthlyLimitPaise` | `int \| null` | Overall monthly limit (`> 0` or `null` when unset) |
| `BudgetConfig` | `warningThresholdPct` | `int` | `50..99` (default `80`) |
| `BudgetConfig` | `categoryLimits` | `Record<string, int>` | Map of `categoryId -> positive integer paise` |
| `EmailIngestConfig` | `tokenHash` | `string` | 64-char SHA-256 hex digest of member ingest secret (`users/{uid}/emailIngestConfig/default`) |
| `EmailIngestConfig` | `targetSpaceOwnerUid` | `string` | Target Expense Space owner UID (`owner` or granted `viewer`/`editor`) |
| `EmailIngestConfig` | `gmailLabel` | `string` | Gmail label queried by Apps Script (default `'Transactions'`) |
| `EmailIngestConfig` | `isEnabled` | `boolean` | Enables/disables Apps Script ingestion for this member |
| `EmailIngestConfig` | `lastSyncedAt` | `string \| null` | Optional UTC ISO timestamp of last Cloud Run ingest call |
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

  // Virtual Allocations, Stateful Ledger & Monthly Balance Snapshots (BOW-14, BOW-15)
  listAllocationBuckets(spaceOwnerUid: string): Promise<AllocationBucket[]>;
  upsertAllocationBucket(spaceOwnerUid: string, bucket: AllocationBucket): Promise<AllocationBucket>;
  listAllocationEntries(spaceOwnerUid: string): Promise<AllocationEntry[]>;
  upsertAllocationEntry(spaceOwnerUid: string, entry: AllocationEntry): Promise<AllocationEntry>;
  removeAllocationEntry(spaceOwnerUid: string, id: string, updatedAt: string): Promise<void>;
  saveAllocationTransferPair(
    spaceOwnerUid: string,
    outEntry: AllocationEntry,
    inEntry: AllocationEntry,
  ): Promise<{ out: AllocationEntry; in: AllocationEntry }>;
  removeAllocationTransferPair(
    spaceOwnerUid: string,
    transferGroupId: string,
    entryIds: readonly string[],
    updatedAt: string,
  ): Promise<void>;
  getMonthlySnapshot(spaceOwnerUid: string, monthKey: string): Promise<MonthlyBalanceSnapshot | null>;
  listMonthlySnapshots(spaceOwnerUid: string): Promise<MonthlyBalanceSnapshot[]>;
  saveMonthlySnapshot(spaceOwnerUid: string, snapshot: MonthlyBalanceSnapshot): Promise<MonthlyBalanceSnapshot>;
  closeMonthAndCarryForward(
    spaceOwnerUid: string,
    currentMonthSnapshot: MonthlyBalanceSnapshot,
    nextMonthSnapshot: MonthlyBalanceSnapshot,
    closingEntries?: readonly AllocationEntry[],
    obsoleteEntryIds?: readonly string[],
  ): Promise<{ current: MonthlyBalanceSnapshot; next: MonthlyBalanceSnapshot }>;
}
```

## Screens & UX States

All screens handle Loading (`CardSkeleton`), Empty (`EmptyState`), Error/Offline (`ErrorBanner` with Retry), and destructive confirmation (`ConfirmDialog`), strictly using semantic tokens and hiding write actions when `ModulePermission === 'viewer'`.

| Screen | Route | Purpose | Primary Action | Empty State Copy |
| :----- | :---- | :------ | :------------- | :--------------- |
| **Home (Dashboard)** | `/(tabs)/index` | Monthly budget ring, Expenses/Income/Savings KPIs, category budget bars, pending SMS banner, latest 5 transactions | Floating `+ Add Expense` button; top-bar sliders icon → Expense Settings | *"No expenses recorded for [Month]. Tap + Add Expense or scan SMS to get started."* |
| **Transactions** | `/(tabs)/transactions` | Searchable, filterable, date-grouped transaction ledger | Tap `+ Add Expense` or tap row to edit/delete | *"No matching transactions. Adjust your filters or add a new entry."* |
| **Insights** | `/(tabs)/insights` | `Accounts` (Account Statement ledger + `Spend Only` toggle + Opening Balances), `Categories` (Budget vs Actual rollover + 2-level drill-down), and `Allocations` (Virtual sinking-fund buckets + Month-End Balance Sheet Reconciliation + Close Month carry-forward) | Switch month, open account statement, edit openings, or close month | *"Add transactions or configure accounts/allocations for [Month] to reconcile."* |
| **Add / Edit Transaction** | `/expenses/entry` | Fast 3-mode entry (`Manual` \| `Paste SMS` \| `From SMS` review queue) and editing existing entries | `Save Expense` / `Approve & Save` | `From SMS`: *"No pending SMS drafts. Tap Scan Now to check recent bank messages."* |
| **Expense Settings** | `/expenses/settings` | Hub linking Categories, Payment Sources, Budgets & Limits, and SMS & Aliases *(owner/editor only)* | Navigate to sub-config screens | N/A (grouped hub) |
| **Categories Config** | `/expenses/categories` | Manage default & custom expense/income categories | `+ Add Category` / toggle active | Built-in defaults always present |
| **Payment Sources Config** | `/expenses/payment-sources` | Configure credit cards (incl. optional `Credit Limit`), debit cards, bank accounts (last-4 matching) | `+ Add Payment Source` | *"Add your credit or debit cards (last 4 digits only) for automatic SMS matching."* |
| **Budgets Config** | `/expenses/budgets` | Set overall monthly limit, per-category limits, and warning threshold % | `Save Budgets` | *"No monthly budget set yet. Enter a limit to track progress on Home."* |
| **SMS & Aliases Config** | `/expenses/sms-settings` | Choose SMS scan mode (`Off` \| `Manual` \| `On app open`), manage `READ_SMS` permission, view/delete learned merchant aliases | Toggle scan mode / delete alias | *"No learned aliases yet. Confirm a shorthand while adding an expense to save one."* |
| **Email Detection** | `/expenses/email-settings` | Configure target Expense Space & Gmail label, generate/rotate/revoke Apps Script sync key, copy pre-filled script, view sync health | `Generate Sync Key` / `Copy Apps Script` | *"Generate a sync key to forward labeled bank alert emails into your In Review queue."* |
| **Global Data Export** | `/settings` → export sheet | Export Expense Tracker data (JSON or CSV) via native share sheet | `Export JSON` / `Export CSV` | *"No expense records to export yet."* |

## Security & Data

- **Firestore path(s):**
  - `users/{ownerUid}/expenses/{docId}`
  - `users/{ownerUid}/smsDrafts/{smsMessageHash}` (ephemeral shared In Review queue, hard-deleted on Approve/Dismiss per `ADR-0006`)
  - `users/{ownerUid}/expenseCategories/{docId}`
  - `users/{ownerUid}/paymentSources/{docId}`
  - `users/{ownerUid}/merchantAliases/{docId}`
  - `users/{ownerUid}/expenseConfig/{docId}` (`budgets` and `dismissedSms` 500-hash ring buffer)
  - `users/{ownerUid}/allocationBuckets/{docId}` (virtual sinking-fund buckets with optional `monthEndPolicy`, `BOW-14`, `BOW-15`)
  - `users/{ownerUid}/allocationEntries/{docId}` (stateful virtual allocation ledger: paired transfers, manual adjustments, and deterministic month-end closing/sweep entries, `BOW-15`)
  - `users/{ownerUid}/monthlySnapshots/{YYYY-MM}` (per-month opening/override/adjustment & close snapshots, `BOW-14`)
  - `users/{uid}/emailIngestConfig/default` (self-only hashed Apps Script sync key + target space + Gmail label)
- **Sharing & Permissions:** Shareable via `users/{ownerUid}/moduleGrants/{granteeUid}.modules.expenses` (`viewer` / `editor`) plus tenant owner (`isTenantOwner(targetOwnerUid)`). Uninvited/non-granted users are denied by default.
- **Rule validations:**
  - `expenses`: `validBaseEntityCreate`/`Update` + `amountPaise is int && amountPaise > 0`, valid `type` enum, non-empty `categoryId` & `categoryName`, `transactionDate` matches `YYYY-MM-DD`, valid `sourceType` (including `'planned'`) & `entryMethod` (including `'email_auto'`), optional `cardLastFour` is null or 4 digits, optional `transactionRef` ≤ 64 chars, optional `sourceSms` ≤ 600 chars, immutable `id`/`createdByUid`/`createdAt`.
  - `smsDrafts`: `read` & `create` (with `createdByUid == auth.uid`) allowed for `hasModuleRead` so Viewers can opt in to scan bank SMS or ingest emails; `update` restricted to `hasModuleWrite` or own `createdByUid`; `delete` restricted strictly to `hasModuleWrite` (Owner & Editor).
  - `emailIngestConfig/default`: strict self-only CRUD (`isTenantOwner(targetOwnerUid)`), validating 64-char hex `tokenHash`, `gmailLabel` bounds, and `targetSpaceOwnerUid` access.
  - `expenseCategories`, `paymentSources` (with optional `smsMatchPatterns` list ≤ 10 and optional positive integer `creditLimitPaise`), `merchantAliases`, `expenseConfig` (`budgets` & `dismissedSms` ≤ 500 hashes), `allocationBuckets` (with optional `monthEndPolicy` in `['rollover', 'sweep_to_buffer']`), `allocationEntries` (valid `entryKind`, `YYYY-MM` `monthKey`, `YYYY-MM-DD` `entryDate`, integer `amountPaise`, bounded `note` ≤ 240 chars, optional paired `transferGroupId`/`counterpartyBucketId`, immutable `id`/`createdByUid`/`createdAt`), and `monthlySnapshots` (`YYYY-MM` doc ID, bounded integer paise maps, immutable `id`/`createdByUid`/`createdAt`): `hasModuleRead` / `hasModuleWrite` + field length/type bounds.
- **Export:** `src/core/export/` aggregates `expenses`, `expenseCategories`, `paymentSources`, `merchantAliases`, `budgets`, `allocationBuckets`, `allocationEntries`, and `monthlySnapshots` for the active `spaceOwnerUid` into downloadable/shareable JSON (full fidelity) and CSV (transactions ledger with `en-IN` formatted rupees + raw paise).

## Acceptance Criteria

- [x] Manual entry creates, edits, and soft-deletes Expense, Income, Transfer, and Refund entries in integer paise with optimistic offline-first updates
- [x] Live merchant alias recognition suggests category while typing Notes/Merchant and prompts once to save new aliases (including raw SMS counterparty → clean note) to `merchantAliases`
- [x] Modular 7-stage Indian bank/UPI/card SMS parser + 3-tier transfer detector accurately extracts amount, type, counterparty, payment source (`lastFourDigits` + `smsMatchPatterns`, falling back to `Other`), and `From → To` transfers across HDFC/ICICI/SBI/IDBI/UPI/NEFT/IMPS formats
- [x] Auto-SMS scan respects `Off` | `Manual` | `On App Open`, filters OTPs/promos locally, syncs parsed drafts into the shared ephemeral `smsDrafts` queue (`ADR-0006`), and hard-deletes drafts atomically on Approve or Dismiss
- [x] Home dashboard renders SVG monthly budget ring, rounded KPI strip, category budget bars, and recent 5 transactions; Insights renders Overview donut + 5-month trend, 2-level Categories drill-down, and Trends tabs
- [x] Read-only (`viewer`) views shared module settings & In Review read-only and may opt in to scan bank SMS into `smsDrafts`, while all write/approve/delete controls are hidden and denied server-side; `editor` allows full write/approve/dismiss with `createdByUid` attribution
- [x] Shared repository contract test suite passes for `ExpensesRepository` (including atomic `approveSmsDraft` & `dismissSmsDraft`)
- [x] Firestore rules emulator tests cover owner, editor, viewer (including viewer scan-only `smsDrafts` rules), non-granted/uninvited deny, and invalid payload deny across all expense collections
- [x] Global **Settings → Data Export** exports valid JSON and CSV of Expense Tracker data
- [x] `pnpm verify` and `pnpm --filter mobile test:rules` pass cleanly with zero secrets in `git status`
- [x] Verified end-to-end on a physical Android device (real Indian bank SMS scanning, transfer detection, swipe review queue, dark & light themes)

## Open Questions

- None — ready for approval to begin BOW-02 Phase 1.
