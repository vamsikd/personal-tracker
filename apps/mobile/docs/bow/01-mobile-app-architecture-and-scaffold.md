# BOW-01: Mobile Application Architecture, Scaffold & First Sideload

- **Scope:** apps/mobile
- **Status & Priority:** Tracked in [book-of-work.md](../../../../docs/book-of-work.md)
- **Spec:** N/A
- **Related ADRs:** [ADR-0001](../../../../docs/adr/0001-phased-zero-cost-architecture.md), [ADR-0002](../../../../docs/adr/0002-mobile-app-architecture.md), [ADR-0003](../../../../docs/adr/0003-invite-only-onboarding-and-module-sharing.md)
- **Created:** 2026-12-04
- **Last Updated:** 2026-12-05

## Session Handoff (Resume Here)

- **Last Completed:** Completed `BOW-01` Phase 1 — switched git author email to GitHub `noreply`, amended initial commit, and committed all Phase 1 architecture, ADR (`ADR-0002`, `ADR-0003`), security, and governance docs.
- **Next Immediate Step:** Begin `BOW-01` Phase 2 — plan and scaffold the Expo (dev client) + TypeScript app in `apps/mobile`, verification tooling (`pnpm verify`, ESLint boundaries, Jest, `lefthook`, GitHub Actions CI), NativeWind theme tokens, and base App Shell.
- **Open Blockers / Decisions:** None.

## Goal & Definition of Done

Design the Level 2 mobile application architecture, scaffold the modular `apps/mobile` Expo TypeScript shell with dark/light theme support, mechanical verification tooling, Firebase Auth (Google Sign-In), invite-only onboarding + module-level family sharing (`viewer`/`editor`), and verify the first sideloaded APK on a physical Android device.

- [x] `ADR-0002` (Mobile Stack) & `ADR-0003` (Invite-Only Onboarding & Module Sharing) authored and Accepted
- [x] `apps/mobile/AGENTS.md` and `apps/mobile/docs/arch/` document folder layout, repository contract, access/grant model, token mapping, and coding rules
- [ ] Expo + TypeScript dev-client app scaffolded in `apps/mobile` with NativeWind dark/light/system theme toggle in Settings
- [ ] `pnpm verify` (type-check, ESLint + boundaries, Jest, gitleaks) passes locally and in GitHub Actions CI
- [ ] Firebase Auth (Google Sign-In), invite-only gate, Settings → Access & Family UI, and `firestore.rules` (owner/editor/viewer/uninvited) verified working and covered by rules unit tests
- [ ] `git status` verified clean with zero exposed secrets (`.env`, `google-services.json`, `*.apk` ignored) and commits authored with a `noreply` email
- [ ] First Android preview APK built and sideloaded via `adb` onto a physical device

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

- [ ] Scaffold Expo (dev client) + TypeScript workspace package under `apps/mobile` (`"name": "mobile"` in `apps/mobile/package.json` to match `pnpm --filter mobile`); add root `.npmrc` if Metro needs `node-linker=hoisted`; verify `pnpm` workspace resolution
- [ ] Record pinned versions (Expo SDK, React Native, NativeWind major, React Native Reusables, `@react-native-firebase/*`) in Key Decisions below
- [ ] Configure ESLint with `eslint-plugin-boundaries` / `no-restricted-imports` enforcing layer + module public-API rules
- [ ] Configure Jest (`jest-expo`) with a first test for `src/core/utils` (paise `en-IN` formatter, `DD MMM YYYY`)
- [ ] Add root `pnpm verify` script, `lefthook` pre-commit (`gitleaks`, lint-staged), and `.github/workflows/ci.yml` running `pnpm verify`; enable GitHub secret scanning + push protection
- [ ] Finalize the Commands table in `apps/mobile/AGENTS.md` to match real scripts
- [ ] Configure NativeWind CSS variables per the token mapping table (Dark default / Light / System)
- [ ] Implement base App Shell: bottom tabs (Modules + Settings), theme toggle, shared Skeleton/EmptyState/ErrorBanner/ConfirmDialog, `src/core/domain` (`BaseEntity`, `RepositoryError`)

### Phase 3: Firebase Auth, Invite-Only Family Access, Rules & First APK Sideload

- [ ] Add `apps/mobile/.env.example`, Zod-validated `src/core/config`, and `@react-native-firebase` + Google Sign-In exposing `getIdToken()` (register debug/release SHA-1 in Firebase console)
- [ ] Implement `src/core/access/` (invite allowlist check, `not-onboarded` locked screen, first-login activation, `members/{uid}.sharedModules` foreground check + in-app share-change alert dialog with safe personal-data preservation, `ModulePermission` resolution) and Owner-only **Settings → Access & Family** UI (invite Gmail, set `viewer`/`editor` per module, revoke)
- [ ] Write default-deny `firestore.rules` (`invites`, `members`, `users/{ownerUid}/moduleGrants`, `users/{ownerUid}/...`) with rules unit tests (`@firebase/rules-unit-testing` on the emulator covering owner, editor, viewer, non-granted, uninvited, and revoked)
- [ ] Update `docs/runbooks/apk-build-sideload.md` with exact verified EAS/Gradle/ADB commands
- [ ] Build preview APK, sideload to a physical phone, and verify Google Sign-In, invite gate, theme toggle, and offline restart behaviour end-to-end

## Verification Log

| Date       | Check / Command | Result | Notes |
| :--------- | :-------------- | :----- | :---- |
| 2026-12-04 | BoW initialized | Pass   | Created via `new-bow` skill; ready to start Phase 1 (`ADR-0002`). |
| 2026-12-04 | Architecture review applied | Pass | Docs-only update; relative links verified. |
| 2026-12-04 | Holistic doc consistency pass | Pass | Fixed OWNER_UID rule pinning, offline write/error contract, Windows EAS note, `ADR-0002` §5 link, contrast tokens, and rules/Quickstart sync. |
| 2026-12-04 | `ADR-0002` & `ADR-0003` accepted + SMS privacy guardrails | Pass | Added mid-flight share UX, On-Device SMS privacy guardrail, Android 13+ note, and updated `BOW-02` roadmap. |
| 2026-12-05 | `git status`, personal-email scan, `noreply` author check | Pass | Zero sensitive files or personal emails; initial commit amended to GitHub `noreply` and Phase 1 committed. |

## Key Decisions & Notes

- Follows [ADR-0001](../../../../docs/adr/0001-phased-zero-cost-architecture.md): pure domain types (UUIDv4, ISO dates, integer paise, `BaseEntity` fields) and per-module repository interfaces so a Phase 2 `.NET` + Neon swap needs zero screen rewrites.
- Phase 1 uses the Firestore native cache only; TanStack persistence is deferred to Phase 2 (ADR-0002 §4).
- **Pinned versions:** _to be recorded at scaffold time._
- Expense Tracker will be built next in `BOW-02` via the `new-module` skill; its spec (`apps/mobile/docs/specs/02-expense-tracker.md`) must include: JSON/CSV export, repository contract tests, opt-in per-device SMS Review Queue (zero `READ_SMS` / clear local drafts on `viewer` role), and internal/spouse transfer dismissal/tagging so transfers do not inflate household spend. Cross-phone joint-account/add-on-card duplicate detection is explicitly **Out of Scope** for MVP.
