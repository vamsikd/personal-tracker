---
trigger: model_decision
description: Use whenever creating or updating an Architecture Decision Record (ADR), a Book of Work (BoW), the Master Book of Work in docs/book-of-work.md, or a Feature Spec (PRD).
---

## Documentation & Template Governance

Whenever creating or updating an Architecture Decision Record (ADR), a Book of Work (BoW), the Master Book of Work, or a Feature Spec (PRD), you MUST use the canonical templates in `docs/templates/`:

| Document Type | Canonical Template | Destination | Skill |
| :------------ | :----------------- | :---------- | :---- |
| Architecture Decision Record (ADR) | `docs/templates/adr-template.md` | `docs/adr/<NNNN>-<kebab-case>.md` | `new-adr` |
| Book of Work (Repo-wide) | `docs/templates/bow-template.md` | `docs/bow/<NN>-<kebab-case>.md` | `new-bow` |
| Book of Work (App-specific) | `docs/templates/bow-template.md` | `apps/<app-name>/docs/bow/<NN>-<kebab-case>.md` | `new-bow` |
| Master Book of Work | `docs/templates/master-bow-template.md` | `docs/book-of-work.md` | `new-bow` |
| Feature Spec (PRD) | `docs/templates/spec-template.md` | `apps/<app-name>/docs/specs/<NN>-<kebab-case>.md` | `new-module` |

### Mandatory Rules
1. **Read before writing:** Always read the exact template file in `docs/templates/` before drafting a new document. Never invent custom headings or omit required sections.
2. **Clean comments selectively:** Strip all `<!-- ... -->` placeholder guidance comments from newly generated ADRs, BoWs, and Feature Specs. NEVER remove the `<!-- AI MAINTENANCE CONTRACT (DO NOT REMOVE): ... -->` block in `docs/book-of-work.md`.
3. **Keep the Master Book of Work synchronized:**
   - Every new or updated BoW must also update `docs/book-of-work.md` while obeying its AI Maintenance Contract (at most one `In Progress` item, sequential `BOW-NN` IDs, `YYYY-MM-DD` dates).
   - `docs/book-of-work.md` is the **single source of truth for Status and Priority**; individual BoW files do not carry a Status field.
   - Leaf folder `README.md` files (including `docs/adr/README.md`) are description-only—do not maintain per-file index tables inside them.
4. **Follow skills for multi-step creation:** Activate the `new-adr`, `new-bow`, or `new-module` skill under `.agents/skills/` whenever authoring a new ADR, Book of Work, or feature module spec.
