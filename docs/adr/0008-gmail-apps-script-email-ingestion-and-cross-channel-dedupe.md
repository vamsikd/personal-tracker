# ADR-0008: Gmail Apps Script Email Ingestion & Cross-Channel Deduplication

- **Status:** Accepted
- **Date:** 2026-12-17
- **Scope:** Repo-wide
- **Related BoW:** [Master Book of Work](../book-of-work.md) (`BOW-13`)
- **Supersedes / Superseded By:** Amends [ADR-0006](0006-shared-firestore-sms-review-queue.md) and [ADR-0007](0007-background-sms-sync-and-generic-notification-service.md)

## Context

Starting around January 2027, Indian banks are discontinuing SMS alerts for transactions below ₹500. Relying on Android SMS capture alone (`BOW-02`, `BOW-09`, `BOW-11`) creates a blind spot for everyday sub-₹500 UPI, card, and bank transactions—and leaves iOS or offline phones without automatic draft ingestion.

At the same time, pulling bank alert emails directly from Gmail introduces two major constraints on a strict **₹0/month infrastructure budget**:
1. **Google OAuth `gmail.readonly` restriction:** Gmail read scopes are classified as **Restricted**. Keeping a GCP OAuth app in free **Testing** mode hard-expires refresh tokens every **7 days** (breaking unattended background sync for the owner and every family member), while moving to **Production** requires an annual third-party CASA Tier 2 security audit ($500–$15,000/year).
2. **Cross-channel duplication for >= ₹500 transactions:** Transactions at or above ₹500 will continue to generate **both** an SMS and an Email with completely different wording and formatting, so body-hash deduplication (`smsMessageHash`) alone would create duplicate drafts in the shared **In Review** queue.

We need an unattended, ₹0 email ingestion architecture that works across family Gmail accounts, preserves strict mailbox privacy and least-privilege space isolation, requires zero native Android rebuilds (`Native Footprint: None`), and stays within GCP Project B's Always Free Cloud Run and 0.5 GB Artifact Registry limits.

## Decision

Adopt a **Label-Filtered Gmail Apps Script -> Co-Hosted `.NET 10` Cloud Run -> Shared Firestore Review Queue** pipeline with **symmetric 2-tier cross-channel deduplication**:

1. **Thin Label-Filtered Gmail Apps Script (Zero OAuth App / Zero 7-Day Expiry):**
   - Each participating family member (`owner`, `editor`, or opt-in `viewer`) runs a ~45-line Google Apps Script under their own Google account on a 5-minute time-driven trigger, querying only a configurable Gmail label (`label:<Label> -label:<Label>/Synced newer_than:2d`, default `Transactions`).
   - Empty runs exit inside Apps Script with zero Cloud Run invocations. Non-transactional emails outside the Gmail filter never leave the user's mailbox.
   - All HTML sanitization, OTP/promo filtering, bank parsing, deduplication, and Firestore staging live in Git-tracked, unit-tested `.NET 10` and TypeScript code—never inside per-user Apps Scripts.

2. **Co-Hosted `EmailIngestion` Vertical Slice in Existing Cloud Run Service (`apps/services/notification-service`):**
   - Add an isolated Clean Architecture `EmailIngestion` vertical slice exposing `POST /api/v1/ingest/email` inside the existing `.NET 10` Cloud Run container (`BOW-12`, [ADR-0007](0007-background-sms-sync-and-generic-notification-service.md)).
   - Co-hosting keeps total container storage well below the **0.5 GB Artifact Registry** Always Free cap, eliminates a second cold start and CD pipeline, and invokes the existing FCM notification handler in-process (zero self-HTTP roundtrip).

3. **Self-Service Per-Member Hashed Ingest Keys (`<uid>.<secret>`):**
   - Members generate, rotate, or revoke their personal ingest key inside **Expense Settings -> Email Detection** (`/expenses/email-settings`).
   - The mobile client persists only `SHA-256(secret)` alongside `targetSpaceOwnerUid`, `gmailLabel`, `isEnabled`, and sync status metadata in `users/{uid}/emailIngestConfig/default` (strict self-only CRUD in `firestore.rules`). The plaintext `<uid>.<secret>` token is displayed once with a 1-tap pre-filled Apps Script copy button and never stored in Firestore, `AsyncStorage`, Git, or logs.
   - `POST /api/v1/ingest/email` performs an O(1) Firestore lookup of `users/{uid}/emailIngestConfig/default`, verifies `secret` via constant-time comparison (`CryptographicOperations.FixedTimeEquals`), and re-verifies active membership (`OWNER_UID` or `members/{uid}.status == "active"`) plus read access (`owner` or `moduleGrants`) on `targetSpaceOwnerUid` before writing (`401` on invalid/revoked key, `403` on revoked membership or share grant).

