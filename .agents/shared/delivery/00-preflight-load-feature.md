# Phase 0 — Pre-Flight & Load Feature Context

Shared procedure for loading a planned `BOW-NN` feature or GitHub Feature Issue `#N` before executing delivery branches.

## 1. Validate Inputs, Review Mode & Redirect Unplanned Briefs

- Confirm the user provided a `BOW-NN` ID or GitHub Feature Issue `#N`.
- Parse the optional review flag: `--auto-review` or `--manual-review` (defaulting to `--manual-review` when omitted; the user may also switch modes mid-feature).
- If they instead provided a rough idea, one-liner, or unplanned Markdown brief, **stop and direct them to run [plan-feature](../../skills/plan-feature/SKILL.md) first** so requirements, GitHub issues, and `docs/book-of-work.md` are locked in before coding.

## 2. Fetch Feature & Sub-issues from GitHub

- Read the Feature Issue (`gh issue view <feature-num>`) and all its Sub-issues (`gh api repos/vamsikd/personal-tracker/issues/<feature-num>/sub_issues`).
- Read [docs/book-of-work.md](../../../docs/book-of-work.md), [AGENTS.md](../../../AGENTS.md), and the nearest app constitution ([apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md) when `apps/mobile` is in scope, or `apps/api/AGENTS.md` / `apps/services/<name>/AGENTS.md` when `.NET` backend code is in scope), plus any Spec (`apps/<app>/docs/specs/...`) or ADRs linked on the Feature or BoW row.

## 3. WIP=1, Status & Clean Tree Gate

- Confirm no *other* `BOW-NN` is currently `In Progress` in [docs/book-of-work.md](../../../docs/book-of-work.md) (unless explicitly overridden by the user).
- If this `BOW-NN` is still `Planned`, plan to flip it to `Status: In Progress` (with today's `Last Updated` date `YYYY-MM-DD`) inside the very first delivery PR (Phase 1 if native changes exist, otherwise the first Story PR in Phase 2).
- Confirm `git status` is clean on latest `main`.

## 4. Mid-Feature Resume & Execution Summary

- Partition the Feature's Sub-issues into `CLOSED` (skipped automatically when resuming) and `OPEN` (remaining work in dependency order).
- Inspect the Feature's **Scope** (`apps/mobile`, `apps/api`, or `Repo-wide`) and **Native Footprint** (checking whether an open `[Story] Native foundation: ...` sub-issue exists).
- Present a concise summary of:
  - Remaining `OPEN` stories in execution order
  - Whether Phase 1 (Native Foundation PR) is required or skipped
  - Active review mode (`--auto-review` or `--manual-review`)
  - *(For `lets-deliver-feature`)* Default collaborative working mode (**Pair Mode**, switchable to **Driver Mode** per slice)
- Wait for user confirmation before cutting the first branch.
