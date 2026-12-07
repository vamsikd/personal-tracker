# Mobile Application Architecture (`apps/mobile`)

This document defines the **Level 2 Application Architecture** for `apps/mobile` (React Native + Expo + TypeScript), implementing the Phase 1 → Phase 2 zero-rework contract from [00-system-overview.md](../../../../docs/arch/00-system-overview.md), stack decisions from [ADR-0002](../../../../docs/adr/0002-mobile-app-architecture.md), and decoupled invite-only onboarding + peer-to-peer module sharing from [ADR-0003](../../../../docs/adr/0003-invite-only-onboarding-and-module-sharing.md) and [ADR-0004](../../../../docs/adr/0004-decoupled-invites-and-peer-module-sharing.md).

---

## 1. Layered Dependency Flow

UI screens and TanStack Query hooks are strictly isolated from storage and transport implementations via **per-module repository interfaces** wired in a single composition root (`src/core/di/`).

```mermaid
flowchart TB
  Routes["Expo Router Screens (app/)"] --> ModUI["Module Screens & Forms (src/modules/*/ui/)"]
  ModUI --> Hooks["TanStack Query Hooks (src/modules/*/hooks/)"]
  Hooks --> RepoIface["Repository Interface (src/modules/*/repositories/)"]
  RepoIface -. "Phase 1 Binding" .-> FireAdapter["Firestore Adapter (@react-native-firebase)"]
  FireAdapter --> FireCache[("Firestore Native On-Disk Cache")]
  RepoIface -. "Phase 2 Binding" .-> ApiAdapter["HTTP Adapter (Axios + Bearer JWT)"]
  ApiAdapter --> AuthSvc["Core Auth Service (getIdToken)"]
  Hooks -. "Phase 2 only" .-> TQCache[("Persisted TanStack Cache (MMKV)")]
```

**Hard Boundary Rules (enforced by ESLint boundaries in `pnpm verify`):**
- Arrows point **strictly downward**. Screens and hooks never import `@react-native-firebase/*` or Axios.
- Cross-module access goes only through each module's public API (`src/modules/<module>/index.ts`); deep imports into sibling modules are forbidden. This lets a future Home/Overview tab aggregate data without coupling to module internals.
- Swapping Phase 1 → Phase 2 changes **only** the adapter binding inside `src/core/di/repositories.ts` (plus enabling TanStack persistence).

---

## 2. Target Folder Structure

```text
apps/mobile/
├── AGENTS.md                       # Mobile-scoped AI constitution
├── app/                            # Expo Router thin route files ONLY (no business logic)
│   ├── _layout.tsx                 # Root providers (Theme, QueryClient, AuthGate, AccessGate, SafeArea)
│   ├── (auth)/
│   │   ├── sign-in.tsx             # Google Sign-In screen
│   │   └── not-onboarded.tsx       # Locked gate: "Reach out to get onboarded first"
│   ├── settings.tsx                # Appearance, Invites & Members (Super-Admin only), Module Sharing, sign-out
│   ├── admin-invites.tsx           # Super-Admin app allowlist & member revocation
│   ├── module-sharing.tsx          # Peer-to-peer module sharing, incoming accept/decline, leave/revoke
│   └── (tabs)/                     # Bottom tab bar (thumb-zone navigation, module-scoped)
│       ├── _layout.tsx             # ModuleShell (AppTopBar + AppDrawer + module tabs)
│       ├── index.tsx               # Active module default tab
│       └── expenses/               # Routes delegating to src/modules/expenses/
├── src/
│   ├── components/
│   │   ├── shell/                  # ModuleShell, AppTopBar, AppDrawer, moduleRegistry
│   │   ├── ui/                     # React Native Reusables (shadcn primitives)
│   │   └── feedback/               # Shared Skeleton, EmptyState, ErrorBanner, ConfirmDialog
│   ├── core/
│   │   ├── access/                 # Onboarding gate, Super-Admin invites, peer-to-peer sharing, ModulePermission resolution
│   │   ├── auth/                   # Firebase Auth wrapper exposing user + getIdToken()
│   │   ├── config/                 # Zod-validated env config (EXPO_PUBLIC_*)
│   │   ├── di/                     # Composition root binding Phase 1 vs. Phase 2 adapters
│   │   ├── domain/                 # BaseEntity, RepositoryError, shared primitive types
│   │   ├── export/                 # JSON/CSV export of all module data (backup)
│   │   ├── firebase/               # @react-native-firebase init (Phase 1)
│   │   ├── http/                   # Axios client + Bearer JWT interceptor (Phase 2)
│   │   ├── modules/                # Single source of truth for static module keys & metadata
│   │   ├── query/                  # TanStack QueryClient (+ Phase 2 persistence)
│   │   ├── theme/                  # Dark (default) / Light / System context + CSS variables
│   │   └── utils/                  # ₹ paise formatter (en-IN), DD MMM YYYY dates, UUIDv4
│   └── modules/
│       └── <module-name>/          # e.g., expenses/ (BOW-02)
│           ├── index.ts            # Public API (the ONLY cross-module import surface)
│           ├── domain/             # Pure TS types & Zod schemas
│           ├── repositories/       # Interface + adapters + contract test suite
│           ├── hooks/              # TanStack Query useQuery / useMutation hooks
│           └── ui/                 # Module screens, forms, local components
├── firestore.rules                 # Default-deny, owner-UID path rules with field validation
├── tests/rules/                    # @firebase/rules-unit-testing suites (emulator)
└── docs/                           # Mobile-scoped docs (arch/, bow/, specs/)
```