4. **Shared Staging Queue (`entryMethod: 'email_auto'`) & Symmetric 2-Tier Cross-Channel Deduplication:**
   - Extend `ENTRY_METHODS` with `'email_auto'` and add optional `transactionRef` (12-digit UPI UTR / RRN / IMPS / NEFT reference, `<= 64` chars) on `BaseTransaction`, `SmsDraft`, and `ParsedSmsTransaction`.
   - Both the `.NET` email ingestion pipeline and TypeScript `localSmsQueueRepository.scanDeviceInbox` enforce symmetric 2-tier cross-channel deduplication against `dismissedSms`, pending `smsDrafts`, and recent `expenses`:
     - **Tier 1 (Exact Reference):** Match `smsMessageHash` or extracted `transactionRef` (including extracting UTR/RRN on the fly from `sourceSms` on Kotlin-written `BOW-11` drafts).
     - **Tier 2 (Tight Fuzzy Window):** Match `(amountPaise + type + accountSuffix/cardLastFour + timestamp within ±30 minutes)`.
   - Accepted email drafts are written to `users/{spaceOwnerUid}/smsDrafts/{hash}` (`<= 600`-char cleaned transactional snippet), enriched automatically on app open via existing TS `reconcileSmsDraft()` and Tier-2 transfer pairing, and trigger an in-process FCM push to space `owner`/`editor` members (including the sender, since email ingestion produces no local OS notification).

## Alternatives Considered

### Option A: Direct OAuth `gmail.readonly` Polling (Mobile App or `.NET` Backend)
- **Pros:** Zero user setup in `script.google.com`; unified Google Sign-In experience.
- **Cons / Why Rejected:** Google classifies `gmail.readonly` as a Restricted Scope. In free Testing mode, refresh tokens expire every 7 days and break background sync for all family members; Production verification requires an annual CASA Tier 2 audit, violating the ₹0 budget.

### Option B: `.NET` IMAP Polling Using Gmail App Passwords
- **Pros:** No OAuth restricted-scope review or Apps Script setup.
- **Cons / Why Rejected:** App Passwords grant full read/write access to the user's entire mailbox (including OTPs, password resets, and personal emails), require storing sensitive credentials in Secret Manager per user, and force continuous scheduled Cloud Run polling even when no bank emails arrived.

### Option C: Android `NotificationListenerService` (UPI / Bank App Notifications) as Primary Reader
- **Pros:** 100% on-device without Gmail configuration.
- **Cons / Why Rejected:** OS notifications are ephemeral (lost if swiped away, in Do Not Disturb, or when offline), Gmail notifications truncate email bodies, and UPI app pushes frequently omit bank account last-4 digits. Logged under Epic `#9` (`#84`) purely as a future optional fallback if any bank skips `< ₹500` emails.

### Option D: Separate Standalone Cloud Run Service (`apps/services/email-ingestion-service`)
- **Pros:** Strict process separation between notification delivery and email ingestion.
- **Cons / Why Rejected:** Doubles Artifact Registry image footprint (risking the 0.5 GB Always Free limit), adds an extra Cloud Run service cold start and deploy pipeline, and requires service-to-service HTTP auth to trigger FCM pushes instead of an in-process call.

## Consequences

### Positive
- Captures `< ₹500` bank/UPI/card transactions reliably on a ₹0 budget without 7-day OAuth token expiration or native APK rebuilds (`Native Footprint: None`).
- Works independently of whether a member's phone is online, on Android, or on iOS.
- Cross-channel deduplication prevents duplicate In Review drafts when both SMS and Email arrive for `>= ₹500` transactions regardless of which channel arrives first.
- Co-hosting inside `apps/services/notification-service` keeps GCP Project B cleanly within Always Free limits.

### Negative / Trade-offs
- Requires a one-time ~3-minute Gmail filter + Google Apps Script trigger setup per participating family member (mitigated by 1-tap copy of a pre-filled script and setup runbook).
- Users must lower NetBanking email alert thresholds (e.g., HDFC `InstaAlerts`, ICICI Savings/UPI alerts) to ₹1 so sub-₹500 UPI debits/credits generate emails alongside Credit Card alerts.
- Clean transactional email snippets (`<= 600` chars) transit GCP Project B Cloud Run in memory and persist on pending `smsDrafts` (matching existing `SmsDraft.sourceSms` behavior).

### Guardrails & Follow-ups
- Enforce `emailIngestConfig/default` self-only CRUD, 64-char hex `tokenHash` validation, and `email_auto` / `transactionRef` bounds in `apps/mobile/firestore.rules` with emulator unit tests.
- Share anonymized golden parity test vectors between TypeScript (`apps/mobile`) and `.NET` (`apps/services/notification-service`) so parser and UTR extraction stay deterministic.
- Never log raw email bodies, ingest tokens, personal email addresses, or card/account digits in Cloud Run or mobile logs.
- Keep [01-security-model.md](../arch/01-security-model.md) §5 and [02-expenses.md](../../apps/mobile/docs/specs/02-expenses.md) synchronized with this ADR.
