# Security Model

This repository is **public** while hosting a **private, invite-only personal & family application**. Every architectural and operational decision must enforce zero secret exposure, invite-only onboarding with per-module `viewer`/`editor` authorization, and zero accidental cloud billing.

## 1. Public Repository Hygiene

- **Never commit secrets or personal identifiers:** `.env`, `.env.*` (except `.env.example`), `google-services.json`, `GoogleService-Info.plist`, `*.keystore`, `*.jks`, `*service-account*.json`, `*firebase-adminsdk*.json`, and personal email addresses are strictly prohibited in tracked files.
- **Automated secret scanning:** `gitleaks` runs as a `lefthook` pre-commit hook and in GitHub Actions CI (via `pnpm verify`); GitHub secret scanning + push protection are enabled on the repository.
- **Pre-commit verification:** Run `git status` before finishing every phase to ensure no untracked or staged sensitive files sit outside `.gitignore`.
- **Commit metadata is public:** Author commits with a GitHub `noreply` email (`<id>+<username>@users.noreply.github.com`) and enable *Block command line pushes that expose my email*. Personal emails in commit history are as public as tracked files.
- **Public Firebase config is not a secret:** The Firebase API key / app id bundled into the APK are identifiers; protection comes from Auth + security rules, not from hiding them.
- **Example templates only:** Commit `.env.example` with empty or placeholder values to document required environment keys.

## 2. Phase 1 Authentication, Invite Gate & Module Sharing (Firebase Spark)

```mermaid
sequenceDiagram
  participant User as "User (Personal Gmail)"
  participant App as "Android App (apps/mobile)"
  participant Auth as "Firebase Auth"
  participant FS as "Cloud Firestore + Rules"

  User->>App: Sign in with Google
  App->>Auth: Authenticate (email_verified == true)
  Auth-->>App: Firebase User (uid, email)
  App->>FS: Read members/{uid}
  alt Already onboarded
    FS-->>App: Active member (own users/{uid}/* + accepted shares)
  else First login
    App->>FS: Read invites/{emailLower} (self-only rule)
    alt Invite exists
      App->>FS: Atomic batch: create members/{uid} + delete invites/{emailLower}
      FS-->>App: Active member (own independent users/{uid}/* workspace)
    else No invite
      FS-->>App: Not found (all other paths hard-denied)
      App-->>User: Show "Reach out to get onboarded first"
    end
  end
```

- **Identity Provider:** Google Sign-In via Firebase Authentication (`email_verified == true` required by rules).
- **Super-Admin Pin (`OWNER_UID`) & Zero PII in Git:** Only the opaque `OWNER_UID` is pinned in tracked `firestore.rules`. Invited Gmail addresses are stored **only inside Firestore documents at runtime** (`invites/{emailLower}`), never in tracked rules or source files.
- **Super-Admin One-Time Invite Gate (`/invites/{emailLower}`):** Only `OWNER_UID` can create, list, or delete app invites (**Settings → Invites & Members**, hidden from non-admin users). Uninvited Google accounts can read only their own `invites/{emailLower}` check (which does not exist) and are **hard-denied** from all other collections. On first sign-in, the invited user atomically creates `members/{uid}` and deletes `invites/{emailLower}` (enforced by `existsAfter` in rules).
- **Independent Personal Space by Default:** Every active member (`members/{uid}.status == 'active'`) automatically owns their own isolated data paths under `users/{uid}/<collection>/{id}` and manages their own `users/{uid}/moduleGrants/*`.
- **Peer-to-Peer Opt-In Module Sharing (`/shareInvites/{shareId}` → `users/{ownerUid}/moduleGrants/{granteeUid}`):**
  - Any active member can offer to share one of their modules (`viewer` or `editor`) via **Settings → Module Sharing** by creating a `/shareInvites/{fromUid}__{moduleKey}__{toEmailLower}` document—without needing read access to `/members`.
  - Recipients read only incoming offers addressed to their own verified email (`toEmailLower == callerEmailLower()`). Tapping **Accept** atomically updates the `shareInvite` to `'accepted'` and writes `users/{fromUid}/moduleGrants/{granteeUid}` (server-validated against the pending offer so roles cannot be forged).
  - Rules deny by default and allow module access only when:
    - **Tenant Owner:** `request.auth.uid == targetOwnerUid` (and active member or `OWNER_UID`), OR
    - **Granted Member:** `users/{targetOwnerUid}/moduleGrants/{request.auth.uid}` grants `'viewer'` (read-only) or `'editor'` (read + add/edit/soft-delete) for that specific module key.
  - Sharers can change roles or revoke grants directly; recipients can leave a shared module anytime and return to their untouched personal `users/{theirUid}/<collection>` space.
