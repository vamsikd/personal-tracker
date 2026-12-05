---
trigger: model_decision
description: Use whenever creating or updating an Architecture Decision Record (ADR), a Book of Work (BoW), or the Master Book of Work in docs/book-of-work.md.
---

## Documentation & Template Governance

Whenever creating or updating an Architecture Decision Record (ADR), a Book of Work (BoW), or the Master Book of Work, you MUST use the canonical templates in `docs/templates/`:

| Document Type | Canonical Template | Destination | Skill |
| :------------ | :----------------- | :---------- | :---- |
| Architecture Decision Record (ADR) | `docs/templates/adr-template.md` | `docs/adr/<NNNN>-<kebab-case>.md` | `new-adr` |
| Book of Work (Repo-wide) | `docs/templates/bow-template.md` | `docs/bow/<NN>-<kebab-case>.md` | `new-bow` |
| Book of Work (App-specific) | `docs/templates/bow-template.md` | `apps/<app-name>/docs/bow/<NN>-<kebab-case>.md` | `new-bow` |
| Master Book of Work | `docs/templates/master-bow-template.md` | `docs/book-of-work.md` | `new-bow` |

### Mandatory Rules
1. **Read before writing:** Always read the exact template file in `docs/templates/` before drafting a new document. Never invent custom headings or omit required sections.
2. **Clean comments selectively:** Strip all `<!-- ... -->` placeholder guidance comments from newly generated ADRs and BoW files. NEVER remove the `<!-- AI MAINTENANCE CONTRACT (DO NOT REMOVE): ... -->` block in `docs/book-of-work.md`.
3. **Keep the Master Book of Work synchronized:**
   - Every new or updated BoW must also update `docs/book-of-work.md` while obeying its AI Maintenance Contract (at most one `In Progress` item, sequential `BOW-NN` IDs, `YYYY-MM-DD` dates).
   - Leaf folder `README.md` files (including `docs/adr/README.md`) are description-only—do not maintain per-file index tables inside them.
4. **Follow skills for multi-step creation:** Activate the `new-adr` or `new-bow` skill under `.agents/skills/` whenever authoring a new ADR or Book of Work.
