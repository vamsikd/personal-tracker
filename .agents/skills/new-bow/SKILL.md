---
name: new-bow
description: >-
  Use this skill whenever creating a new Book of Work (BoW) initiative or
  feature tracker, or updating the Master Book of Work in docs/book-of-work.md.
---

# Create or Update a Book of Work (BoW)

Follow this procedure whenever creating a new initiative/feature tracker or updating status on the Master Book of Work.

## Steps

1. **Read the Master Book of Work & AI Maintenance Contract:**
   - Read `docs/book-of-work.md`.
   - Note the highest existing `BOW-NN` ID across both **Active & Planned Workboard** and **Completed Work**, and increment by `1` (zero-padded two digits, e.g., `BOW-01`). Never reuse IDs.
   - Confirm whether another item is already `In Progress`: only ONE item may be `In Progress` at a time unless the user explicitly overrides this rule.
2. **Choose the correct destination path (Structural Boundary):**
   - **Repo-wide initiatives:** `docs/bow/<NN>-<kebab-case-title>.md`
   - **App-specific features:** `apps/<app-name>/docs/bow/<NN>-<kebab-case-title>.md`
3. **Read the canonical template verbatim:**
   - Read `docs/templates/bow-template.md`.
   - Preserve all section headings (`Session Handoff (Resume Here)`, `Goal & Definition of Done`, `Task Breakdown`, `Verification Log`, `Key Decisions & Notes`).
4. **Draft the BoW file:**
   - Fill `Created` and `Last Updated` with today's date (`YYYY-MM-DD`).
   - Populate `Session Handoff` concisely so a fresh AI session can resume in under 10 seconds.
   - Strip all `<!-- ... -->` template guidance comments from the final BoW file.
5. **Update `docs/book-of-work.md`:**
   - Preserve the `<!-- AI MAINTENANCE CONTRACT (DO NOT REMOVE): ... -->` comment block verbatim.
   - Add or update the row in **Active & Planned Workboard** using only allowed Status (`In Progress | Blocked | Planned | Backlog | Done`) and Priority (`P0 | P1 | P2`) values, with today's `Last Updated` date and valid relative links.
   - When an item reaches `Done`, move its row from **Active & Planned Workboard** to **Completed Work**.
6. **Verify:**
   - Confirm all relative links between `docs/book-of-work.md` and the BoW file resolve cleanly.
