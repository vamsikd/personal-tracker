---
name: plan-feature
description: >-
  Use this skill whenever planning a new feature from a rough idea, one-liner,
  problem statement, or brief: grounding in the codebase and open GitHub
  Epics/backlog, running an interactive and iterative discovery/grilling loop
  (multiple-choice and open-ended questions) to lock in requirements and user
  flows, breaking down the Feature (BOW-NN) and technical Story sub-issues,
  publishing to GitHub Issues and docs/book-of-work.md (Status: Planned), and
  handing off cleanly to deliver-feature.
---

# Plan Feature (Interactive Discovery to GitHub & BoW)

Follow this 4-phase workflow whenever the user invokes `plan-feature` with an idea, one-liner, problem statement, screenshot/reference, or rough brief in `personal-tracker`.

## Phase 0 — Grounding (Always Run First, Read-Only)

Never skip Phase 0, even when the user only provides a vague one-liner (e.g., *"implement a notification service"*).

1. **Read repo context & constraints:**
   - Read [docs/book-of-work.md](../../../docs/book-of-work.md), [AGENTS.md](../../../AGENTS.md), and the nearest app constitution (e.g., [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md) when `apps/mobile` is in scope).
   - Read existing durable specs (`apps/<app>/docs/specs/`), ADRs (`docs/adr/`), and relevant code in the target domain so discovery is anchored to what already exists.
2. **Inspect GitHub Epics & open backlog:**
   - Run `gh issue list --label "type:epic"` and `gh issue list --state open` to spot existing parent Epics, related planned work, or potential duplicates.
   - Note the next sequential `BOW-NN` ID (highest `BOW-NN` across **Active & Planned Workboard** and **Completed Work** in [docs/book-of-work.md](../../../docs/book-of-work.md) + 1; never reuse IDs).

## Phase 1 — Interactive & Iterative Discovery Loop (Grill Until Clear)

Assume the initial input may be a vague one-liner. **Do not** rush to draft stories after a single turn. Run a repetitive, multi-turn Q&A loop until requirements are unambiguous.

### Dimensions to Clarify Across Rounds
1. **Problem Statement & Outcome:** Clarify why this is needed, who uses it, what triggers it, and what success looks like.
2. **End-to-End User Flows & UX:** Walk through entry points, step-by-step journeys, edge cases, destructive confirmations, offline/airplane-mode behavior, all four UI states (Loading, Empty, Error/Offline, Ready), and Light & Dark themes.
3. **Technical & Repo Invariants:** Explicitly surface and settle:
   - **`₹0` infrastructure budget & unapproved-library checks:** Flag any new dependency, paid tier, or structural change that triggers an ADR via [new-adr](../new-adr/SKILL.md).
   - **Access, rules & schema:** Check `ModulePermission` (`owner` | `editor` | `viewer` | `none`) gating, `firestore.rules` / indexes, and domain schema or migration impact.
   - **Native Footprint:** Identify any native npm packages, Expo config plugins, `app.config.ts` permissions/Gradle/ProGuard settings, or Kotlin/Swift code under `apps/mobile/modules/`.
   - **Public-repo security:** Confirm zero personal emails, real amounts, card/account digits, or raw bank SMS will appear in code, docs, or GitHub issues (per [01-security-model.md](../../../docs/arch/01-security-model.md)).
4. **Scope Boundaries:** Explicitly separate **In-Scope** (this `BOW-NN`) from **Out-of-Scope / Deferred** (to log under the parent Module Epic if worthwhile).

### Interaction Guidelines
- **Pick the best format per question:** Use multiple-choice (`ask_question` with a `(Recommended)` option) for discrete product or architecture choices, and concise open-ended questions for exploring problem statements or user journeys.
- **Keep rounds focused:** Ask 2–4 sharp, high-leverage questions per round rather than an overwhelming wall of questions; adapt each next round based on prior answers.
- **Push back honestly:** Lead with a clear recommendation and call out over-engineering, hidden operational costs, or unsafe assumptions early.

### Exit Gate (Feature Lock-In)
Stay in the Phase 1 loop until **both** conditions are met:
1. Zero critical ambiguities remain that would force guessing during implementation.
2. The user explicitly confirms a concise **Feature Lock-In Summary** covering:
   - Problem statement & user value
   - End-to-end user flow(s)
   - In-scope vs. out-of-scope / deferred items
   - Native Footprint (`None` or specific native scope)
   - Key technical & security decisions (including any ADR/Spec needed)

## Phase 2 — Feature & Technical Story Breakdown (Approval Gate)

Translate the locked-in Feature into a dependency-ordered blueprint before creating any GitHub issues or editing files:

1. **Feature Metadata:**
   - **Parent Module Epic:** Existing `#E` from `docs/book-of-work.md` (or propose creating a new `type:epic` if starting a new module).
   - **Feature ID & Title:** Next sequential `BOW-NN: <Title>`, Priority (`P0` | `P1` | `P2` | `P3`), and Scope (`apps/mobile`, `apps/api`, `Repo-wide`).
   - **Durable Docs Impact:** Whether a Feature Spec (`apps/<app>/docs/specs/...` per [spec-template.md](../../../docs/templates/spec-template.md) / [new-module](../new-module/SKILL.md)) or ADR (`docs/adr/...` per [new-adr](../new-adr/SKILL.md)) should be created or updated.
   - **Native Footprint:** Explicitly declare `Native Footprint: None`, **or** extract **all** cross-feature native changes upfront into **Story #1 (`[Story] Native foundation: ...`)** so the Dev Client rebuild gate happens once before JS stories start.
