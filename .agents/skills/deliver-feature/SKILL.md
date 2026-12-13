---
name: deliver-feature
description: >-
  Use this skill whenever delivering a feature end-to-end from a Markdown spec or
  brief containing a feature and user stories (sub-issues): reviewing and refining
  stories, creating GitHub Issues and updating the Master Book of Work, isolating
  native changes in an initial PR, delivering story-by-story PRs with verification,
  running feature-level E2E sign-off, bumping versions, and tagging a release for
  the EAS preview APK.
---

# Deliver Feature End-to-End

Follow this 6-phase workflow whenever the user provides a Markdown feature/stories file to implement, track, verify, and ship end-to-end in `personal-tracker`.

## Phase 0 — Pre-Flight & Holistic Review (Before Touching GitHub or Code)

1. **Locate inputs & read constraints:**
   - Confirm the input Markdown feature/stories file is provided; if missing, stop and ask for it.
   - Read [docs/book-of-work.md](../../../docs/book-of-work.md), [AGENTS.md](../../../AGENTS.md), and [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md) (when `apps/mobile` is in scope), plus any existing module specs or ADRs for the target domain.
   - Check [docs/book-of-work.md](../../../docs/book-of-work.md) for an existing `In Progress` item (only **one** item may be `In Progress` at a time unless explicitly overridden by the user).
   - Confirm `git status` is clean on latest `main`.
2. **Holistic review & refinement:**
   - Review the Feature and all Stories together against the codebase and repo constitution:
     - Catch gaps, overlaps, missing UI states (Loading, Empty, Error/Offline, Light/Dark themes), `ModulePermission` (`owner` | `editor` | `viewer` | `none`) gating, Firestore rules/indexes, `₹0` infrastructure budget / ADR triggers (use `new-adr`), and public-repo PII/secret risks.
     - Extract **all cross-feature native changes** upfront (native npm dependencies, Expo config plugins, `app.config.ts` permissions/Gradle/ProGuard, Kotlin/Swift code under `apps/mobile/modules/`).
     - Sequence stories by dependency (domain, schema, security rules, and repositories before hooks/UI).
     - Keep each issue high-level with **minimum-necessary technical context** (affected modules/layers, contracts/rules touched, constraints, and testable acceptance criteria) so an agent can implement cleanly without over-prescribing line-by-line code.
3. **Approval gate:**
   - Present any proposed adjustments, extracted native scope, and story execution order to the user and **wait for explicit approval** before creating GitHub issues.

## Phase 1 — GitHub Issues & Master Book of Work

Follow [new-bow](../new-bow/SKILL.md) and [github-cli.md](../../rules/github-cli.md) (`gh` CLI only; never include personal emails, real amounts, card/account digits, or raw bank SMS).

1. **Ensure parent Module Epic exists** (`type:epic`) in GitHub and in the **Module Epics (GitHub)** table of [docs/book-of-work.md](../../../docs/book-of-work.md).
2. **Create the Feature Issue (`BOW-NN`):**
   - Use `type:feature` matching `.github/ISSUE_TEMPLATE/feature.yml` (`BOW-NN: <Title>`).
   - Link the Feature as a GitHub Sub-issue under its Module Epic (`gh api --method POST repos/vamsikd/personal-tracker/issues/<epic-num>/sub_issues -F sub_issue_id=<feature-db-id>`).
3. **Create Story Sub-issues:**
   - Create each approved story as a `type:story` issue matching `.github/ISSUE_TEMPLATE/story.yml` (`[Story] <Title>`) with concise technical context and acceptance criteria.
   - Link each Story as a GitHub Sub-issue under the Feature Issue.
4. **Update `docs/book-of-work.md`:**
   - Add the `BOW-NN` row under **Active & Planned Workboard** with `Status: In Progress`, linking the GitHub Feature Issue (`#N`), parent Epic, and durable Spec under `apps/<app>/docs/specs/` (if created).
   - **Single Source of Truth (`BOW-10+` rule):** Do **not** create a duplicate Markdown checklist file under `docs/bow/` — the GitHub Feature Issue and its native Sub-issues own the live story list. (If the user explicitly overrides this rule and requests a local BoW pointer file, keep it strictly to a 1-line-per-story link list referencing `#S` and never duplicate acceptance criteria.)
   - Commit the `docs/book-of-work.md` update cleanly (either in a small setup PR or bundled into the Phase 2 PR).

## Phase 2 — Native Foundation PR (Conditional — Skip if 100% JS/TS)

If **any** story requires native changes (native packages, Expo config plugins, Android permissions/Gradle/ProGuard, or native modules):

1. Cut a branch from `main` (e.g., `feat/bow-nn-native-foundation`) and implement **all** native changes across the feature in this single PR.
2. Run local gates from repo root:
   - `pnpm verify`
   - `pnpm --filter mobile test:rules` (if rules changed)
   - `git status` (verify clean and no untracked secrets)
3. Commit with Conventional Commits (`feat(mobile): ...`, body `Refs: BOW-NN, #<feature-issue>`), push, and open a PR against `main`.
4. Wait for green CI (`.github/workflows/ci.yml`), get user approval, and squash-merge to `main`.
5. **Dev Client Rebuild Gate:** Build and install an updated Expo Dev Client APK (`eas build --platform android --profile development` or local `pnpm --filter mobile android`) on the physical device before starting JS stories so subsequent stories hot-reload cleanly over Metro.

If no story needs native changes, skip Phase 2 completely.

## Phase 3 — Story-by-Story Delivery Loop (One Branch & PR per Story)

For each Story Sub-issue `#S` in dependency order:

