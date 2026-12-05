# Security Model

This repository is **public** while hosting a **single-user personal application**. Every architectural and operational decision must enforce zero secret exposure, strict single-owner authorization, and zero accidental cloud billing.

## 1. Public Repository Hygiene

- **Never commit secrets or personal identifiers:** `.env`, `.env.*` (except `.env.example`), `google-services.json`, `GoogleService-Info.plist`, `*.keystore`, `*.jks`, `*service-account*.json`, `*firebase-adminsdk*.json`, and personal email addresses are strictly prohibited in tracked files.
- **Pre-commit verification:** Run `git status` before finishing every phase to ensure no untracked or staged sensitive files sit outside `.gitignore`.
- **Example templates only:** Commit `.env.example` with empty or placeholder values to document required environment keys.

## 2. Phase 1 Authentication & Data Access (Firebase Spark)

- **Identity Provider:** Google Sign-In via Firebase Authentication.
- **Default-Deny Firestore Rules:** Every collection must deny reads and writes by default and allow access exclusively when `request.auth != null && request.auth.uid == "<OWNER_UID>"` (or an equivalent owner-UID-scoped path).
- **No hardcoded personal emails in tracked rules:** Restrict access by Firebase Auth UID, never by personal email address in tracked `firestore.rules`.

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
  API->>API: Validate JWT via Google JWKS + assert sub == OWNER_UID
  API->>DB: Parameterized Query (TLS sslmode=require)
  DB-->>API: Rows
  API-->>App: JSON Response
```

- **Secret-Free Firebase JWT Verification:** ASP.NET Core validates incoming `Authorization: Bearer <Firebase ID Token>` headers directly via standard `JwtBearer` middleware against Google's public JWKS (`https://securetoken.google.com/<firebase-project-id>`), verifying signature, expiration, `iss`, and `aud`—no Firebase Admin service account JSON required.
- **Single-Owner Fallback Authorization Policy:** Configure a default-deny fallback authorization policy on `.NET` endpoints requiring an authenticated token **and** `sub == OWNER_UID` (loaded from environment/secret config, never hardcoded in tracked source).
- **Fresh Tokens Only:** Firebase ID tokens expire every 60 minutes; `apps/mobile` must fetch tokens via Firebase Auth `getIdToken()` per request rather than manually persisting raw JWTs.
- **Database Transport & Secrets:** Connect to Neon Postgres strictly over TLS (`sslmode=require`) using Cloud Run environment secrets / Secret Manager—never commit connection strings.
- **Least-Privilege Integrations:** Request minimal OAuth scopes when Gmail and Google Calendar integrations are added, storing OAuth refresh tokens and Gemini API keys strictly in backend secret stores.

## 4. Cloud Billing Isolation Guardrail

- **Separate GCP Projects:** Keep the **Firebase Spark** project completely unlinked from Cloud Billing. Deploy **Phase 2 Cloud Run** in a separate GCP project configured with:
  - An Always Free Tier-1 region (e.g., `us-central1`)
  - `--max-instances=1` (scale-to-zero enabled)
  - Cloud Billing budget alerts configured before first deploy
