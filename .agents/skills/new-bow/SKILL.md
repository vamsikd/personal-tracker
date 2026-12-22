---
name: new-bow
description: >-
  Use this skill whenever creating a new Book of Work (BoW) Feature or Module Epic,
  linking GitHub Issues/Sub-issues, or updating the Master Book of Work in docs/book-of-work.md.
---

# Create or Update a Book of Work (BoW) & GitHub Issues

Follow this procedure whenever sequencing a new Feature (`BOW-NN`), starting a new Module Epic, or updating status on the Master Book of Work.

## Separation of Responsibilities
- **`docs/book-of-work.md`** owns **order of work, `BOW-NN` IDs, Priority, and Status**.
- **GitHub Issues** (via `gh` CLI) own **execution details**:
  - **Epic (`type:epic`):** Long-lived Module / Domain (e.g., `Epic: Tasks Module`).
  - **Feature (`type:feature`):** 1:1 with a `BOW-NN` row in `docs/book-of-work.md`, linked as a GitHub Sub-issue under its Module Epic.
  - **Story / Bug (`type:story` / `type:bug`):** PR-sized deliverable or defect linked as a Sub-issue under its Feature (or directly under a Module Epic for standalone backlog bugs/ideas).
- For `BOW-10+`, do **not** create duplicate Markdown task checklists under `docs/bow/`. Keep durable specs in `apps/<app-name>/docs/specs/` and ADRs in `docs/adr/`.

## Steps

1. **Read the Master Book of Work & AI Maintenance Contract:**
   - Read `docs/book-of-work.md`.
   - Note the highest existing `BOW-NN` ID across both **Active & Planned Workboard** and **Completed Work**, and increment by `1` (zero-padded two digits, e.g., `BOW-10`). Never reuse IDs.
   - Confirm whether another item is already `In Progress`: only ONE item may be `In Progress` at a time unless the user explicitly overrides this rule.
2. **Ensure a parent Module Epic exists in GitHub:**
   - Check `docs/book-of-work.md` (Module Epics table) or run `gh issue list --label "type:epic"`.
   - If starting a brand-new module (e.g., `Tasks`, `Mutual Funds`), create its Epic via `gh issue create --label "type:epic,area:mobile,priority:p1"` and add it to the **Module Epics (GitHub)** table in `docs/book-of-work.md`.
3. **Create the GitHub Feature Issue (`BOW-NN`) & Sub-issue Stories:**
   - Never include personal emails, card/account digits, real amounts, or raw bank SMS (public repo).
   - Create the Feature issue via `gh issue create --title "BOW-NN: <Title>" --label "type:feature,area:<scope>,priority:<p>"`.
   - Link the Feature as a Sub-issue under its parent Epic via `gh api --method POST repos/vamsikd/personal-tracker/issues/<epic-num>/sub_issues -F sub_issue_id=<feature-db-id>`.
   - Create initial `type:story` Sub-issues under the Feature as needed.
4. **Update `docs/book-of-work.md`:**
   - Preserve the `<!-- AI MAINTENANCE CONTRACT (DO NOT REMOVE): ... -->` comment block verbatim.
   - Add or update the row in **Active & Planned Workboard** using only allowed Status (`In Progress | Blocked | Planned | Backlog | Done`) and Priority (`P0 | P1 | P2 | P3`) values, linking the GitHub Feature (`#N`) and Spec (if any), with today's `Last Updated` date (`YYYY-MM-DD`).
   - When an item reaches `Done`, move its row from **Active & Planned Workboard** to **Completed Work** and close the GitHub Feature Issue.
5. **Verify:**
   - Confirm all relative file links and GitHub issue links in `docs/book-of-work.md` resolve cleanly.
