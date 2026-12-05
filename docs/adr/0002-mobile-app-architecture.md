# ADR-0002: Mobile Application Stack & Modular Repository Architecture

- **Status:** Accepted
- **Date:** 2026-12-04
- **Scope:** apps/mobile
- **Related BoW:** [01-mobile-app-architecture-and-scaffold.md](../../apps/mobile/docs/bow/01-mobile-app-architecture-and-scaffold.md)
- **Supersedes / Superseded By:** None

## Context

Following [ADR-0001](0001-phased-zero-cost-architecture.md), `apps/mobile` must:
- Deliver a modular personal productivity Android app where **Expense Tracker** is the first pluggable feature module and future modules (Mutual Funds, Gmail, Calendar) can be added cleanly.
- Enforce a strict **Phase 1 (Firestore Spark) → Phase 2 (`.NET` Web API on Cloud Run + Neon Postgres)** swappability boundary with **zero screen or form rewrites**.
- Leverage the owner's existing React Web + Tailwind + TanStack familiarity while respecting mobile ergonomics (dark-first + light/system theme toggle, `48×48dp` touch targets, native date picking, fast perceived launch) at **₹0 cost**.

Two React Native-specific constraints shape the data layer:
- The **Firebase JS SDK (`firebase`)** on React Native supports only an **in-memory** Firestore cache (no IndexedDB), so data does not survive an app restart. The **native `@react-native-firebase` SDK** provides full on-disk offline persistence and queued offline writes.
- Firestore write promises (`set`/`update`) **do not resolve while offline** until the server acknowledges—awaiting them directly without offline-aware mutation handling would leave a UI spinner stuck until reconnect, whereas blindly firing-and-forgetting would swallow security-rule rejections and race emulator contract tests.

## Decision

Adopt the following Level 2 application stack and modular architecture inside `apps/mobile`:

1. **Framework & Routing:** **Expo (TypeScript, strict mode)** + **Expo Router** (file-based routing) using an **Expo Dev Client / EAS preview build** (not Expo Go).
2. **Firebase SDK:** **`@react-native-firebase/app`, `/auth`, `/firestore`** (native SDK, on-disk persistence) + **`@react-native-google-signin/google-signin`** for Google Sign-In. The Firebase JS SDK is **not** used.
3. **Styling & UI Primitives:** **NativeWind (Tailwind CSS)** + **React Native Reusables** (shadcn-style copy-pasteable primitives under `src/components/ui/`), consuming semantic tokens via the single token mapping table in [00-mobile-architecture.md §5](../../apps/mobile/docs/arch/00-mobile-architecture.md). Use **`@react-native-community/datetimepicker`** for native date selection.
4. **Caching Strategy (one cache per phase):**
   - **Phase 1:** The Firestore native cache is the **single source of offline truth**. TanStack Query is used for request state and in-memory caching only—**no TanStack persistence**. Repository write methods still `await` the Firestore SDK write promise (so security-rule errors map cleanly to `RepositoryError` and emulator contract tests stay deterministic), while TanStack Query mutations use `networkMode: 'offlineFirst'` with `onMutate` optimistic UI updates so offline writes feel immediate and roll back cleanly if rejected on reconnect.
   - **Phase 2:** When HTTP adapters replace Firestore, enable **TanStack Query persistence** (`MMKV`) as the online-first local read cache to mask Cloud Run + Neon cold starts.
5. **Repository Contract (designed for the weaker backend):** Repository interfaces are **Promise-based request/response** (no realtime subscription in the contract), every method **may reject** with a typed `RepositoryError` (`network | unauthorized | not_found | validation | unknown`), and all entities carry standard base fields (`id`, `createdAt`, `updatedAt`, `deletedAt`, `schemaVersion`). Screens therefore already handle latency and failure in Phase 1, so the Phase 2 swap changes adapters only. Offline write support is a Phase 1 bonus that is explicitly lost in Phase 2 (per ADR-0001).
6. **Forms & HTTP:** **TanStack Form + Zod** for type-safe forms; **Axios** introduced only in Phase 2 behind the repository layer with an auth interceptor calling `authService.getIdToken()` per request.
7. **Feature-Modular Structure:**
   - `src/` is organised into `core/` (auth, config, DI, theme, query client, Firebase/HTTP bootstrap), `components/` (UI primitives + shared feedback states), and `modules/<module-name>/` (self-contained features).
   - Each module exposes a **public API** via `modules/<module-name>/index.ts`; cross-module imports are allowed **only** through that entrypoint (no deep imports).
   - UI and hooks import only domain types and repository interfaces—never `@react-native-firebase/*` or `axios`.
