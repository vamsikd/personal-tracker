# Phase 2 — Story-by-Story Branch, Verification & PR Loop

Shared procedure executed once per remaining `OPEN` Story Sub-issue `#S` in dependency order (one short-lived branch and PR per Story).

## Procedure

1. Sync `main` (`git checkout main; git pull`) and cut a short-lived branch (`feat/bow-nn-<story-slug>`).
2. If Phase 1 was skipped and `BOW-NN` in [docs/book-of-work.md](../../../docs/book-of-work.md) is still `Planned`, include updating `Status` to `In Progress` and `Last Updated` to today's date (`YYYY-MM-DD`) in this first Story PR.
3. **Shift-left standards & implement `#S`'s scope only:**
   - First, read every matching canonical standards doc in [standards-map.md](../standards-map.md) for the files `#S` will touch (e.g., React component, design system, Kotlin Android, or `.NET` API guidelines) **before** writing code.
   - **`deliver-feature` (autonomous):** Implement `#S` following those loaded standards (layer boundaries, semantic tokens, unit/contract tests, and `apps/mobile/firestore.rules` + rules tests if schema or access changed).
   - **`lets-deliver-feature` (collaborative):** Execute [pair-holistic-loop.md](../../skills/lets-deliver-feature/references/pair-holistic-loop.md) slice-by-slice until all slices for `#S` are complete.
4. Run verification gates from repo root based on touched scope:
   - **Always:** `pnpm verify` and `git status`.
   - **Mobile rules or repositories changed:** `pnpm --filter mobile test:rules`.
   - **`.NET` (`apps/api/**` or `apps/services/**`) changed:** `dotnet restore <solution>`, `dotnet build <solution> --configuration Release --no-restore`, and `dotnet test <solution> --configuration Release --no-build`.
5. **Dev Validation:**
   - If `firestore.rules` changed, deploy rules (`firebase deploy --only firestore:rules`) before physical-device testing.
   - For UI or device-facing stories, wait for user confirmation on the Dev Client (`pnpm --filter mobile start`) in **Light & Dark** themes. (Pure domain, backend, or test-only stories may note automated verification and defer UI checks to their consuming UI story.)
   - Route any findings surfaced during validation through [05-validation-triage.md](./05-validation-triage.md) before merging.
6. **Pre-Commit Review Gate:** After verification and validation, run [04-pre-commit-review-gate.md](./04-pre-commit-review-gate.md) using the active review mode before committing, pushing, or opening a PR.
7. Commit with Conventional Commits (`feat(<scope>): ...`, body `Refs: BOW-NN, #<feature-issue>`), push, and open a PR (`Closes #<story-issue>`, `Refs: BOW-NN, #<feature-issue>`).
8. Wait for green CI (`ci.yml`), get user confirmation, squash-merge to `main` (auto-closing `#S`), pull `main`, and delete the merged branch.
