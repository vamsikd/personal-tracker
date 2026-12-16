---
name: deliver-feature
description: >-
  Use this skill whenever delivering a planned feature end-to-end from a BOW-NN
  ID or GitHub Feature Issue #N: loading the Feature and its Story sub-issues
  from GitHub, isolating native changes in an initial PR (when present),
  delivering story-by-story PRs with verification, validation triage, and
  parameter-driven --auto-review / --manual-review standards gates, running
  feature-level E2E sign-off, bumping versions, and tagging a release for the EAS
  preview APK.
---

# Deliver Feature End-to-End

Follow this 5-phase workflow whenever the user provides a planned `BOW-NN` ID or GitHub Feature Issue `#N` to implement, verify, and ship end-to-end in `personal-tracker`.

## Phase 0 — Load Feature Context & Pre-Flight

1. **Validate inputs, review mode & redirect unplanned briefs:**
   - Confirm the user provided a `BOW-NN` ID or GitHub Feature Issue `#N`.
   - Parse the optional review flag: `--auto-review` or `--manual-review` (defaulting to `--manual-review` when omitted; the user may also switch modes mid-feature).
   - If they instead provided a rough idea, one-liner, or unplanned Markdown brief, **stop and direct them to run [plan-feature](../plan-feature/SKILL.md) first** so requirements, GitHub issues, and `docs/book-of-work.md` are locked in before coding.
2. **Fetch Feature & Sub-issues from GitHub:**
   - Read the Feature Issue (`gh issue view <feature-num>`) and all its Sub-issues (`gh api repos/vamsikd/personal-tracker/issues/<feature-num>/sub_issues`).
   - Read [docs/book-of-work.md](../../../docs/book-of-work.md), [AGENTS.md](../../../AGENTS.md), and [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md) (when `apps/mobile` is in scope), plus any Spec (`apps/<app>/docs/specs/...`) or ADRs linked on the Feature or BoW row.