8. **Mechanical Enforcement:** Layer and module boundaries are enforced by ESLint (`eslint-plugin-boundaries` / `no-restricted-imports`), secrets by `gitleaks` (pre-commit via `lefthook` + CI), all aggregated in a root **`pnpm verify`** script run locally and in GitHub Actions.
9. **Testing:** Jest (`jest-expo`) for domain/utils; a shared **repository contract test suite** executed against every adapter (Firestore emulator in Phase 1, HTTP adapter in Phase 2); and **Firestore rules tests** via `@firebase/rules-unit-testing`.
10. **Version Pinning:** Exact versions of Expo SDK, React Native, NativeWind (major), React Native Reusables, and `@react-native-firebase/*` are recorded in the [Key Decisions of BOW-01](../../apps/mobile/docs/bow/01-mobile-app-architecture-and-scaffold.md) at scaffold time; changing a major version requires a follow-up ADR.

## Alternatives Considered

### Option A: Firebase JS SDK (`firebase`) instead of `@react-native-firebase`
- **Pros:** Works in Expo Go; no native config files; same API as web.
- **Cons / Why Rejected:** Firestore persistence on React Native is memory-only—data is lost on restart and offline writes are not durable, contradicting ADR-0001's Phase 1 offline assumption.

### Option B: Persisted TanStack Query cache in both phases
- **Pros:** One caching model for both phases.
- **Cons / Why Rejected:** In Phase 1 it duplicates the Firestore cache (two caches that can disagree) and conflicts with Firestore's offline write semantics; it adds value only once HTTP adapters exist.

### Option C: Heavy Component Kit (React Native Paper / Tamagui)
- **Pros:** Large pre-packaged component catalogs out of the box.
- **Cons / Why Rejected:** Paper enforces Material styling that fights NativeWind customisation; Tamagui adds compiler/config complexity unnecessary for a single-user app.

### Option D: Redux Toolkit + RTK Query instead of TanStack Query
- **Pros:** All-in-one state and caching store.
- **Cons / Why Rejected:** More boilerplate, diverges from the owner's TanStack fluency, and adds global client-state complexity when most state is repository data.

## Consequences

### Positive
- Familiar web ergonomics (Tailwind, shadcn-style primitives, TanStack Query/Form, Zod) shorten the React Web → React Native ramp-up.
- True on-disk offline support in Phase 1 with a single, unambiguous cache per phase.
- Screens built against a failure-aware, request/response contract survive the Phase 2 adapter swap without UX rework.
- Boundary, secret, and contract rules are verified by tooling (`pnpm verify`, CI), not by AI memory.

### Negative / Trade-offs
- Native modules require Expo Dev Client / EAS preview builds and a git-ignored `google-services.json` (aligned with the APK sideload workflow).
- Realtime Firestore listeners are intentionally not exposed through repositories; screens refetch/invalidate instead.
- Phase 2 loses offline writes for migrated modules unless a local outbox is added later.
- React Native Reusables primitives live in-repo under `src/components/ui/` (small, but owned code).

### Guardrails & Follow-ups
- Enforce layering, module public APIs, pure domain types, and design tokens in `apps/mobile/AGENTS.md` and ESLint.
- Document the folder tree, repository contract, token mapping, and data-flow diagrams in `apps/mobile/docs/arch/00-mobile-architecture.md`.
- `BOW-01` Phase 2 must deliver `pnpm verify`, ESLint boundaries, `lefthook` + `gitleaks`, and a GitHub Actions CI workflow before any feature module code (`BOW-02`).