- **Field & Type Validation in Rules:** With no backend in Phase 1, rules are the only server-side validation—check required keys, types (e.g., `amountPaise is int`), and immutable fields (`id`, `createdByUid`, `createdAt`) on writes.
- **Rules Are Tested:** Every rules change must pass `@firebase/rules-unit-testing` suites against the local emulator covering uninvited deny, non-admin invite deny, invited activation + invite auto-delete, independent member isolation, peer-to-peer share offer/accept/tamper-reject, editor allow, viewer read-only (write deny), leave/revoke, and revoked member deny.

## 3. Phase 2 Backend Security (`apps/api` on Cloud Run + Neon Postgres)

```mermaid
sequenceDiagram
  participant App as "Android App (apps/mobile)"
  participant Auth as "Firebase Auth (Spark)"
  participant API as ".NET API (Cloud Run)"
  participant DB as "Neon Postgres"

  App->>Auth: getIdToken()
  Auth-->>App: Fresh Firebase JWT (1h TTL)
  App->>API: HTTPS Request + Bearer JWT
  API->>API: Validate JWT via Google JWKS + check members & module_grants
  API->>DB: Parameterized Query (TLS sslmode=require)
  DB-->>API: Rows
  API-->>App: JSON Response
```

- **Secret-Free Firebase JWT Verification:** ASP.NET Core validates incoming `Authorization: Bearer <Firebase ID Token>` headers directly via standard `JwtBearer` middleware against Google's public JWKS (`https://securetoken.google.com/<firebase-project-id>`), verifying signature, expiration, `iss`, and `aud`—no Firebase Admin service account JSON required.
- **Default-Deny Membership & Module Grant Policy:** Configure a default-deny fallback authorization policy on `.NET` endpoints requiring a valid Firebase JWT **and** active membership in Neon Postgres `members` (with Admin routes restricted to `sub == OWNER_UID`, and module routes enforcing `owner` / `editor` / `viewer` grants from `module_grants`).
- **Fresh Tokens Only:** Firebase ID tokens expire every 60 minutes; `apps/mobile` must fetch tokens via Firebase Auth `getIdToken()` per request rather than manually persisting raw JWTs.
- **Database Transport & Secrets:** Connect to Neon Postgres strictly over TLS (`sslmode=require`) using Cloud Run environment secrets / Secret Manager—never commit connection strings.
- **Least-Privilege Integrations:** Request minimal OAuth scopes when Gmail and Google Calendar integrations are added, storing OAuth refresh tokens and Gemini API keys strictly in backend secret stores. Gmail read scopes are *restricted*: in unverified *Testing* mode refresh tokens expire after 7 days, so plan for re-consent or verification.

## 4. Cloud Billing Isolation Guardrail

- **Separate GCP Projects:** Keep the **Firebase Spark** project completely unlinked from Cloud Billing. Deploy **Phase 2 Cloud Run** in a separate GCP project configured with:
  - An Always Free Tier-1 region (e.g., `us-central1`)
  - `--max-instances=1` (scale-to-zero enabled)
  - Cloud Billing budget alerts configured before first deploy
- **Phase 1 needs no billing account at all**; Phase 2 requires a card on file for the separate Cloud Run project only.

## 5. On-Device SMS Ingestion & Shared Review Queue Guardrail (`BOW-02`+, `ADR-0006`)