3. **WIP=1, Status & Clean Tree Gate:**
   - Confirm no *other* `BOW-NN` is currently `In Progress` in [docs/book-of-work.md](../../../docs/book-of-work.md) (unless explicitly overridden by the user).
   - If this `BOW-NN` is still `Planned`, plan to flip it to `Status: In Progress` (with today's `Last Updated` date `YYYY-MM-DD`) inside the very first delivery PR (Phase 1 if native changes exist, otherwise the first Story PR in Phase 2).
   - Confirm `git status` is clean on latest `main`.
4. **Mid-Feature Resume & Execution Confirmation:**
   - Partition the Feature's Sub-issues into `CLOSED` (skipped automatically when resuming) and `OPEN` (remaining work in dependency order).
   - Inspect the Feature's **Native Footprint** (and check whether an open `[Story] Native foundation: ...` sub-issue exists).
   - Present a brief summary of the remaining `OPEN` stories in execution order, whether Phase 1 (Native Foundation PR) is required, and the active review mode (`--auto-review` or `--manual-review`), then confirm with the user before cutting the first branch.

## Phase 1 — Native Foundation PR (Conditional — Skip if 100% JS/TS)

If the Feature's **Native Footprint** requires native changes (native packages, Expo config plugins, Android permissions/Gradle/ProGuard, or native modules) **and** no Native Foundation story is already `CLOSED`:

1. Cut a branch from `main` (e.g., `feat/bow-nn-native-foundation`) and implement **all** native changes across the feature in this single PR.
2. If `BOW-NN` in [docs/book-of-work.md](../../../docs/book-of-work.md) is still `Planned`, update its `Status` to `In Progress` and `Last Updated` to today's date (`YYYY-MM-DD`) in this PR.
3. Run local gates from repo root:
   - `pnpm verify`
   - `pnpm --filter mobile test:rules` (if rules changed)
   - `git status` (verify clean and no untracked secrets)
4. **Pre-Commit Review Gate:** Run the [Pre-Commit Review Gate](#pre-commit-review-gate---auto-review----manual-review) using the active review mode before committing, pushing, or opening a PR.
5. Commit with Conventional Commits (`feat(mobile): ...`, body `Refs: BOW-NN, #<feature-issue>` — and include `Closes #<native-story-issue>` if tracked as a `[Story] Native foundation: ...` sub-issue), push, and open a PR against `main`.
6. Wait for green CI (`.github/workflows/ci.yml`), get user approval, and squash-merge to `main`.
7. **Dev Client Rebuild Gate:** Build and install an updated Expo Dev Client APK (`eas build --platform android --profile development` or local `pnpm --filter mobile android`) on the physical device before starting JS stories so subsequent stories hot-reload cleanly over Metro.

If `Native Footprint: None` or the Native Foundation story is already `CLOSED`, skip Phase 1 completely.

## Phase 2 — Story-by-Story Delivery Loop (One Branch & PR per Story)

For each remaining `OPEN` Story Sub-issue `#S` in dependency order:

1. Sync `main` (`git checkout main; git pull`) and cut a short-lived branch (`feat/bow-nn-<story-slug>`).
2. If Phase 1 was skipped and `BOW-NN` in [docs/book-of-work.md](../../../docs/book-of-work.md) is still `Planned`, include updating `Status` to `In Progress` and `Last Updated` to today's date (`YYYY-MM-DD`) in this first Story PR.
3. Implement **only** that story's scope following [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md) (layer boundaries, semantic tokens, unit/contract tests, and `apps/mobile/firestore.rules` + rules tests if schema or access changed).
4. Run verification from repo root:
   - `pnpm verify`
   - `pnpm --filter mobile test:rules` (when rules or repositories changed)
   - `git status`
5. **Dev Validation:**
   - If `firestore.rules` changed, deploy rules (`firebase deploy --only firestore:rules`) before physical-device testing.
   - For UI or device-facing stories, wait for user confirmation on the Dev Client (`pnpm --filter mobile start`) in **Light & Dark** themes. (Pure domain/test-only stories may note automated verification and defer UI checks to their consuming UI story.)
   - Route any findings surfaced during validation through **Validation Triage** below before merging.
6. **Pre-Commit Review Gate:** After verification and validation, run the [Pre-Commit Review Gate](#pre-commit-review-gate---auto-review----manual-review) using the active review mode before committing, pushing, or opening a PR.
7. Commit with Conventional Commits (`feat(mobile): ...`, body `Refs: BOW-NN, #<feature-issue>`), push, and open a PR (`Closes #<story-issue>`, `Refs: BOW-NN, #<feature-issue>`).
8. Wait for green CI (`ci.yml`), get user confirmation, squash-merge to `main` (auto-closing `#S`), pull `main`, and delete the merged branch.

## Pre-Commit Review Gate (--auto-review | --manual-review)

### Step A — Automated Standards Self-Review (Runs in BOTH `--auto-review` and `--manual-review`)

1. Inspect changed files (`git status --short` and `git diff --name-only`) and dynamically load every matching standards doc that exists in the repository:

   | Changed File Scope | Standards Docs to Check |
   | :--- | :--- |
   | All changes (always) | [AGENTS.md](../../../AGENTS.md), [01-security-model.md](../../../docs/arch/01-security-model.md) |
   | `apps/mobile/app/**`, `apps/mobile/src/**` | [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md), [00-mobile-architecture.md](../../../apps/mobile/docs/arch/00-mobile-architecture.md), [01-react-component-guidelines.md](../../../apps/mobile/docs/arch/01-react-component-guidelines.md), [00-design-system.md](../../../docs/design/00-design-system.md) |
   | `apps/mobile/modules/**/android/**`, `apps/mobile/plugins/**` | [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md), `apps/mobile/docs/arch/02-kotlin-android-guidelines.md` (when present) |
   | `apps/mobile/firestore.rules`, `apps/mobile/tests/rules/**` | [01-security-model.md](../../../docs/arch/01-security-model.md) |
   | `apps/api/**`, `apps/services/**` | Nearest `AGENTS.md`, `docs/arch/02-dotnet-api-guidelines.md` (when present) |
   | Any other module/app | Nearest `AGENTS.md` and `docs/arch/*.md` in that scope |

2. Review the full `git diff` against every loaded standard: architecture and layer boundaries, security and zero PII/secrets, ₹0 budget guardrails, design tokens and UX states, domain/schema invariants, error handling, test coverage, and strict scope.
3. Fix any findings immediately and re-run the applicable verification gates (`pnpm verify`, `pnpm --filter mobile test:rules`, `dotnet test`, etc.) until clean.

### Step B — Mode Routing

- **`--auto-review`:** Once Step A passes cleanly, proceed directly to commit, push, open the PR (noting which standards docs were checked in the PR body), and watch CI.
- **`--manual-review` (default when omitted):** After Step A passes cleanly, **stop before committing** and present:
  1. **High-Level Summary** of the implementation changes;
  2. **Files Added / Modified** — each added, modified, or deleted file and the purpose of the changes in it; and
  3. **Auto-Review Summary** — which standards docs were checked based on changed files and any issues caught/fixed.
  Handle any user questions or review comments, apply requested adjustments (re-running verification + Step A if files change), and wait for explicit user consent before committing, pushing, opening the PR, and watching CI.

## Validation Triage (During Phase 2 & Phase 3)

Reason about each finding with the user before creating an issue—never log every tiny fix as a GitHub issue by default:

| Finding Type | Action | GitHub Issue |
| :--- | :--- | :--- |
| **Simple / in-scope fix** (obvious bug in active PR, spacing/token tweak, minor edge case) | Fix immediately inside the current Story PR, re-verify, and merge. | None |
| **Approach change, confusing UX, or cross-story bug** (non-trivial or would bloat/muddy the active PR) | Create a `type:bug` (matching `.github/ISSUE_TEMPLATE/bug.yml`) or `type:story` sub-issue directly under the **Feature (`BOW-NN`)** (preserve 3-tier `Epic -> Feature -> Story/Bug` hierarchy—never nest bugs under a Story), citing `Found during validation of #S`. Tackle next if blocking downstream stories, or in a **Polish / Stabilization pass** at the end of Phase 2 using the same one-branch-per-PR loop. | Sub-issue under **Feature** |
| **Unrelated / nice-to-have** (pre-existing defect or future idea that should not block this release) | Log under the **parent Module Epic** backlog so it does not stall the current release. | Sub-issue under **Epic** |

## Phase 3 — Feature-Level E2E Validation & Release-Prep PR

1. Pull latest `main` after all Story and Feature-scoped Bug/Polish PRs merge, verify **zero open `type:bug` or `type:story` sub-issues remain under the Feature Issue** (move any deferred non-blocking item under the parent Module Epic first), and run full automated gates (`pnpm verify`, `pnpm --filter mobile test:rules`, `git status`).
2. Present a concise **Feature E2E Checklist** for user verification on a physical Android device (triage any new E2E findings via **Validation Triage** above before sign-off):
   - End-to-end cross-story user journeys
   - Light & Dark themes
   - Offline / airplane-mode restart resilience
   - Owner vs. `viewer` / `editor` permissions (if applicable) and deployed Firestore rules
3. **Wait for explicit user sign-off** before closing out.
4. Cut a **Release-Prep PR** from `main` (e.g., `chore/release-vX.Y.Z-bow-nn`) that:
   - **R8 Release-Candidate Gate for Native Changes:** Whenever the release includes native, Gradle, ProGuard, or Expo config plugin changes (i.e., Phase 1 ran, or any files under `apps/mobile/modules/**/android/**`, `apps/mobile/plugins/**`, or native deps in `apps/mobile/package.json` changed), cut a prerelease candidate first (`X.Y.Z-rc.1`, incrementing `android.versionCode`, tagged `mobile/vX.Y.Z-rc.1`), sideload the R8-minified preview APK, and smoke-test cold start + core native flows on a physical Android device before cutting the final `X.Y.Z` release (`versionCode + 1`, tagged `mobile/vX.Y.Z`) for family devices. Pure JS/TS releases with zero native/Gradle changes may go directly to `X.Y.Z` after Dev Client E2E to conserve ₹0 EAS monthly build quota.
   - Bumps `version` in **both** `apps/mobile/package.json` and `apps/mobile/app.config.ts` (e.g., `0.1.0` -> `0.2.0`, or `0.3.1-rc.1` -> `0.3.1`).
   - Increments integer `android.versionCode` monotonically in `apps/mobile/app.config.ts` (required by Android for clean upgrades; `eas.json` uses `"appVersionSource": "local"`, and `app.config.ts` defaults to `1` when omitted, so `0.2.0` sets `versionCode: 2`). Never reuse or force-move a previously pushed release tag; always increment patch/`-rc.N` and `android.versionCode`.
   - When promoting final `X.Y.Z` (or on a direct pure-JS release), moves `BOW-NN` in [docs/book-of-work.md](../../../docs/book-of-work.md) from **Active & Planned Workboard** to **Completed Work** with today's date (`YYYY-MM-DD`).
5. Wait for green CI (`ci.yml`), squash-merge to `main`, and close the GitHub Feature Issue on final release (`gh issue close <feature-num> --comment "Completed in mobile/vX.Y.Z"`).

## Phase 4 — Tag, Push & Preview APK Build

1. Pull merged `main` and confirm `HEAD` is clean and CI is green.
2. **Explicit Confirmation Gate:** Confirm the exact annotated tag (`mobile/vX.Y.Z` or `mobile/vX.Y.Z-rc.1`) and commit SHA with the user **before** pushing, because pushing any `mobile/v*.*.*` or `mobile/v*.*.*-*` tag immediately triggers `.github/workflows/eas-build-preview.yml` (EAS free-tier build).
3. Create and push the annotated tag using PowerShell-safe commands:
   ```powershell
   git tag -a mobile/vX.Y.Z -m "Release mobile/vX.Y.Z — BOW-NN: <Title>"
   git push origin mobile/vX.Y.Z
   ```
4. Monitor the triggered GitHub Actions run (`gh run list --workflow eas-build-preview.yml`, then `gh run watch <run-id>`) and share the resulting EAS preview APK build link.
5. Remind the user to sideload via `adb install -r` per [apk-build-sideload.md](../../../docs/runbooks/apk-build-sideload.md) and smoke-test the preview APK (especially cold start and native flows on `-rc.1` before promoting to final `mobile/vX.Y.Z`).

## Guardrails & References

- **Planning Skill:** [plan-feature](../plan-feature/SKILL.md) (for turning rough ideas into locked-in `BOW-NN` Features and Story sub-issues before delivery).
- **Constitution & Security:** [AGENTS.md](../../../AGENTS.md), [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md), [01-security-model.md](../../../docs/arch/01-security-model.md) (use a GitHub `noreply` author email; zero secrets or PII in commits or issues).
- **BoW & GitHub Rules:** [new-bow](../new-bow/SKILL.md), [docs-templates.md](../../rules/docs-templates.md), [github-cli.md](../../rules/github-cli.md).
- **Shell & Builds:** Use Windows PowerShell-compatible commands; follow [apk-build-sideload.md](../../../docs/runbooks/apk-build-sideload.md) for EAS & `adb` sideloading.
