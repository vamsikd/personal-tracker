---
name: new-adr
description: >-
  Use this skill whenever creating a new Architecture Decision Record (ADR) for
  significant stack, dependency, budget, or structural decisions in this repo.
---

# Create a New Architecture Decision Record (ADR)

Follow this procedure every time a new ADR is requested or required by `AGENTS.md`.

## Steps

1. **Determine the next sequential number:**
   - List all `NNNN-*.md` files in `docs/adr/`.
   - Find the highest existing 4-digit prefix and increment by `1` (zero-padded, starting at `0001` if none exist). Never reuse numbers.
2. **Read the canonical template verbatim:**
   - Read `docs/templates/adr-template.md`.
   - Preserve every section heading (`Context`, `Decision`, `Alternatives Considered`, `Consequences`, etc.) in exact order.
3. **Draft the ADR file at `docs/adr/<NNNN>-<kebab-case-title>.md`:**
   - Set `Date` to today's date (`YYYY-MM-DD`).
   - Fill every section thoroughly using the current repo context and the ₹0 budget constraint.
   - Include at least 2 concrete alternatives under **Alternatives Considered** with pros and reasons rejected.
   - Strip all `<!-- ... -->` template guidance comments from the final file.
4. **Verify & present:**
   - Verify relative links (including any `Related BoW` link) resolve cleanly.
   - Present the drafted ADR to the user for review before committing.
