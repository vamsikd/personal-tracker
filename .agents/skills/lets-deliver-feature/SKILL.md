---
name: lets-deliver-feature
description: >-
  Delivers a planned BOW-NN ID or GitHub Feature Issue #N collaboratively in
  Pair or Driver mode: combining the full delivery branch/PR/release lifecycle
  with shift-left standards, holistic Why & Intent walkthroughs, end-to-end
  control-flow tracing, small slice-by-slice checkpoints, and Enterprise &
  Interview scale-up lens callouts. Do not use for autonomous delivery (use
  deliver-feature) or unplanned ideas (use plan-feature).
---

# Let's Deliver Feature (Collaborative Holistic Mode)

Orchestrates collaborative, learning-focused delivery of a planned `BOW-NN` ID or GitHub Feature Issue `#N` in `personal-tracker`. Reuses `.agents/shared/delivery/` for lifecycle mechanics and adds the sibling Pair/Driver loop for Story implementation. Read the linked procedure before executing each phase. **Never skip an inline Approval Gate.**

## Phase 0 — Pre-Flight & Mode Lock-In

Validate `BOW-NN` / `#N`, optional `--auto-review` | `--manual-review` flag (default `--manual-review`), and default **Pair Mode** (switchable to **Driver Mode** per slice); fetch Feature & Sub-issues, enforce WIP=1 and clean `main`, and partition `CLOSED` vs. `OPEN` stories.

- **Procedure:** [00-preflight-load-feature.md](../../shared/delivery/00-preflight-load-feature.md)
- **Approval Gate:** Confirm remaining `OPEN` story order, whether Phase 1 is required, review mode, and initial Pair/Driver mode before cutting the first branch.

## Phase 1 — Native Foundation PR (Conditional)

Isolate all cross-feature native Android/Expo changes in one upfront PR; skip if `Native Footprint: None`, already `CLOSED`, or backend-only.

- **Procedure:** [01-native-foundation-pr.md](../../shared/delivery/01-native-foundation-pr.md), [04-pre-commit-review-gate.md](../../shared/delivery/04-pre-commit-review-gate.md)
- **Approval Gates:**
  - Pre-Commit Review Gate (in `--manual-review`, wait for explicit consent before committing/pushing/PR).
  - User approval before squash-merging after green CI.
  - Updated Dev Client APK installed on physical device before JS stories start.

## Phase 2 — Collaborative Story-by-Story Delivery Loop

For each remaining `OPEN` Story `#S` in dependency order, cut a short-lived branch, load matching canonical docs from [standards-map.md](../../shared/standards-map.md) before coding, run the Holistic Story Kickoff + 4-beat slice loop (**Whiteboard & Intent → Thin Slice → Enterprise & Interview Lens → Verify & Checkpoint**), then complete verification, review, and PR merge.

- **Procedure:** [02-story-branch-and-pr.md](../../shared/delivery/02-story-branch-and-pr.md), [pair-holistic-loop.md](./references/pair-holistic-loop.md), [04-pre-commit-review-gate.md](../../shared/delivery/04-pre-commit-review-gate.md), [05-validation-triage.md](../../shared/delivery/05-validation-triage.md)
- **Approval Gates:**
  - **Holistic Story Kickoff:** Approve *The Why*, end-to-end control flow, slice plan (3–6 files each), and Pair/Driver mode before writing code.
  - **Per-Slice Checkpoint:** Review build/test output and Enterprise Lens callout; wait for explicit go-ahead before the next slice.
  - Dev Validation on physical device (Light & Dark themes) for UI/device-facing stories.
  - Triage agreement before creating any `type:bug` / `type:story` issue for validation findings.
  - Pre-Commit Review Gate (in `--manual-review`, stop before committing for explicit consent).
  - User confirmation before squash-merging after green CI.

## Phase 3 — Feature-Level E2E Validation & Release-Prep PR

Confirm zero open Feature sub-issues, run full automated gates, execute the Feature E2E checklist (mobile device or live/parallel Cloud Run checks), merge the Release-Prep PR, and close Feature Issue `#N`.

- **Procedure:** [06-e2e-release-and-tag.md](../../shared/delivery/06-e2e-release-and-tag.md), [05-validation-triage.md](../../shared/delivery/05-validation-triage.md)
- **Approval Gates:**
  - Explicit E2E sign-off before cutting the Release-Prep PR.
  - User confirmation before squash-merging the Release-Prep PR.

## Phase 4 — Tag, Push & Optional Preview APK Build (Mobile-Only)

Tag and push `mobile/vX.Y.Z` and optionally trigger the preview APK build; skip completely for backend-only features with zero `apps/mobile` changes.

- **Procedure:** [06-e2e-release-and-tag.md](../../shared/delivery/06-e2e-release-and-tag.md)
- **Approval Gate:** Explicit EAS build quota confirmation before publishing a GitHub Release or dispatching `eas-build-preview.yml`.

## Guardrails & References

- **Sibling Skills:** [plan-feature](../plan-feature/SKILL.md), [deliver-feature](../deliver-feature/SKILL.md), [new-bow](../new-bow/SKILL.md).
- **Standards & Rules:** [standards-map.md](../../shared/standards-map.md), [docs-templates.md](../../rules/docs-templates.md), [github-cli.md](../../rules/github-cli.md), [apk-build-sideload.md](../../../docs/runbooks/apk-build-sideload.md) (Windows PowerShell; GitHub `noreply` author email).