- **100% On-Device Filtering & Parsing:** Android `READ_SMS` inbox reading, OTP/promo/non-financial filtering (`isTransactionalSms`), and transaction parsing run strictly locally on the user's phone. OTPs, verification codes, promotional messages, personal texts, and full card/account numbers MUST NEVER leave the device or be written to Firestore, Postgres, logs, or crash reports.
- **Ephemeral Space-Scoped Review Queue (`users/{spaceOwnerUid}/smsDrafts/{smsMessageHash}`):** Only parsed transactional bank SMS drafts (mirroring the `Expense` schema plus optional truncated `sourceSms` ≤ 600 chars) sync to the active space's Firestore review queue so family members share one **In Review** tab across phones.
  - **Approve:** Atomically creates `expenses/{id}` (preserving `smsMessageHash`) and **hard-deletes** `smsDrafts/{smsMessageHash}`.
  - **Dismiss:** Atomically records the opaque `smsMessageHash` in `expenseConfig/dismissedSms` (bounded 500-hash ring buffer, zero SMS text retained) and **hard-deletes** `smsDrafts/{smsMessageHash}`.
- **Per-Device Opt-In & Least-Privilege Role Boundaries:**
  - SMS scanning is **OFF / manual by default per device** (explicit opt-in toggle in Settings; scan mode & last-scan timestamp stay local in `AsyncStorage`).
  - **Owner & Editor (`hasModuleWrite`):** May scan SMS, view/edit/approve/delete any draft in `smsDrafts`, and write confirmed `expenses`.
  - **Viewer (`hasModuleRead`):** May opt in to scan bank SMS on their phone and submit parsed drafts (`create`/`update` strictly scoped to their own `createdByUid == request.auth.uid`) into the shared **In Review** queue so the space owner/editor can review and approve them. Viewers are **hard-denied** in `firestore.rules` from deleting drafts, dismissing drafts, or writing to `expenses`, `expenseCategories`, `paymentSources`, `merchantAliases`, or `expenseConfig`.
  - **Non-members / Revoked members:** Hard-denied from `READ_SMS` and all Firestore paths.
- **Background `WorkManager` Sync & Notification Service Guardrail (`BOW-11`, `BOW-12`, `ADR-0007`):**
  - When `Instant` mode is enabled, Android `SmsBroadcastReceiver` filters OTPs/promos strictly in-memory (<50 ms) before enqueueing a single unique Kotlin `WorkManager` job (`SmsBackgroundSyncWorker`), which writes parsed `SmsDraft` documents directly under the device's signed-in Firebase Auth session and cached `activeExpenseSpaceOwnerUid` (cleared immediately on sign-out).
  - Cross-member FCM notifications are dispatched by the standalone `.NET 10` `notification-service` deployed in the separate billed GCP project (holding a least-privilege Firebase Project A service account strictly in GCP Project B Secret Manager).
  - FCM push notifications may carry safe non-PII transaction summaries (e.g., `New expense Rs. 450 at Swiggy to review`) and deep links, and MUST NEVER include raw SMS bodies, card/account digits, or personal email addresses.
  - `/notificationQueue/{id}` is server-only (`allow read, write: if false;` in `firestore.rules`), and `users/{uid}/deviceTokens/{deviceId}` enforces strict self-only CRUD for active members (deleted on sign-out).
- **Gmail Apps Script Email Ingestion Guardrail (`BOW-13`, `ADR-0008`):**
  - **Label-Filtered Mailbox Isolation:** Each participating member's Google Apps Script queries only a user-configured Gmail label (`label:<Label> -label:<Label>/Synced newer_than:2d`) and posts matching bank alerts to `POST /api/v1/ingest/email` on Cloud Run (`apps/services/notification-service`). Non-matching personal emails never leave Gmail.
  - **Hashed Per-Member Ingest Tokens (`<uid>.<secret>`):** Members self-manage keys in **Expense Settings -> Email Detection**. Only `SHA-256(secret)` is persisted under `users/{uid}/emailIngestConfig/default` (strict self-only CRUD in `firestore.rules`, validating `targetSpaceOwnerUid` access); plaintext tokens are displayed once at creation/rotation and never stored in Firestore, `AsyncStorage`, Git, or logs.
  - **Runtime Authorization & Sanitization:** Cloud Run verifies the secret via constant-time comparison (`CryptographicOperations.FixedTimeEquals`) and re-verifies active membership (`OWNER_UID` or `members/{uid}.status == 'active'`) plus `owner`/`moduleGrants` access on `targetSpaceOwnerUid` before writing (`401` on invalid/revoked key, `403` on revoked access). HTML emails are stripped to a trimmed transactional snippet (`<= 600` chars), OTPs/promos/statements are discarded before Firestore writes, and raw email bodies, tokens, card digits, and personal email addresses are never logged.
