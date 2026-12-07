# ADR-0006: Shared Firestore SMS Review Queue (Invite-Queue Lifecycle)

- **Status:** Accepted
- **Date:** 2026-12-07
- **Scope:** apps/mobile
- **Related BoW:** [02-expenses.md](../../apps/mobile/docs/bow/02-expenses.md)
- **Supersedes / Superseded By:** Amends [ADR-0005](0005-on-device-sms-module-and-native-capabilities.md) (on-device draft storage guardrail)

## Context

In `BOW-02`, the Expense Tracker's SMS **In Review** queue was initially stored strictly in each phone's local `AsyncStorage` (`personal-tracker.expenses.smsQueue.v1.{uid}`). Live testing of the family sharing workflow revealed a critical gap:

1. **Multi-phone family review gap:** In a shared family Expense Space (`users/{spaceOwnerUid}/...`), one member (e.g., a spouse with `viewer` or `editor` access) receives bank SMS for their own cards/accounts on their phone, while the space owner typically reconciles, categorizes, and approves family transactions on another phone. With local-only queues, pending SMS drafts never appear across devices until each person approves them locally.
2. **Cross-device self-transfer pairing gap:** Tier-2 cross-SMS transfer detection cannot pair an outgoing bank SMS on Phone A with the incoming bank SMS on Phone B unless both pending drafts live in the same shared queue.
3. **Device-loss / reinstall fragility:** Reinstalling the app or switching phones wipes local `AsyncStorage` drafts and `handledHashes`, causing deleted SMS messages to reappear.

We must solve multi-device family review while preserving our **₹0 Firebase Spark budget** and keeping OTPs, promotional messages, and non-financial SMS strictly off the cloud.

## Decision

Move parsed pending SMS drafts from device-local `AsyncStorage` to a **space-scoped Firestore staging queue** that follows the same ephemeral delete-on-action lifecycle as `/invites`:

1. **100% On-Device Filtering & Parsing (Unchanged):**
   - Android `READ_SMS` scanning, OTP/promo/due-reminder filtering (`isTransactionalSms`), and transaction parsing still execute strictly locally on each phone. Non-transactional texts and OTPs never leave the device.
   - Per-device scan preferences (`scanMode`: `'off' | 'manual' | 'on_open'`, `lastScannedAtMs`) remain local in `AsyncStorage` (off/manual by default, explicit per-device opt-in).
2. **Staging Collection Mirroring `Expense` (`users/{spaceOwnerUid}/smsDrafts/{smsMessageHash}`):**
   - Each parsed transactional SMS draft is stored under deterministic document ID `smsMessageHash` (SHA-256 of normalized SMS), providing automatic cross-device idempotency even if two phones receive alerts for a joint/add-on card.
   - The document schema mirrors `Expense` (`amountPaise`, `type`, `categoryId`, `categoryName`, `merchant`, `transactionDate`, `paymentSourceId`, `paymentSourceName`, `sourceType`, `cardLastFour`, `smsMessageHash`, `sourceSms`) plus minimal review metadata (`sender`, `receivedAt`, `rawCounterparty`, `accountSuffix`, `transferDirectionLabel`).
3. **Ephemeral Invite-Queue Lifecycle (0 Docs When Cleared):**
   - **On Approve:** Atomic Firestore `writeBatch` creates `users/{spaceOwnerUid}/expenses/{id}` (which preserves `smsMessageHash` for future duplicate suppression) and **hard-deletes** `users/{spaceOwnerUid}/smsDrafts/{smsMessageHash}`.
   - **On Dismiss (Swipe Left):** Atomic Firestore `writeBatch` appends `smsMessageHash` to a single bounded ring-buffer document `users/{spaceOwnerUid}/expenseConfig/dismissedSms` (max 500 opaque hashes, zero SMS text retained) and **hard-deletes** `users/{spaceOwnerUid}/smsDrafts/{smsMessageHash}` so neither phone re-imports the deleted SMS on future 7-day scans.
