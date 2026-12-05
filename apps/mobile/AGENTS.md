# Mobile App AI Constitution (`apps/mobile`)

This file extends the repository root `AGENTS.md` for all work inside `apps/mobile/`. It specializes React Native / Expo conventions and **never** relaxes root Section 3 (Public Repository Security).

## 1. Stack & Library Boundaries (Per `ADR-0002`)

- **Framework & Routing:** Expo + TypeScript (`strict: true`) + **Expo Router** on an Expo Dev Client (`app/` holds thin route entrypoints only—business logic lives in `src/`).
- **Firebase:** `@react-native-firebase/*` (native SDK) + `@react-native-google-signin/google-signin`. **Never** add the Firebase JS SDK (`firebase`).
- **Styling & UI:** **NativeWind** + **React Native Reusables** under `src/components/ui/` + `@react-native-community/datetimepicker`.
- **Data & Forms:** **TanStack Query** (Phase 1: in-memory only, no persistence), **TanStack Form + Zod**, **Axios** (Phase 2 HTTP adapter only).
- **No Unapproved Libraries:** Never introduce alternative state managers, CSS-in-JS kits, or paid SDKs without a new ADR. Pinned versions are recorded in BOW-01 Key Decisions.

## 2. Layering & Zero-Rework Rules

Full contract, folder tree, and diagrams: [docs/arch/00-mobile-architecture.md](docs/arch/00-mobile-architecture.md). Non-negotiables:

- `app/`, `src/components/`, `modules/*/ui/`, and `modules/*/hooks/` MUST NOT import `@react-native-firebase/*` or `axios`; only adapters in `modules/*/repositories/` and `src/core/` may.
- Cross-module imports go **only** through `src/modules/<module>/index.ts` (no deep imports into sibling modules).
- Domain types use plain primitives only: UUIDv4 ids, ISO 8601 strings, **integer paise** for `₹`, plus base fields `createdByUid`, `createdAt`, `updatedAt`, `deletedAt`, `schemaVersion`.
- Repository methods are Promise-based and reject only with `RepositoryError` (adapters `await` SDK/HTTP writes so rule rejections surface cleanly and contract tests stay deterministic; hooks use TanStack Query `networkMode: 'offlineFirst'` + optimistic updates for instant offline UX).
- Respect `ModulePermission` (`owner` | `editor` | `viewer` | `none`) from `src/core/access/`: hide write actions (`+ Add`, `Edit`, `Delete`) for `'viewer'` and omit `'none'` modules from navigation (enforcement is always backed by `firestore.rules` / `.NET` policies).
- Obtain Firebase ID tokens only via `src/core/auth/` (`getIdToken()`); never persist raw JWTs.

## 3. UI/UX, Design System & Component Composition

- Follow [docs/design/00-design-system.md](../../docs/design/00-design-system.md) (visual tokens & UX) and [docs/arch/01-react-component-guidelines.md](docs/arch/01-react-component-guidelines.md) (component hierarchy, `ModuleShell`, composition over duplication, React 19 hooks).
- Compose screens from `@/components/ui` and `@/components/shell` using only semantic tokens—never hardcode hex/rgba colors or duplicate shell, pill, row, or input layouts.
- Every data-driven screen handles Loading (skeleton), Empty, Error/Offline (banner + Retry), and confirm dialogs for destructive actions.

## 4. Testing & Verification

- New domain logic ships with Jest tests; every new repository adapter must pass the module's shared **repository contract test suite**; Firestore rule changes must pass rules unit tests (emulator).
- Before completing any mobile task, run `pnpm verify` from the repo root (type-check, lint/boundaries, tests, gitleaks) and `git status`. Keep `apps/mobile/.env.example` updated with empty placeholders when adding config keys.

## 5. Commands

| Purpose | Command (from repo root) |
| :------ | :----------------------- |
| Full verification | `pnpm verify` |
| Start dev client | `pnpm --filter mobile start` |
| Run Android dev build | `pnpm --filter mobile android` |
| Type-check | `pnpm --filter mobile typecheck` |
| Lint (incl. boundaries) | `pnpm --filter mobile lint` |
| Unit + contract tests | `pnpm --filter mobile test` |
| Secret scan (`gitleaks`) | `pnpm secrets:scan` |
| Firestore emulator + rules tests | `pnpm --filter mobile test:rules` |
| Build preview APK | see [apk-build-sideload.md](../../docs/runbooks/apk-build-sideload.md) |
