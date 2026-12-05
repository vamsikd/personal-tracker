# BOW-01: Mobile Application Architecture, Scaffold & First Sideload

- **Scope:** apps/mobile
- **Status & Priority:** Tracked in [book-of-work.md](../../../../docs/book-of-work.md)
- **Spec:** N/A
- **Related ADRs:** [ADR-0001](../../../../docs/adr/0001-phased-zero-cost-architecture.md), [ADR-0002](../../../../docs/adr/0002-mobile-app-architecture.md), [ADR-0003](../../../../docs/adr/0003-invite-only-onboarding-and-module-sharing.md)
- **Created:** 2026-12-04
- **Last Updated:** 2026-12-05

## Session Handoff (Resume Here)

- **Last Completed:** Completed `BOW-01` end-to-end — pinned Android Firebase BoM (`34.19.0`) via Expo config plugin, fixed NativeWind v5 `line-height` compilation by removing `inlineVariables: false` in `metro.config.js`, switched `ThemeProvider` to `VariableContextProvider`, verified Google Sign-In + Owner UID (`1BBADogOLYOhQlWPBLuklLaRqAD3`) + deployed `firestore.rules` on physical Android phone via Expo Dev Client, upgraded the App Shell to a reusable `<ModuleShell>` (`AppTopBar` + staggered 3-line hamburger + animated `AppDrawer` + module-specific Expense Tracker bottom tabs + grouped `Settings` / `Appearance` / `Family & Access` screens), built shared `@/components/ui` primitives, and authored `apps/mobile/docs/arch/01-react-component-guidelines.md`.
- **Next Immediate Step:** Begin `BOW-02` (Expense Tracker PRD & implementation via `new-module` skill).
- **Open Blockers / Decisions:** None. Update `EXPO_PUBLIC_OWNER_UID` in EAS `preview` / `development` env vars before cutting the next standalone preview APK.

## Goal & Definition of Done

Design the Level 2 mobile application architecture, scaffold the modular `apps/mobile` Expo TypeScript shell with dark/light theme support, mechanical verification tooling, Firebase Auth (Google Sign-In), invite-only onboarding + module-level family sharing (`viewer`/`editor`), and verify the first sideloaded APK on a physical Android device.

- [x] `ADR-0002` (Mobile Stack) & `ADR-0003` (Invite-Only Onboarding & Module Sharing) authored and Accepted
- [x] `apps/mobile/AGENTS.md` and `apps/mobile/docs/arch/` document folder layout, repository contract, access/grant model, token mapping, and coding rules
- [x] Expo + TypeScript dev-client app scaffolded in `apps/mobile` with NativeWind dark/light/system theme toggle in Settings
- [x] `pnpm verify` (type-check, ESLint + boundaries, Jest, gitleaks) passes locally and in GitHub Actions CI
- [x] Firebase Auth (Google Sign-In), invite-only gate, Settings → Family & Access UI, and `firestore.rules` (owner/editor/viewer/uninvited) verified working and covered by rules unit tests
- [x] `git status` verified clean with zero exposed secrets (`.env`, `google-services.json`, `*.apk` ignored) and commits authored with a `noreply` email
- [x] First Android APK (preview + Expo Dev Client) built on EAS and verified on a physical Android device

## Task Breakdown

### Phase 1: Level 2 Application Architecture & Governance

- [x] Lock in mobile stack and draft `ADR-0002`
- [x] Create `apps/mobile/AGENTS.md` extending root `AGENTS.md`
- [x] Document modular folder structure and repository flow in `apps/mobile/docs/arch/00-mobile-architecture.md` (with Mermaid diagrams)
- [x] Apply architecture review: native Firebase SDK, single-cache strategy, `BaseEntity` + `RepositoryError` contract, module public APIs, token mapping table, testing strategy
- [x] Add `docs/templates/spec-template.md` and `.agents/skills/new-module/SKILL.md`
- [x] Draft `ADR-0003` (Invite-Only Onboarding & Google-Doc-Style Module Sharing) and sync architecture/security/template docs
- [x] Owner accepts `ADR-0002` & `ADR-0003`
- [x] Switch git author email to GitHub `noreply` and commit Phase 1 docs

### Phase 2: Expo Scaffold, App Shell & Verification Tooling