2. **Dependency-Ordered Technical Story Sub-issues (`type:story`):**
   - Sequence stories cleanly by dependency:
     1. Native Foundation (only if Native Footprint is non-empty)
     2. Domain, Schema, Firestore Rules/Indexes & Repositories
     3. Hooks / State & Offline Wiring
     4. UI Screens, Forms & Navigation (with Loading/Empty/Error, Light & Dark, `ModulePermission` gating)
     5. Cross-Story Integration & Polish (if needed)
   - Keep each story PR-sized with **minimum-necessary technical context** (never line-by-line code prescriptions):
     - Concise user story / technical goal
     - Affected modules/layers, contracts/rules touched, and key constraints
     - Testable acceptance criteria
3. **Deferred / Out-of-Scope Backlog:** List any intentionally deferred enhancements (and whether to log them under the parent Module Epic).
4. **Approval Gate:** Present the complete Feature + Stories blueprint and **wait for explicit user approval** (iterate on story splits, ordering, or scope if requested).

## Phase 3 — Publish to GitHub, Master Book of Work & Delivery Handoff

Follow [new-bow](../new-bow/SKILL.md), [docs-templates.md](../../rules/docs-templates.md), and [github-cli.md](../../rules/github-cli.md) (`gh` CLI only; never include personal emails, real amounts, card/account digits, or raw bank SMS).

### 1. Create GitHub Issues & Sub-issue Links
1. **Ensure parent Module Epic exists** (`type:epic`). If new, create it via `gh issue create` and add it to the **Module Epics (GitHub)** table in [docs/book-of-work.md](../../../docs/book-of-work.md).
2. **Create the Feature Issue (`BOW-NN`):**
   - Use `type:feature` matching `.github/ISSUE_TEMPLATE/feature.yml` (`BOW-NN: <Title>`).
   - Include Goal & User Value, Parent Epic & Durable Docs links, **Native Footprint** (`None` or `Required — see #<S1>`), ordered Story summary, and Definition of Done.
   - Link the Feature as a GitHub Sub-issue under its parent Module Epic:
     ```powershell
     gh api --method POST repos/vamsikd/personal-tracker/issues/<epic-num>/sub_issues -F sub_issue_id=<feature-db-id>
     ```
3. **Create Story Sub-issues:**
   - Create each approved technical story as a `type:story` issue matching `.github/ISSUE_TEMPLATE/story.yml` (`[Story] <Title>`) with its technical context and acceptance criteria.
   - Link each Story as a GitHub Sub-issue under the Feature Issue in dependency order (`sub_issue_id=<story-db-id>`).
4. **Log deferred items (if agreed):** Create any approved out-of-scope backlog stories directly under the **parent Module Epic** (never under `BOW-NN` so they do not block feature release).

### 2. Update Master Book of Work & Durable Docs via PR
1. Sync `main` (`git checkout main; git pull`) and cut a short-lived branch (`chore/plan-bow-nn`).
2. Update [docs/book-of-work.md](../../../docs/book-of-work.md):
   - Preserve the `<!-- AI MAINTENANCE CONTRACT (DO NOT REMOVE): ... -->` comment block verbatim.
   - Add the `BOW-NN` row under **Active & Planned Workboard** with `Status: Planned` (preserves the WIP=1 rule so planning never collides with active work), linking `#<feature-num>`, parent Epic, and durable Spec (if any), with today's `Last Updated` date (`YYYY-MM-DD`).
   - **Single Source of Truth (`BOW-10+` rule):** Do **not** create a duplicate `docs/bow/NN-*.md` checklist file—GitHub Issues own the live Story list.
3. If agreed in Phase 2, create or update the durable Spec (`apps/<app>/docs/specs/...`) or ADR (`docs/adr/...`) on this branch.
4. Run `pnpm verify` and `git status` from the repo root.
5. Commit with Conventional Commits (`chore(docs): plan BOW-NN — <Title>`, body `Refs: BOW-NN, #<feature-num>`), push, open a PR against `main`, wait for green CI (`.github/workflows/ci.yml`), and get user confirmation to squash-merge.

### 3. Delivery Handoff
Once published, reply with a concise handoff summary containing:
- `BOW-NN` ID, GitHub Feature `#<feature-num>`, and Parent Epic `#<epic-num>`
- Ordered Story Sub-issues (`#<S1>`, `#<S2>`, ...)
- Native Footprint status (`None` vs. Story `#<S1>`)
- Exact next command/prompt to start implementation:
  - Autonomous delivery via [deliver-feature](../deliver-feature/SKILL.md) (e.g., `Deliver BOW-NN (#<feature-num>)`)
  - Collaborative pair/learning delivery via [lets-deliver-feature](../lets-deliver-feature/SKILL.md) (e.g., `Let's deliver BOW-NN (#<feature-num>)`)

## Guardrails & References

- **Delivery & BoW Skills:** [deliver-feature](../deliver-feature/SKILL.md), [lets-deliver-feature](../lets-deliver-feature/SKILL.md), [new-bow](../new-bow/SKILL.md), [new-adr](../new-adr/SKILL.md), [new-module](../new-module/SKILL.md).
- **Constitution & Rules:** [AGENTS.md](../../../AGENTS.md), [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md), [01-security-model.md](../../../docs/arch/01-security-model.md), [docs-templates.md](../../rules/docs-templates.md), [github-cli.md](../../rules/github-cli.md).
- **Shell:** Use Windows PowerShell-compatible commands and a GitHub `noreply` commit author email.
