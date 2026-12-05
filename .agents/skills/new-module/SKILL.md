---
name: new-module
description: >-
  Use this skill whenever adding a new feature module to apps/mobile (e.g.,
  expenses, mutual-funds): writing its spec/PRD, BoW, domain, repository,
  rules, tests, and UI.
---

# Add a New Mobile Feature Module

Follow this procedure for every new module under `apps/mobile/src/modules/<module-name>/`. Read `apps/mobile/AGENTS.md` and `apps/mobile/docs/arch/00-mobile-architecture.md` first.

## Steps

1. **Spec first:**
   - Read `docs/templates/spec-template.md` and write `apps/mobile/docs/specs/<NN>-<module-name>.md` (`NN` = the module's BoW number).
   - Strip `<!-- ... -->` guidance comments. Present the spec to the user and wait for approval before writing code.
2. **Book of Work:** Activate the `new-bow` skill to create `apps/mobile/docs/bow/<NN>-<module-name>.md` and link the spec in both the BoW and `docs/book-of-work.md`.
3. **Domain (`domain/`):** Define entities extending `BaseEntity` from `src/core/domain/` and matching Zod schemas. Plain primitives only (UUIDv4, ISO 8601, integer paise).
4. **Repository (`repositories/`):**
   - Define `<Module>Repository` (Promise-based, rejects only with `RepositoryError`, no realtime methods).
   - Write the shared contract test suite (`<module>.repository.contract.ts`) parameterized by adapter factory.
   - Implement the Firestore adapter (`users/{ownerUid}/<collection>`), resolving `ownerUid` from `src/core/access/` and mapping SDK/rule errors to `RepositoryError`; run the contract suite against the emulator.
   - Register the adapter in `src/core/di/repositories.ts`.
5. **Security & backup:** Add rules (default-deny, owner + `moduleGrants` `viewer`/`editor` checks, field/type validation) to `apps/mobile/firestore.rules`, add rules tests under `apps/mobile/tests/rules/`, and include the collection in `src/core/export/`.
6. **Hooks & UI:** Build TanStack Query hooks in `hooks/` and screens/forms in `ui/` (all four UI states, semantic token classes only, hide write controls when `ModulePermission === 'viewer'`). Add thin routes in `app/`. Export only the public API from `src/modules/<module-name>/index.ts`.
7. **Verify:** Run `pnpm verify` and `git status`, log results in the BoW Verification Log, and update the BoW Session Handoff.
