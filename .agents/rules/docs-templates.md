---
trigger: model_decision
description: Use whenever creating or updating an Architecture Decision Record (ADR), a Book of Work (BoW), the Master Book of Work in docs/book-of-work.md, or a Feature Spec (PRD).
---

## Documentation & Template Governance

Whenever creating or updating an Architecture Decision Record (ADR), a Book of Work (BoW), the Master Book of Work, or a Feature Spec (PRD), you MUST use the canonical templates in `docs/templates/`:

| Document Type | Canonical Template | Destination | Skill |
| :------------ | :----------------- | :---------- | :---- |
| Architecture Decision Record (ADR) | `docs/templates/adr-template.md` | `docs/adr/<NNNN>-<kebab-case>.md` | `new-adr` |
| Master Book of Work (Order of Work) | `docs/templates/master-bow-template.md` | `docs/book-of-work.md` | `new-bow` |
| Feature / Story / Bug / Epic (`BOW-10+`) | `.github/ISSUE_TEMPLATE/*.yml` | GitHub Issues (linked in `docs/book-of-work.md`) | `new-bow` |
| Historical BoW Archive (`BOW-00..09`) | `docs/templates/bow-template.md` | `docs/bow/` or `apps/<app-name>/docs/bow/` | `new-bow` |
| Feature Spec (PRD) | `docs/templates/spec-template.md` | `apps/<app-name>/docs/specs/<NN>-<kebab-case>.md` | `new-module` |

### Mandatory Rules
1. **Read before writing:** Always read the exact template file in `docs/templates/` before drafting a new ADR or Feature Spec. Never invent custom headings or omit required sections.
2. **Clean comments selectively:** Strip all `<!-- ... -->` placeholder guidance comments from newly generated ADRs and Feature Specs. NEVER remove the `<!-- AI MAINTENANCE CONTRACT (DO NOT REMOVE): ... -->` block in `docs/book-of-work.md`.
3. **Keep the Master Book of Work and GitHub Issues synchronized (no duplicate checklists):**
   - `docs/book-of-work.md` owns **order of work, sequential `BOW-NN` IDs, Status, and Priority**.
   - **GitHub Issues** own detailed execution checklists (Module Epic `type:epic` → Feature `type:feature` 1:1 with `BOW-NN` → Story/Bug Sub-issues). For `BOW-10+`, do not create duplicate `docs/bow/NN-*.md` checklist files—link directly to the GitHub Feature Issue from `docs/book-of-work.md`.
   - Leaf folder `README.md` files (including `docs/adr/README.md`) are description-only—do not maintain per-file index tables inside them.
4. **Follow skills for multi-step creation:** Activate the `new-adr`, `new-bow`, or `new-module` skill under `.agents/skills/` whenever authoring a new ADR, Book of Work, or feature module spec.
