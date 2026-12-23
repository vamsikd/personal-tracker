# Phase 3 & Phase 4 — Feature E2E Validation, Release-Prep PR, Tag & Optional Preview APK

Shared close-out procedure executed after all Story and Feature-scoped Bug/Polish PRs are merged to `main`.

## Phase 3 — Feature-Level E2E Validation & Release-Prep PR

1. Pull latest `main` after all Story and Feature-scoped Bug/Polish PRs merge, verify **zero open `type:bug` or `type:story` sub-issues remain under the Feature Issue** (move any deferred non-blocking item under the parent Module Epic first), and run full automated gates:
   - `pnpm verify` and `git status`
   - `pnpm --filter mobile test:rules` (when Firestore rules are in scope)
   - `dotnet test <solution> --configuration Release --no-build` (when `.NET` backend code is in scope)
2. Present a concise **Feature E2E Checklist** for user verification (triage any new E2E findings via [05-validation-triage.md](./05-validation-triage.md) before sign-off):
   - **When `apps/mobile` is in scope (physical Android device):**
     - End-to-end cross-story user journeys
     - Light & Dark themes
     - Offline / airplane-mode restart resilience
     - Owner vs. `viewer` / `editor` permissions (if applicable) and deployed Firestore rules
   - **When backend-only (`apps/api` / `apps/services` with zero mobile changes):**
     - Live or parallel Cloud Run smoke tests (`401`/`403`/`200` auth policies, core endpoint flows, and deployment runbook verification)
     - Container image size / non-root check and rollback readiness
3. **Wait for explicit user sign-off** before closing out.
4. Cut a **Release-Prep PR** from `main` (`chore/release-vX.Y.Z-bow-nn` for mobile releases, or `chore/complete-bow-nn` for backend-only features with zero mobile changes):
   - **Mobile-touching features only:**
     - **1-Build Patch-Forward Release Rule:** Tag `mobile/vX.Y.Z` directly without `-alpha`/`-beta`/`-rc` double-builds to conserve the ₹0 EAS monthly build quota. Sideload and smoke-test the preview APK (especially cold start and native flows after any native/Gradle change) on your own phone first before distributing to family devices. If a release ever breaks, never reuse or force-move the tag—simply fix and patch forward (`mobile/vX.Y.(Z+1)` + `versionCode + 1`).
     - Bump `version` in **both** `apps/mobile/package.json` and `apps/mobile/app.config.ts` (e.g., `0.3.1` -> `0.4.0`).
     - Increment integer `android.versionCode` monotonically in `apps/mobile/app.config.ts` (required by Android for clean upgrades; `eas.json` uses `"appVersionSource": "local"`, and `app.config.ts` defaults to `1` when omitted, so `0.2.0` sets `versionCode: 2`).
   - **All features:** Move `BOW-NN` in [docs/book-of-work.md](../../../docs/book-of-work.md) from **Active & Planned Workboard** to **Completed Work** with today's date (`YYYY-MM-DD`).
5. Wait for green CI (`ci.yml`), squash-merge to `main`, and close the GitHub Feature Issue (`gh issue close <feature-num> --comment "Completed in <mobile/vX.Y.Z or PR>"`).

## Phase 4 — Tag, Push & Optional Preview APK Build (Mobile-Touching Features Only)

*Skip Phase 4 completely when `apps/mobile` has no changes in this Feature.*

1. Pull merged `main` and confirm `HEAD` is clean and CI is green.
2. Create and push the annotated tag using PowerShell-safe commands (pushing a `mobile/vX.Y.Z` tag does **not** trigger an EAS build):
   ```powershell
   git tag -a mobile/vX.Y.Z -m "Release mobile/vX.Y.Z — BOW-NN: <Title>"
   git push origin mobile/vX.Y.Z
   ```
3. **Explicit Confirmation Gate (EAS Build Quota):** Only when the user wants to build an APK and conserve the ₹0 EAS monthly quota, confirm before publishing a GitHub Release or dispatching the workflow:
   - **Recommended (keeps release notes clean & triggers preview APK):** Draft concise high-level `### Highlights` notes per [github-cli.md](../../rules/github-cli.md) (exact tag as `--title`, never `--generate-notes`) and publish via `gh release create mobile/vX.Y.Z --title "mobile/vX.Y.Z" --notes $notes` (triggers `.github/workflows/eas-build-preview.yml` with `profile: preview`).
   - **Manual escape hatch:** `gh workflow run eas-build-preview.yml --ref mobile/vX.Y.Z -f profile=preview` (or `development`).
4. Monitor the triggered GitHub Actions run (`gh run list --workflow eas-build-preview.yml`, then `gh run watch <run-id>`) and share the resulting EAS APK build link.
5. Remind the user to sideload via `adb install -r` per [apk-build-sideload.md](../../../docs/runbooks/apk-build-sideload.md) and smoke-test cold start + core flows on their own phone first before sharing with family devices.
