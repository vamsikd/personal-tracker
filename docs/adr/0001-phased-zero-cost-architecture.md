# ADR-0001: Phased Zero-Cost Architecture (Firebase Spark to Cloud Run + Neon Postgres)

- **Status:** Accepted
- **Date:** 2026-12-04
- **Scope:** Repo-wide
- **Related BoW:** [00-workspace-foundation.md](../bow/00-workspace-foundation.md)
- **Supersedes / Superseded By:** None

## Context

`personal-tracker` is a single-user personal productivity suite built on a strict **₹0/month infrastructure budget** and hosted in a public monorepo.

- **Phase 1 goal:** Ship the modular `personal-tracker` mobile shell and its first feature module (**Expense Tracker**) quickly without building or operating a custom backend API.
- **Phase 2 goal:** Expand the suite with additional feature modules (Mutual Fund Portfolio, Gmail/Calendar integrations, Gemini summarization) backed by a familiar **`.NET` Web API (Clean Architecture / DDD)** and relational **PostgreSQL**, **without rewriting Phase 1 mobile UI screens or migrating user authentication**.
- **Key constraints:** Zero Play Store fees (sideloaded Android APK), zero Firebase Blaze exposure on the Firebase project, and simple web-style developer ergonomics (online-first with local read cache rather than complex custom offline write-sync queues).

## Decision

Adopt a **two-phase modular architecture united by Firebase Auth and a strict per-module Repository boundary**:

1. **Identity Layer (Both Phases):** Use **Firebase Authentication (Google Sign-In)** on the Spark free tier as the sole identity provider across both Phase 1 and Phase 2.
2. **Phase 1 Data Layer (MVP):** `apps/mobile` (React Native + Expo + TypeScript) reads and writes directly to **Cloud Firestore (Spark tier)** behind per-module repository interfaces (starting with the Expense Tracker module).
   - All domain models use plain primitives: client-generated **UUIDv4** IDs, **ISO 8601** date strings, and **integer minor units (paise)** for `₹` currency.
   - Firestore documents use flat, Postgres-compatible schemas so Phase 2 data migration is a 1-to-1 script.
3. **Phase 2 Backend & Database:** Introduce containerized **`apps/api` (`.NET` Web API)** deployed on **Google Cloud Run** (Always Free Tier-1 region, `--max-instances=1`, scale-to-zero) connected to **Neon Postgres (1 GB free tier)**.
   - Host Cloud Run in a **separate GCP project** from the Firebase Spark project so attaching a Cloud Billing account for Cloud Run cannot upgrade Firebase to Blaze.
   - Verify Firebase ID Tokens (`Authorization: Bearer <jwt>`) in `.NET` using standard ASP.NET Core `JwtBearer` against Google's public JWKS (`https://securetoken.google.com/<firebase-project-id>`) with a default-deny authorization policy enforcing `sub == OWNER_UID`.
   - Swap Phase 1 Firestore repository adapters for Phase 2 HTTP API adapters inside `apps/mobile` with zero screen or form rewrites.
4. **Connectivity Model:** Rely on Firestore's built-in cache in Phase 1, and use **online-first with local read cache** (TanStack Query persisted to device storage) in Phase 2 so cached data renders immediately during Cloud Run + Neon cold starts while mutations execute online.

## Alternatives Considered

### Option A: Build `.NET` Web API + Neon Postgres from Day 1
- **Pros:** Single database from the start; zero Firestore-to-Postgres migration later; immediate relational modeling.
- **Cons / Why Rejected:** Delays Phase 1 MVP significantly (Docker, Cloud Run provisioning, CI/CD, EF Core migrations, JWT auth plumbing) before validating core mobile workflows and APK sideloading.

### Option B: Stay on Firebase Permanently (Firestore + Firebase Cloud Functions)
- **Pros:** Unified Firebase ecosystem; automatic offline sync everywhere; no container hosting needed.
- **Cons / Why Rejected:** Firebase Cloud Functions require upgrading the Firebase project to the paid **Blaze** plan (violating the Spark-only guardrail), NoSQL is poorly suited for relational analytics like mutual fund portfolios, and it does not leverage the owner's primary `.NET` Web API expertise.

### Option C: Supabase Free Tier (Auth + Postgres + Edge Functions)
- **Pros:** Postgres from Day 1 with built-in Auth and zero-billing-card free tier.
- **Cons / Why Rejected:** Free tier pauses entire projects after 7 days of inactivity requiring manual wake-up, and still requires a separate host if running a `.NET` Clean Architecture backend.

## Consequences

### Positive
- Phase 1 ships fast with zero backend deployment overhead and zero credit card requirement.
- Phase 2 leverages existing React + `.NET` Web API + SQL expertise and unlocks rich server-side integrations (Gmail, Calendar, Gemini, portfolios) without touching Phase 1 mobile UI screens.
- Single identity provider (`Firebase Auth`) eliminates dual auth systems or user migration.
- Secret-free JWT verification in `.NET` avoids managing Firebase Admin service account JSON keys.

### Negative / Trade-offs
- Phase 2 requires a one-time export/import script to migrate Phase 1 Expenses from Firestore to Neon Postgres (mitigated by flat UUID/ISO/paise schemas from Day 1).
- Stacked cold starts (Cloud Run scale-to-zero + Neon auto-suspend) can cause 2–5 second latency on the first request after idle (mitigated by local read cache + Npgsql retry resiliency).
- Phase 2 loses automatic offline writes for Expenses unless a local outbox queue is added later (accepted trade-off for personal single-user usage).

### Guardrails & Follow-ups
- Enforce repository abstraction and pure domain types in `apps/mobile/AGENTS.md` before writing Phase 1 UI code.
- Before deploying `apps/api` in Phase 2, create a separate GCP project, deploy in a Tier-1 Always Free region (e.g., `us-central1`), cap `--max-instances=1`, and configure Cloud Billing budget alerts.
- Author `ADR-0002` next to lock in the `apps/mobile` application stack (Expo Router, TanStack Query/Form, Axios, NativeWind).
