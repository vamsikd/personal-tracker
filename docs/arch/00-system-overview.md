# System Overview

This document defines the **Level 1 System Architecture (HLD)** for `personal-tracker`—a private, single-user personal productivity suite engineered for a **₹0/month budget** with a clean, zero-rewrite transition from a direct-to-Firebase MVP (Phase 1) to a `.NET` Web API + Postgres platform (Phase 2).

See [ADR-0001](../adr/0001-phased-zero-cost-architecture.md) for the full decision rationale and alternatives considered.

---

## 1. Documentation Boundary Map

| Folder | Responsibility |
| :----- | :------------- |
| `docs/arch/` | Cross-cutting **System Architecture (HLD)**: topology, phase transitions, trust boundaries, security model |
| `docs/design/` | Cross-cutting **UI/UX Design System**: theme tokens, typography, spacing, localization (`₹`, `DD MMM YYYY`) |
| `docs/adr/` | Numbered **Architecture Decision Records** for major stack, dependency, budget, or structural choices |
| `apps/mobile/docs/` & `apps/mobile/AGENTS.md` | **Mobile Application Architecture & LLD**: React Native folder structure, libraries, repository interfaces, feature PRDs |
| `apps/api/docs/` & `apps/api/AGENTS.md` | **API Application Architecture & LLD**: `.NET` Clean Architecture / DDD layers, EF Core / Postgres schemas, endpoints |

---

## 2. Modular App Architecture (Personal Tracker Suite)

`personal-tracker` is a **modular personal productivity shell** where each capability is an isolated **feature module** (a tab or menu section inside `apps/mobile`, backed by a corresponding bounded module in `apps/api` in Phase 2).

- **Phase 1 Module:** Expense Tracker (first vertical slice proving auth, repository abstraction, and APK sideloading).
- **Phase 2+ Modules:** Mutual Fund Portfolio, Gmail Digest, Google Calendar, and future personal trackers—added without altering the core shell or auth layer.

```mermaid
flowchart TB
  Shell["Personal Tracker App Shell (Auth, Navigation, Theme, Query Cache)"]
  Shell --> M1["Module: Expense Tracker (Phase 1)"]
  Shell --> M2["Module: Mutual Funds (Phase 2+)"]
  Shell --> M3["Module: Gmail & Calendar (Phase 2+)"]
  Shell --> M4["Future Feature Modules"]
  M1 --> Repo["Per-Module Repository Boundary (Interfaces)"]
  M2 --> Repo
  M3 --> Repo
  M4 --> Repo
```

---

## 3. Phase 1 Topology (MVP — Direct to Firebase Spark)

Phase 1 ships the core app shell and first module (**Expense Tracker**) with zero custom backend maintenance and zero billing linkage.

```mermaid
flowchart LR
  Phone["Android Phone (Personal Tracker APK)"] -->|Google Sign-In| Auth["Firebase Auth (Spark)"]
  Phone -->|"Repository Boundary (Firestore Adapter)"| DB[("Cloud Firestore (Spark)")]
```

- **Client (`apps/mobile`):** React Native + Expo + TypeScript, sideloaded directly as an Android APK (`adb` / EAS preview).
- **Identity:** Firebase Authentication (Google Sign-In) with a single authorized `OWNER_UID`.
- **Persistence:** Cloud Firestore (Spark free tier) using flat, relational-friendly document shapes and automatic SDK offline caching.

---

## 4. Phase 2 Topology (Extensible Platform — `.NET` API + Neon Postgres)

Phase 2 introduces a containerized `.NET` Web API (Clean Architecture / modular monolith) to support relational modules and server-side third-party integrations **without rewriting the mobile UI or changing user auth**.

```mermaid
flowchart LR
  Phone["Android Phone (Personal Tracker APK)"] -->|Google Sign-In| Auth["Firebase Auth (Spark Project)"]
  Phone -->|"Repository Boundary (HTTP Adapter + Bearer JWT)"| API[".NET Web API (GCP Cloud Run - Separate Project)"]
  API -->|"Validate JWT via Google JWKS + OWNER_UID"| Auth
  API -->|"TLS + Pooled Connections"| PG[("Neon Postgres (1 GB Free Tier)")]
  API -.->|OAuth Scopes| Google["Gmail & Calendar APIs"]
  API -.->|Summarization| Gemini["Gemini API"]
```

- **Identity Unchanged:** Firebase Auth remains the single identity provider. The mobile app calls `getIdToken()` per request and sends `Authorization: Bearer <token>`.
- **Compute (`apps/api`):** Containerized `.NET` Web API deployed to **Google Cloud Run** in a **separate GCP project** (Always Free Tier-1 region, e.g., `us-central1`, `--max-instances=1`, budget alerts enabled) so the Firebase Spark project never flips to Blaze.
- **Database:** **Neon Postgres** (1 GB per-project free tier) with scale-to-zero and connection resiliency (`EnableRetryOnFailure`).

---

## 5. Phase 1 → Phase 2 Zero-Rework Contract (HLD Principles)

To guarantee that swapping Phase 1 (Firestore) to Phase 2 (`.NET` + Neon) requires **zero UI or screen rewrites**, `apps/mobile` enforces four system-level seams from Day 1 *(concrete TypeScript interfaces, Zod schemas, and folder structures live one level down in `apps/mobile/docs/`)*:

1. **Per-Module Repository Abstraction:** Feature modules depend only on data-access interfaces, never directly on Firestore SDKs or HTTP clients—allowing Phase 1 Firestore adapters to swap cleanly for Phase 2 HTTP adapters.
2. **Pure Domain Contracts:** Data crossing the repository boundary uses plain primitives (client-generated **UUIDv4** IDs, **ISO 8601** dates, **integer minor currency units / paise**)—never storage-specific types like Firestore `Timestamp`.
3. **Flat Relational-Friendly Documents:** Phase 1 NoSQL documents mirror future Postgres table rows so Phase 2 data migration is a 1-to-1 export/import script.
4. **Auth Token Contract:** The shared auth service exposes `getIdToken()` from Day 1 so Phase 2 HTTP interceptors attach fresh hourly Firebase JWTs automatically.

---

## 6. Connectivity & Caching Model

- **Phase 1:** Firestore SDK provides automatic local caching and offline resilience out of the box.
- **Phase 2:** **Online-first with local read cache** (TanStack Query persisted to device storage). Opening the app renders cached data immediately while Cloud Run + Neon cold-start (typically 2–5 seconds after idle); mutations execute online with retry/error feedback—no complex custom offline write-sync queue required.
