# BOW-00: Workspace & AI-Driven Docs Setup

- **Scope:** Repo-wide
- **Status & Priority:** Tracked in [book-of-work.md](../book-of-work.md)
- **Spec:** N/A
- **Related ADRs:** [ADR-0001](../adr/0001-phased-zero-cost-architecture.md)
- **Created:** 2026-12-04
- **Last Updated:** 2026-12-04

## Session Handoff (Resume Here)

- **Last Completed:** Finalized Level 1 System Architecture (`docs/arch/`), accepted `ADR-0001`, upgraded `docs/design/00-design-system.md` (dark-first + light toggle), configured lean `.agents/rules/` + `.agents/skills/`, initialized Git, and handed off to `BOW-01`.
- **Next Immediate Step:** Resume on `BOW-01` (`apps/mobile/docs/bow/01-mobile-app-architecture-and-scaffold.md`).
- **Open Blockers / Decisions:** None.

## Goal & Definition of Done

Establish a clean, AI-driven documentation, governance, architecture, and template system before scaffolding `apps/mobile` or `apps/api`.

- [x] All root `docs/` links and README hierarchy resolve with zero broken paths
- [x] `docs/templates/` contains populated `adr-template.md`, `bow-template.md`, and `master-bow-template.md`
- [x] `.agents/rules/` (`model_decision` & `glob`) and `.agents/skills/` (`new-adr`, `new-bow`) enforce templates and doc hygiene with zero prompt bloat
- [x] Level 1 System Architecture (`docs/arch/00-system-overview.md`, `docs/arch/01-security-model.md`), `ADR-0001` (Accepted), and `docs/design/00-design-system.md` completed
- [x] Root config (`pnpm-workspace.yaml`, `.gitignore`) aligned and Git repository initialized with clean `git status`

## Task Breakdown

### Phase 1: Documentation, Governance & Architecture

- [x] Fix `docs/templates/` (`adr-template.md`, `bow-template.md`, `master-bow-template.md`) and delete duplicate typo file
- [x] Initialize `docs/book-of-work.md` and `docs/README.md` + leaf folder purpose READMEs
- [x] Lock in Level 1 System Architecture (`docs/arch/00-system-overview.md`, `docs/arch/01-security-model.md`) with Mermaid diagrams
- [x] Author and accept `ADR-0001` (Phased Zero-Cost Architecture)
- [x] Upgrade `docs/design/00-design-system.md` with dark-default + light/system semantic tokens and mobile UX standards

### Phase 2: AI Customization & Repo Readiness

- [x] Configure `model_decision` rules (`.agents/rules/github-cli.md`, `docs-templates.md`) and `glob` rule (`docs-index.md`), and deduplicate `AGENTS.md`
- [x] Create progressive-disclosure skills (`.agents/skills/new-adr/SKILL.md`, `new-bow/SKILL.md`) and remove legacy `.agents/workflows/`
- [x] Fix `pnpm-workspace.yaml` (`apps/mobile`) and harden `.gitignore` for Firebase & service-account secrets
- [x] Initialize Git repository and verify clean `git status`

## Verification Log

| Date       | Check / Command         | Result | Notes                                                                   |
| :--------- | :---------------------- | :----- | :---------------------------------------------------------------------- |
| 2026-12-04 | Link & structure review | Pass   | Verified all Markdown links, folder READMEs, and `.agents/` structure. |
| 2026-12-04 | `git status`            | Pass   | Verified zero tracked/untracked secrets and clean initial commit.       |

## Key Decisions & Notes

- Root `docs/` stays strictly cross-cutting; all app-specific architecture, PRDs, and BoWs live inside `apps/<app-name>/docs/`.
- Leaf folder `README.md` files remain concise purpose summaries (no per-file tables); folder-level TOC lives only in root `README.md` and `docs/README.md`.
