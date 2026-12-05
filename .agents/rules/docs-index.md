---
trigger: glob
globs: "docs/**/*.md, apps/*/docs/**/*.md"
description: Keep documentation folder README indexes synchronized and use Mermaid diagrams where helpful.
---

## Documentation Index & Visual Standards

1. **Keep folder-level `README.md` hierarchy synced:**
   - Maintain a folder-level table of contents **only** in root `README.md`, `docs/README.md`, and `apps/<app-name>/docs/README.md` (update when a new documentation subfolder is added or removed).
   - Keep every **leaf subfolder `README.md`** (e.g., `docs/arch/README.md`, `docs/adr/README.md`, `docs/bow/README.md`) as a short 2–5 line purpose summary **without** a per-file table of contents.
2. **Docs folders only (no code-folder sprawl):** Maintain `README.md` files for `docs/` folders and app roots (`apps/<app-name>/README.md`), not inside individual source code directories (`src/**`).
3. **Prefer Mermaid diagrams:** Use valid Mermaid diagrams (`flowchart`, `sequenceDiagram`, `erDiagram`) in architecture and design docs whenever visualizing system topology, auth flows, or data relationships.