1. Sync `main` (`git checkout main; git pull`) and cut a short-lived branch (`feat/bow-nn-<story-slug>`).
2. Implement **only** that story's scope following [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md) (layer boundaries, semantic tokens, unit/contract tests, and `apps/mobile/firestore.rules` + rules tests if schema or access changed).
3. Run verification from repo root:
   - `pnpm verify`
   - `pnpm --filter mobile test:rules` (when rules or repositories changed)
   - `git status`
4. **Dev Validation:**
   - If `firestore.rules` changed, deploy rules (`firebase deploy --only firestore:rules`) before physical-device testing.
   - For UI or device-facing stories, wait for user confirmation on the Dev Client (`pnpm --filter mobile start`) in **Light & Dark** themes. (Pure domain/test-only stories may note automated verification and defer UI checks to their consuming UI story.)
   - Route any findings surfaced during validation through **Validation Triage** below before merging.
5. Commit with Conventional Commits (`feat(mobile): ...`, body `Refs: BOW-NN, #<feature-issue>`), push, and open a PR (`Closes #<story-issue>`, `Refs: BOW-NN, #<feature-issue>`).
6. Wait for green CI (`ci.yml`), get user confirmation, squash-merge to `main` (auto-closing `#S`), pull `main`, and delete the merged branch.

## Validation Triage (During Phase 3 & Phase 4)

Reason about each finding with the user before creating an issue—never log every tiny fix as a GitHub issue by default:

| Finding Type | Action | GitHub Issue |
| :--- | :--- | :--- |
| **Simple / in-scope fix** (obvious bug in active PR, spacing/token tweak, minor edge case) | Fix immediately inside the current Story PR, re-verify, and merge. | None |
| **Approach change, confusing UX, or cross-story bug** (non-trivial or would bloat/muddy the active PR) | Create a `type:bug` (matching `.github/ISSUE_TEMPLATE/bug.yml`) or `type:story` sub-issue directly under the **Feature (`BOW-NN`)** (preserve 3-tier `Epic -> Feature -> Story/Bug` hierarchy—never nest bugs under a Story), citing `Found during validation of #S`. Tackle next if blocking downstream stories, or in a **Polish / Stabilization pass** at the end of Phase 3 using the same one-branch-per-PR loop. | Sub-issue under **Feature** |
| **Unrelated / nice-to-have** (pre-existing defect or future idea that should not block this release) | Log under the **parent Module Epic** backlog so it does not stall the current release. | Sub-issue under **Epic** |

## Phase 4 — Feature-Level E2E Validation & Release-Prep PR

1. Pull latest `main` after all Story and Feature-scoped Bug/Polish PRs merge, verify **zero open `type:bug` or `type:story` sub-issues remain under the Feature Issue** (move any deferred non-blocking item under the parent Module Epic first), and run full automated gates (`pnpm verify`, `pnpm --filter mobile test:rules`, `git status`).
2. Present a concise **Feature E2E Checklist** for user verification on a physical Android device (triage any new E2E findings via **Validation Triage** above before sign-off):
   - End-to-end cross-story user journeys
   - Light & Dark themes
   - Offline / airplane-mode restart resilience
   - Owner vs. `viewer` / `editor` permissions (if applicable) and deployed Firestore rules
3. **Wait for explicit user sign-off** before closing out.
4. Cut a **Release-Prep PR** from `main` (e.g., `chore/release-vX.Y.Z-bow-nn`) that:
   - Bumps `version` in **both** `apps/mobile/package.json` and `apps/mobile/app.config.ts` (e.g., `0.1.0` -> `0.2.0`).
   - Increments integer `android.versionCode` in `apps/mobile/app.config.ts` (required by Android for clean upgrades; `eas.json` uses `"appVersionSource": "local"`, and `app.config.ts` defaults to `1` when omitted, so `0.2.0` sets `versionCode: 2`).
   - Moves `BOW-NN` in [docs/book-of-work.md](../../../docs/book-of-work.md) from **Active & Planned Workboard** to **Completed Work** with today's date (`YYYY-MM-DD`).
5. Wait for green CI (`ci.yml`), squash-merge to `main`, and close the GitHub Feature Issue (`gh issue close <feature-num> --comment "Completed in vX.Y.Z"`).

## Phase 5 — Tag, Push & Preview APK Build

1. Pull merged `main` and confirm `HEAD` is clean and CI is green.
2. **Explicit Confirmation Gate:** Confirm the exact annotated tag (`vX.Y.Z`) and commit SHA with the user **before** pushing, because pushing any `v*.*.*` tag immediately triggers `.github/workflows/eas-build-preview.yml` (EAS free-tier build).
3. Create and push the annotated tag using PowerShell-safe commands:
   ```powershell
   git tag -a vX.Y.Z -m "Release vX.Y.Z — BOW-NN: <Title>"
   git push origin vX.Y.Z
   ```
4. Monitor the triggered GitHub Actions run (`gh run list --workflow eas-build-preview.yml`, then `gh run watch <run-id>`) and share the resulting EAS preview APK build link.
5. Remind the user to sideload via USB `adb install -r` per [apk-build-sideload.md](../../../docs/runbooks/apk-build-sideload.md) and smoke-test the preview APK.

## Guardrails & References

- **Constitution & Security:** [AGENTS.md](../../../AGENTS.md), [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md), [01-security-model.md](../../../docs/arch/01-security-model.md) (use a GitHub `noreply` author email; zero secrets or PII in commits or issues).
- **BoW & GitHub Rules:** [new-bow](../new-bow/SKILL.md), [docs-templates.md](../../rules/docs-templates.md), [github-cli.md](../../rules/github-cli.md).
- **Shell & Builds:** Use Windows PowerShell-compatible commands; follow [apk-build-sideload.md](../../../docs/runbooks/apk-build-sideload.md) for EAS & `adb` sideloading.
