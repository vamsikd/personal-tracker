# BOW-01: Mobile Application Architecture, Scaffold & First Sideload

- **Scope:** apps/mobile
- **Priority:** P0
- **Status:** In Progress
- **Spec:** N/A
- **Related ADRs:** [ADR-0001](../../../../docs/adr/0001-phased-zero-cost-architecture.md)
- **Created:** 2026-12-04
- **Last Updated:** 2026-12-04

## Session Handoff (Resume Here)

- **Last Completed:** Closed `BOW-00` (foundation docs, Level 1 System Architecture, `ADR-0001` Accepted, Design System, and initial Git commit).
- **Next Immediate Step:** Design Level 2 Mobile Application Architecture—finalize library choices (Expo Router, NativeWind + React Native Reusables vs. custom primitives, TanStack Query + local read cache, TanStack Form + Zod, Axios), modular folder structure, and per-module Repository contracts, then capture them in `ADR-0002` and `apps/mobile/AGENTS.md`.
- **Open Blockers / Decisions:** Confirm UI primitives choice for `ADR-0002` (NativeWind + React Native Reusables vs. pure NativeWind custom primitives).

## Goal & Definition of Done

Design the Level 2 mobile application architecture, scaffold the modular `apps/mobile` Expo TypeScript shell with dark/light theme support and Firebase Auth (Google Sign-In) + owner-UID Firestore security rules, and verify the first sideloaded APK on a physical Android device.

- [ ] `ADR-0002` (Mobile Stack & Modular Structure) authored and Accepted
- [ ] `apps/mobile/AGENTS.md` and `apps/mobile/docs/arch/` document folder layout, Repository boundary, and coding rules
- [ ] Expo + TypeScript app scaffolded in `apps/mobile` with NativeWind dark/light theme toggle in Settings
- [ ] Firebase Auth (Google Sign-In) + default-deny owner-UID `firestore.rules` verified working
- [ ] Code passes all phase verification checks (`tsc --noEmit`, `lint`, workspace boundary checks)
- [ ] `git status` verified clean with zero exposed secrets (`.env`, `google-services.json`, `*.apk` ignored)
- [ ] First Android preview APK built and sideloaded via `adb` onto a physical device

## Task Breakdown

### Phase 1: Level 2 Application Architecture & Governance

- [ ] Lock in mobile stack (`Expo Router`, `NativeWind`, UI primitives, `TanStack Query` + persistence, `TanStack Form + Zod`, `Axios`) and author `ADR-0002`
- [ ] Create `apps/mobile/AGENTS.md` extending root `AGENTS.md` (enforcing per-module repository boundary and design-system tokens)
- [ ] Document modular folder structure and repository pattern flow in `apps/mobile/docs/arch/` (with Mermaid diagrams)

### Phase 2: Expo Scaffold & App Shell

- [ ] Scaffold Expo + TypeScript workspace package under `apps/mobile` and verify `pnpm` workspace resolution
- [ ] Configure NativeWind with semantic Dark (default) / Light / System theme tokens from `docs/design/00-design-system.md`
- [ ] Implement base App Shell: bottom tab navigation (Modules + Settings), Theme toggle in Settings, and standard Loading/Empty/Error UI components

### Phase 3: Firebase Auth, Security Rules & First APK Sideload

- [ ] Configure `.env.example` and local Firebase Auth (Google Sign-In) exposing `getIdToken()`
- [ ] Write default-deny owner-UID `firestore.rules`
- [ ] Update `docs/runbooks/apk-build-sideload.md` with exact verified EAS/ADB commands
- [ ] Build preview APK, sideload to physical Android phone, and verify Google Sign-In + theme toggle end-to-end

## Verification Log

| Date       | Check / Command | Result | Notes |
| :--------- | :-------------- | :----- | :---- |
| 2026-12-04 | BoW initialized | Pass   | Created via `new-bow` skill; ready to start Phase 1 (`ADR-0002`). |

## Key Decisions & Notes

- Follows [ADR-0001](../../../../docs/adr/0001-phased-zero-cost-architecture.md): pure domain types (UUIDv4, ISO dates, integer paise) and per-module Repository interfaces so Phase 2 `.NET` + Neon migration needs zero UI rewrites.
- Expense Tracker will be built next in `BOW-02` as the first pluggable feature module inside this shell.
