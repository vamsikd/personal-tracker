---
trigger: glob
globs: ".agents/skills/**/*.md, .agents/shared/**/*.md"
description: Best practices for authoring and organizing Agent Skills, sibling references, and shared procedures in this repository.
---

# Skill Authoring Best Practices

Follow these conventions whenever creating or updating files under `.agents/skills/` or `.agents/shared/`:

1. **Keep the 3 layers separate:**
   - **Product engineering docs** (`docs/arch/*`, `apps/*/docs/arch/*`, `docs/design/*`) stay canonical—never copy them into `.agents/`.
   - **Rules** (`AGENTS.md`, `.agents/rules/*.md`) hold always-on or file-glob-triggered guardrails (even outside skills).
   - **Skills** (`.agents/skills/<name>/SKILL.md`) hold multi-step procedural workflows loaded on demand.
2. **Treat frontmatter as the routing API:** Write `description` in third person stating *what* the skill does, *when* to use it, and *when not* to use it if ambiguous with a sibling skill.
3. **Keep `SKILL.md` lean and natural (~50–120 lines):** Act as an orchestrator listing phase order, high-level intent, links to detailed procedures, and inline **Approval Gates**. Do **not** force `Inputs`/`Outputs`/gates on steps where they add boilerplate instead of clarity.
4. **Reference locality (Rule of Two):**
   - Used by **1 skill only** → sibling folder inside that skill (`.agents/skills/<name>/references/`, `scripts/`, or `examples/`).
   - Used by **2+ skills** → `.agents/shared/` (kept **outside** `.agents/skills/` so skill scanners ignore it).
5. **Keep reference depth shallow (max 1 hop):** Link `SKILL.md → reference.md` directly. Avoid deep `A → B → C` chains that agents drop.
6. **Shift-left standards loading:** Link [standards-map.md](../shared/standards-map.md) before implementation starts (not only at review time).
7. **Repo-specific invariants & verification only:** Encode non-obvious project constraints (₹0 budget, Windows PowerShell, `noreply` commits, security boundaries) and mechanical verification commands—never generic language tutorials. Maintain a single source of truth via links.