- [x] Scaffold Expo (dev client) + TypeScript workspace package under `apps/mobile` (`"name": "mobile"` in `apps/mobile/package.json` to match `pnpm --filter mobile`); configure `nodeLinker: hoisted` in `pnpm-workspace.yaml` for Metro; verify `pnpm` workspace resolution
- [x] Record pinned versions (Expo SDK, React Native, NativeWind major, React Native Reusables, `@react-native-firebase/*` in Phase 3) in Key Decisions below
- [x] Configure ESLint with `eslint-plugin-boundaries` / `no-restricted-imports` enforcing layer + module public-API rules
- [x] Configure Jest (`jest-expo`) with a first test for `src/core/utils` (paise `en-IN` formatter, `DD MMM YYYY`)
- [x] Add root `pnpm verify` script, `lefthook` pre-commit (`gitleaks`, lint-staged), and `.github/workflows/ci.yml` running `pnpm verify`; enable GitHub secret scanning + push protection
- [x] Finalize the Commands table in `apps/mobile/AGENTS.md` to match real scripts
- [x] Configure NativeWind CSS variables per the token mapping table (Dark default / Light / System)
- [x] Implement base App Shell: bottom tabs (Modules + Settings), theme toggle, shared Skeleton/EmptyState/ErrorBanner/ConfirmDialog, `src/core/domain` (`BaseEntity`, `RepositoryError`)

### Phase 3: Firebase Auth, Invite-Only Family Access, Rules & First APK Sideload

- [x] Add `apps/mobile/.env.example`, Zod-validated `src/core/config`, and `@react-native-firebase` + Google Sign-In exposing `getIdToken()` (register debug/release SHA-1 in Firebase console during sideload)
- [x] Implement `src/core/access/` (invite allowlist check, `not-onboarded` locked screen, first-login activation, `members/{uid}.sharedModules` foreground check + in-app share-change alert dialog with safe personal-data preservation, `ModulePermission` resolution) and Owner-only **Settings → Access & Family** UI (invite Gmail, set `viewer`/`editor` per module, revoke)
- [x] Write default-deny `firestore.rules` (`invites`, `members`, `users/{ownerUid}/moduleGrants`, `users/{ownerUid}/...`) with rules unit tests (`@firebase/rules-unit-testing` on the emulator covering owner, editor, viewer, non-granted, uninvited, and revoked)
- [x] Update `docs/runbooks/apk-build-sideload.md` with exact verified EAS/Gradle/ADB commands
- [x] Build APK via EAS, sideload to a physical phone, deploy pinned `firestore.rules`, and verify Google Sign-In, invite gate, Owner workspace, theme toggle, and module shell end-to-end

## Verification Log

| Date       | Check / Command | Result | Notes |
| :--------- | :-------------- | :----- | :---- |
| 2026-12-04 | BoW initialized | Pass   | Created via `new-bow` skill; ready to start Phase 1 (`ADR-0002`). |
| 2026-12-04 | Architecture review applied | Pass | Docs-only update; relative links verified. |
| 2026-12-04 | Holistic doc consistency pass | Pass | Fixed OWNER_UID rule pinning, offline write/error contract, Windows EAS note, `ADR-0002` §5 link, contrast tokens, and rules/Quickstart sync. |
| 2026-12-04 | `ADR-0002` & `ADR-0003` accepted + SMS privacy guardrails | Pass | Added mid-flight share UX, On-Device SMS privacy guardrail, Android 13+ note, and updated `BOW-02` roadmap. |
| 2026-12-05 | `git status`, personal-email scan, `noreply` author check | Pass | Zero sensitive files or personal emails; initial commit amended to GitHub `noreply` and Phase 1 committed. |
| 2026-12-05 | `pnpm verify` (`typecheck`, `lint`, `test`, `secrets:scan`) | Pass | `tsc --noEmit` clean, ESLint + boundaries clean (negative tests verified), Jest 3/3 suites (12/12 tests), `gitleaks` v8.30.1 zero leaks. |
| 2026-12-05 | `expo export --platform android --clear` + GitHub secret scanning check | Pass | Android Hermes bundle (3,599 modules, 6.2 MB) built cleanly with NativeWind v5 + Tailwind v4 (`lightningcss@1.30.1`); GitHub secret scanning & push protection verified enabled. |
| 2026-12-05 | `pnpm verify` + `pnpm --filter mobile test:rules` + Android bundle (Phase 3) | Pass | `tsc --noEmit`, ESLint + boundaries, Jest 5/5 suites (23/23 tests), `gitleaks` zero leaks, Firestore emulator rules suite 5/5 tests green, and Android Hermes bundle (3,827 modules, 7.2 MB) built cleanly. |
| 2026-12-05 | Physical Android device verification + `pnpm verify` + `test:rules` (Wrap-up) | Pass | EAS Android `development` + `preview` APKs built with `withFirebaseBom` (`34.19.0`); NativeWind v5 `leading-*` layout fixed; `OWNER_UID` pinned & deployed to Firebase Spark; Google Sign-In, Owner workspace, Dark/Light/System theme, `ModuleShell` drawer/tabs, and reusable UI primitives verified on physical phone; `tsc`, `eslint`, Jest (23/23), rules tests (5/5), and `gitleaks` all green. |

