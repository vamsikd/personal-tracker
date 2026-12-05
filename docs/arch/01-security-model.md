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
    FS-->>App: Active member + module grants
  else First login
    App->>FS: Read invites/{emailLower} (self-only rule)
    alt Invite exists
      App->>FS: Activate members/{uid} + moduleGrants/{uid}
      FS-->>App: Access granted (viewer / editor per module)
    else No invite
      FS-->>App: Not found (all other paths hard-denied)
      App-->>User: Show "Reach out to get onboarded first"
    end
  end
```

- **Identity Provider:** Google Sign-In via Firebase Authentication (`email_verified == true` required by rules).
- **Admin Pin (`OWNER_UID`) & Zero PII in Git:** Only the opaque `OWNER_UID` is pinned in tracked `firestore.rules`. Invited family Gmail addresses are stored **only inside Firestore documents at runtime** (`invites/{emailLower}`), never in tracked rules or source files.
- **Invite-Only Onboarding Gate:** Uninvited Google accounts can read only their own `invites/{emailLower}` check (which does not exist) and are **hard-denied** from reading or writing any other collection—preventing Spark quota abuse and showing a friendly "reach out to get onboarded" screen.
- **Google-Doc-Style Per-Module Sharing (`users/{ownerUid}/moduleGrants/{granteeUid}`):**
  - All module data lives under `users/{ownerUid}/<collection>/{id}`.
  - Rules deny by default and allow access only when:
    - **Owner:** `request.auth.uid == ownerUid` (full read/write + exclusive admin control over invites and grants), OR
    - **Granted Member:** `moduleGrants/{request.auth.uid}` grants `'viewer'` (read-only) or `'editor'` (read + add/edit/soft-delete) for that specific module key.
  - Modules not listed in a member's grant doc are hidden in UI and hard-denied in rules.
- **Field & Type Validation in Rules:** With no backend in Phase 1, rules are the only server-side validation—check required keys, types (e.g., `amountPaise is int`), and immutable fields (`id`, `createdByUid`, `createdAt`) on writes.
- **Rules Are Tested:** Every rules change must pass `@firebase/rules-unit-testing` suites against the local emulator covering uninvited deny, invited activation, owner allow, editor allow, viewer read-only (write deny), non-granted module deny, and revoked member deny.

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

## 5. On-Device SMS Ingestion Privacy Guardrail (`BOW-02`+)

- **100% On-Device Parsing:** Android `READ_SMS` scanning and transaction extraction run strictly locally on the user's phone (zero raw SMS transmission to Firestore, Neon, or third-party APIs).
- **Zero Raw SMS / Sensitive Financial Leakage:** Raw SMS bodies, OTP/verification messages, account balances, and full card/account numbers MUST NEVER be written to Firestore, Postgres, logs, or crash reports.
- **Explicit User Review Gate:** Parsed SMS candidates stay in a local on-device Review Queue; only structured fields explicitly confirmed by the user (amount in paise, merchant, category, date, optional last-4 hint, and an opaque `smsDedupeHash`) are persisted through the module repository.
- **Per-Device Opt-In & Role Isolation:** SMS scanning is **OFF by default per device** (explicit opt-in toggle in Settings, visible only to `owner` or `editor`). When a user's `ModulePermission` is `'viewer'` (read-only), the app MUST NOT request `READ_SMS`, MUST NOT scan SMS, and MUST hide the Review Queue—and if an `'editor'` is downgraded to `'viewer'`, scanning stops immediately and any unconfirmed local SMS drafts are cleared. Each member's Review Queue stays private to their own phone; only entries explicitly confirmed by an `owner`/`editor` flow into a shared module (tagged with `createdByUid`).
