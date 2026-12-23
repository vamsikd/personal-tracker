# Phase 1 — Native Foundation PR (Conditional)

Shared procedure to isolate all cross-feature native Android/Expo changes in one upfront PR so JS/TS stories hot-reload cleanly over Metro.

## When to Run vs. Skip

- **Run** if the Feature's **Native Footprint** requires native changes (native packages, Expo config plugins, Android permissions/Gradle/ProGuard, or native modules) **and** no Native Foundation story is already `CLOSED`.
- **Skip completely** if `Native Footprint: None`, the Native Foundation story is already `CLOSED`, or the Feature is backend-only (`apps/api` / `apps/services`).

## Procedure

1. Cut a branch from `main` (e.g., `feat/bow-nn-native-foundation`) and implement **all** native changes across the feature in this single PR.
2. If `BOW-NN` in [docs/book-of-work.md](../../../docs/book-of-work.md) is still `Planned`, update its `Status` to `In Progress` and `Last Updated` to today's date (`YYYY-MM-DD`) in this PR.
3. Run local gates from repo root:
   - `pnpm verify`
   - `pnpm --filter mobile test:rules` (if rules changed)
   - `git status` (verify clean and no untracked secrets)
4. **Pre-Commit Review Gate:** Run [04-pre-commit-review-gate.md](./04-pre-commit-review-gate.md) using the active review mode before committing, pushing, or opening a PR.
5. Commit with Conventional Commits (`feat(mobile): ...`, body `Refs: BOW-NN, #<feature-issue>` — and include `Closes #<native-story-issue>` if tracked as a `[Story] Native foundation: ...` sub-issue), push, and open a PR against `main`.
6. Wait for green CI (`.github/workflows/ci.yml`), get user approval, and squash-merge to `main`.
7. **Dev Client Rebuild Gate:** Build and install an updated Expo Dev Client APK (`eas build --platform android --profile development` or local `pnpm --filter mobile android`) on the physical device before starting JS stories so subsequent stories hot-reload cleanly over Metro.