---

## 3. Repository Contract & Domain Base

The contract is designed for the **weaker** backend (HTTP) so Phase 1 screens already handle latency and failure.

```ts
// src/core/domain/base.ts
export interface BaseEntity {
  id: string;               // client-generated UUIDv4
  createdByUid: string;     // Firebase UID of creator (supports shared family attribution)
  createdAt: string;        // UTC ISO 8601
  updatedAt: string;        // UTC ISO 8601
  deletedAt: string | null; // soft delete (sync & migration friendly)
  schemaVersion: number;    // bump on breaking shape changes
}

export type ModulePermission = 'owner' | 'editor' | 'viewer' | 'none';

export type RepositoryErrorKind = 'network' | 'unauthorized' | 'not_found' | 'validation' | 'unknown';
export class RepositoryError extends Error {
  constructor(public kind: RepositoryErrorKind, message: string, public cause?: unknown) { super(message); }
}
```

**Semantics every adapter must satisfy (verified by the shared contract test suite):**
- Methods are Promise-based request/response; **no realtime subscriptions** in the interface.
- Methods may reject only with `RepositoryError`; adapters map SDK/HTTP errors to a `kind`.
- `list()` excludes soft-deleted rows by default; `remove()` sets `deletedAt`.
- **Offline-safe writes without swallowing errors:** Repository write methods `await` the underlying Firestore/HTTP promise (so rule or validation rejections always reject with `RepositoryError` and emulator contract tests never race). TanStack Query mutations use `networkMode: 'offlineFirst'` + `onMutate` optimistic updates so Phase 1 offline writes render immediately in the UI and sync via Firestore's native disk queue on reconnect (rolling back with an error banner if later rejected).
- **Module-level sharing awareness (`ADR-0004`):** Every active member operates independently in their own `users/{theirUid}/<collection>` space by default. Repositories resolve their target `spaceOwnerUid` via `src/core/access/` (own UID when unshared, or the sharer's UID after accepting a `/shareInvites/{shareId}` offer). On app launch and foreground resume, `src/core/access/` verifies active shares against `users/{ownerUid}/moduleGrants/{uid}` and checks pending incoming `/shareInvites`, prompting the user to accept/decline new offers or notifying them on role changes/revocations, clearing TanStack Query caches, and updating the top bar (`Personal` vs. `Shared · Editor` / `Shared · Read-only`). Prior personal entries under `users/{uid}/<collection>` are never deleted and resume immediately if a user leaves or loses a share. Module UI hides write actions (`+ Add`, `Edit`, `Delete`) when permission is `'viewer'`, while `firestore.rules` (Phase 1) and `.NET` policies (Phase 2) enforce read/write server-side.
- **Module-scoped settings are module data:** Firestore-backed module configuration (e.g., Expense Tracker's `expenseCategories`, `paymentSources`, `merchantAliases`, `expenseConfig/budgets`) lives under `users/{spaceOwnerUid}/...`—visible read-only to `'viewer'` members and read-write to `'editor'` members—and is hosted inside the module's own Settings tab rather than global `/settings`. Only device-local capabilities and preferences (Theme, Notifications toggle, Android SMS Detection scan mode) stay per-device in `AsyncStorage`.
- Data crossing the boundary is pure domain data—never Firestore `Timestamp`, `DocumentSnapshot`, or Axios types.

Firestore data lives under `users/{ownerUid}/<collection>/{id}` (with grants in `users/{ownerUid}/moduleGrants/{granteeUid}`, peer share offers in `shareInvites/{shareId}`, active directory in `members/{uid}`, and Super-Admin one-time onboarding allowlist in `invites/{emailLower}`).

---

## 4. Request & Caching Flow

**One cache per phase:** Phase 1 relies on the Firestore native on-disk cache (TanStack Query is in-memory only). Phase 2 enables persisted TanStack Query (`MMKV`) to mask Cloud Run + Neon cold starts (2–5s).

```mermaid
sequenceDiagram
  participant Screen as "Module Screen"
  participant TQ as "TanStack Query"
  participant Repo as "Active Repository Adapter"
  participant Store as "Firestore Cache+Server (P1) / .NET API (P2)"

  Screen->>TQ: useModuleData()
  TQ-->>Screen: Cached data if present (memory in P1, MMKV in P2)
  TQ->>Repo: list()
  Repo->>Store: Query (native SDK, served from disk cache when offline / HTTPS + Bearer JWT)
  Store-->>Repo: Records
  Repo-->>TQ: Pure domain models (or RepositoryError)
  TQ-->>Screen: Update UI (error → non-blocking banner + Retry)
```

---

## 5. Theme Token Mapping (Single Source for Implementation)

Design tokens from [00-design-system.md](../../../../docs/design/00-design-system.md) map to NativeWind CSS variables (`.dark` default, `:root` light) and React Native Reusables class names. Components use **only** the Tailwind classes below.

| Design Token | CSS Variable | Tailwind Class(es) |
| :----------- | :----------- | :----------------- |
| `bg.canvas` | `--background` | `bg-background` |
| `bg.surface` | `--card` | `bg-card` |
| `bg.elevated` | `--muted` / `--input` / `--secondary` | `bg-muted`, `bg-secondary`, `border-input` |
| `border.subtle` | `--border` | `border-border` |
| `text.primary` | `--foreground` (also `--card-foreground`, `--secondary-foreground`) | `text-foreground`, `text-card-foreground` |
| `text.muted` | `--muted-foreground` | `text-muted-foreground` |
| `accent.primary` | `--primary` / `--primary-foreground` (`--ring` for focus) | `bg-primary`, `text-primary`, `text-primary-foreground`, `ring-ring` |
| `accent.soft` | `--primary-soft` / `--primary-soft-border` | `bg-primary-soft`, `border-primary-soft-border` |
| `status.positive` | `--success` / `--success-foreground` *(custom)* | `text-success`, `bg-success`, `text-success-foreground` |
| `status.negative` | `--destructive` / `--destructive-foreground` | `text-destructive`, `bg-destructive`, `text-destructive-foreground` |
| `status.warning` | `--warning` / `--warning-foreground` *(custom)* | `text-warning`, `bg-warning`, `text-warning-foreground` |

`src/core/theme/` persists the user's choice (`dark` | `light` | `system`, default `dark`) and applies it at the root layout before screens render.

---

## 6. Testing Strategy

| Layer | Tooling | What it proves |
| :---- | :------ | :------------- |
| Domain & utils | Jest (`jest-expo`) | Paise math, `en-IN` formatting, date formatting, Zod schemas |
| Repository adapters | Shared **contract test suite** per module, run against Firestore emulator (P1) and HTTP adapter/mock server (P2) | Adapters are interchangeable—this is what guarantees zero-rework swaps |
| Security rules | `@firebase/rules-unit-testing` (emulator) | Default-deny, invite-only gate, owner/editor/viewer module grants, field/type validation |
| Device | Manual preview APK checklist (runbook) | Sign-in, theme, offline behaviour on a physical phone |

---

## 7. Module Authoring Checklist

Use the `new-module` skill (`.agents/skills/new-module/`). In short:
1. Write the PRD in `apps/mobile/docs/specs/<NN>-<module>.md` from the spec template and create its BoW via `new-bow`.
2. Define domain models extending `BaseEntity` + Zod schemas in `domain/`.
3. Define the repository interface, Firestore adapter, and contract test suite in `repositories/`; register the adapter in `src/core/di/repositories.ts`.
4. Add Firestore rules + rules tests for the new collection, and include the collection in `src/core/export/`.
5. Build hooks and UI, expose thin routes in `app/`, export the public API via `index.ts`, and run `pnpm verify`.