## Key Decisions & Notes

- Follows [ADR-0001](../../../../docs/adr/0001-phased-zero-cost-architecture.md): pure domain types (UUIDv4, ISO dates, integer paise, `BaseEntity` fields) and per-module repository interfaces so a Phase 2 `.NET` + Neon swap needs zero screen rewrites.
- Phase 1 uses the Firestore native cache only; TanStack persistence is deferred to Phase 2 (ADR-0002 §4).
- **Pinned versions (Phase 2 scaffold):**
  - Android application ID: `com.vamsikd.personaltracker.app` (scheme `personaltracker`)
  - `expo@58.1.1`, `react-native@0.88.1`, `react@19.3.0`, `expo-router@58.0.34`, `expo-dev-client@58.0.22`
  - `nativewind@5.0.0-rc.2`, `react-native-css@4.0.0-rc.1`, `tailwindcss@4.3.5`, `lightningcss@1.30.1` *(pinned via `pnpm-workspace.yaml` override for `react-native-css` visitor compatibility)*
  - `@tanstack/react-query@5.108.4`, `zod@4.6.7`, `@rn-primitives/portal@1.5.3`, `lucide-react-native@0.562.0`
  - `jest@30.5.2`, `jest-expo@58.0.16`, `eslint@9.39.5`, `eslint-config-expo@58.0.4`, `eslint-plugin-boundaries@5.0.1`, `lefthook@2.2.4`
  - `@react-native-firebase/app@27.2.0`, `@react-native-firebase/auth@27.2.0`, `@react-native-firebase/firestore@27.2.0`, `@react-native-google-signin/google-signin@17.0.0`, `@firebase/rules-unit-testing@6.0.0`
- **EAS / NativeWind v5 / Shell wrap-up decisions:**
  - Added `apps/mobile/plugins/withFirebaseBom.js` pinning Firebase Android BoM to `34.19.0` to avoid Kotlin 2.4 metadata mismatch against Expo SDK 58 Kotlin 2.2.
  - Removed `inlineVariables: false` from `apps/mobile/metro.config.js` so `leading-*` (`calc(var(--spacing) * N)`) folds statically instead of multiplying by `fontSize` at runtime; migrated `ThemeProvider` to `VariableContextProvider`.
  - Standardized component composition via `apps/mobile/docs/arch/01-react-component-guidelines.md`, `@/components/ui` primitives (`Avatar`, `BrandMark`, `GroupedSection`, `ListRow`, `ProfileRow`, `ScreenHeader`, `SectionCard`, `SegmentedControl`, `TextField`), custom `PT` app icon (`apps/mobile/assets/icon.png` + `adaptive-icon.png`), and `<ModuleShell>` (top bar with Personal/Family mode, staggered 3-line hamburger + animated drawer, module-specific bottom tabs).
- Expense Tracker will be built next in `BOW-02` via the `new-module` skill; its spec (`apps/mobile/docs/specs/02-expense-tracker.md`) must include: JSON/CSV export, repository contract tests, opt-in per-device SMS Review Queue (zero `READ_SMS` / clear local drafts on `viewer` role), and internal/spouse transfer dismissal/tagging so transfers do not inflate household spend. Cross-phone joint-account/add-on-card duplicate detection is explicitly **Out of Scope** for MVP.