4. **Least-Privilege Family Role Rules (`firestore.rules`):**
   - **Owner & Editor (`hasModuleWrite`):** Read, create, update, approve (create `expenses` + delete `smsDrafts`), and dismiss (update `expenseConfig/dismissedSms` + delete `smsDrafts`).
   - **Viewer (`hasModuleRead`):** Opt-in SMS scanning **allowed** so a read-only family member's phone can submit parsed drafts into the shared In Review queue (`create` with `createdByUid == request.auth.uid`, and `update` restricted solely to their own `createdByUid` drafts on re-scan). Viewers are **hard-denied** from deleting drafts, dismissing drafts, or writing to `expenses`, `categories`, `paymentSources`, `merchantAliases`, or `budgets`.
   - **Non-members / Revoked members:** Hard-denied on all paths.

## Alternatives Considered

### Option A: Keep Pending Drafts Strictly in Local `AsyncStorage`
- **Pros:** Zero Firestore reads/writes for pending drafts; no rules changes.
- **Cons / Why Rejected:** Breaks the primary family sharing workflow (one phone cannot see or approve another family member's pending bank SMS), prevents cross-phone transfer pairing, and loses handled-hash history on app reinstall.

### Option B: Store Pending Drafts Directly in `users/{uid}/expenses` with `reviewStatus: 'pending' | 'approved'`
- **Pros:** Single collection; approving is a status flip instead of create + delete.
- **Cons / Why Rejected:** Mixes unapproved/unverified SMS drafts into the canonical `expenses` ledger (forcing every analytics query, export, budget alert, and existing document migration to filter by `reviewStatus`), and would require relaxing `expenses` write rules for `viewer` members—violating least privilege on confirmed financial records.

### Option C: Retain Dismissed Drafts Forever as `status: 'dismissed'` Documents in `smsDrafts`
- **Pros:** No separate `expenseConfig/dismissedSms` document needed.
- **Cons / Why Rejected:** Causes unbounded document growth in `smsDrafts` over years and increases query read counts when listing pending drafts. Hard-deleting dismissed drafts and keeping a single 500-hash ring-buffer doc costs 1 read per scan and keeps `smsDrafts` completely empty when In Review is cleared.

## Consequences

### Positive
- All authorized devices in a shared Expense Space see the exact same **In Review** queue in sync; approving or deleting a draft removes it across all phones immediately.
- Read-only family members (`viewer`) can opt in to scan bank SMS from their phone into the shared review queue without gaining write/edit/delete access to confirmed expenses or settings.
- Tier-2 transfer pairing now automatically pairs self-transfers across two family members' phones within the same space.
- Remains strictly **₹0** on Firebase Spark (~10–20 family SMS/day ≈ 30–50 writes/day, < 0.25% of the 20,000 daily write quota).

### Negative / Trade-offs
- Parsed transactional bank SMS snippets (`sourceSms`, max 600 chars) are stored in Firestore for pending drafts (matching the existing `Expense.sourceSms` field on approved expenses) rather than remaining purely local.
- The `dismissedSms` ring buffer holds up to 500 opaque hashes (~32 KB max, well within Firestore's 1 MiB doc limit); dismissed SMS older than the 7-day inbox scan window will never re-enter even after rotating out of the 500-hash buffer.

### Guardrails & Follow-ups
- OTPs, promotional offers, credit card due reminders, and non-transactional SMS MUST continue to be discarded locally by `isTransactionalSms` before any Firestore write.
- Enforce viewer least-privilege boundaries (`create` own drafts + `update` own drafts only; `delete` and `expenses` writes denied) via automated `@firebase/rules-unit-testing` emulator tests in `apps/mobile/tests/rules/firestore.rules.test.ts`.
- Keep `docs/arch/01-security-model.md` §5 synchronized with this ADR.
