# Repository AI Constitution (`personal-tracker`)

## 1. Core Mandate

This is a **public GitHub polyglot monorepo** hosting a private, invite-only personal & family production-grade app on a **₹0 infrastructure budget**.

- Never introduce paid-tier infrastructure (e.g., Firebase Blaze / Cloud Functions, paid SaaS APIs) without explicit approval and a corresponding ADR.

## 2. Strict Structural Boundaries

- **Zero root feature leakage:** Never place feature specs, domain models, or module code at the repository root. Scope them inside `apps/<app-name>/`.
- **Root `docs/` is system-wide only:** Use `docs/arch/`, `docs/adr/`, `docs/design/`, `docs/runbooks/`, and `docs/templates/` strictly for cross-cutting concerns.
- **App-level rules extend root rules:** Always read the nearest `apps/<app-name>/AGENTS.md` before modifying files inside that app. App-level rules may specialize stack conventions but can never relax Section 3 (Security).
- **Polyglot isolation:** `pnpm-workspace.yaml` must only include `apps/mobile` and `packages/*`. Never let Node/pnpm touch `apps/api`.

## 3. Public Repository Security (Non-Negotiable)

- NEVER commit `.env`, `.env.*` (except `.env.example`), `google-services.json`, `*.keystore`, `*.jks`, service account JSONs, or personal email addresses in tracked source files.
- Before finishing any phase, run `git status` and verify no sensitive files are staged or untracked outside `.gitignore`.
- Commit only with a GitHub `noreply` author email; commit metadata in this public repo is as visible as tracked files.
- Every Firestore rule must deny by default, enforce invite-only onboarding, and restrict module access strictly to the owner (`OWNER_UID`) or explicitly granted `viewer`/`editor` members (never hardcode personal email addresses in tracked rule files; see `docs/arch/01-security-model.md`).

## 4. Tooling & Shell Conventions

- Default to Windows PowerShell-compatible commands and scripts; avoid bash-only syntax unless explicitly inside Linux CI workflows.
- For GitHub operations (`gh` CLI, no GitHub MCP, destructive git/remote confirmations), follow `.agents/rules/github-cli.md`.

## 5. Execution & Verification Discipline

- Work in Plan Mode for multi-file or structural changes and wait for approval before modifying code.
- Do not mark a phase complete until `pnpm verify` (type-check, lint + boundary rules, tests, `gitleaks`) passes cleanly. Until it exists (BOW-01 Phase 2), run the equivalent checks manually.
- Prefer mechanical enforcement: when a rule here can be expressed as a lint rule, test, or CI check, add the check rather than more prose.
- **Single source of truth:** state a rule or fact in one doc and link to it elsewhere (security → `docs/arch/01-security-model.md`, status → `docs/book-of-work.md`, mobile layering → `apps/mobile/docs/arch/`).

## 6. Architecture Decision Records, Books of Work & GitHub Issues

- Any significant stack, dependency, budget, or structural change requires a new numbered ADR (`NNNN-kebab-case.md`) in `docs/adr/`.
- **Single source of truth for backlog & work order:**
  - `docs/book-of-work.md` owns the **order of work, `BOW-NN` IDs, Priority, and Status**.
  - **GitHub Issues** (`.github/ISSUE_TEMPLATE/`, native Sub-issues) own **execution details**: **Module Epic (`type:epic`) → Feature (`type:feature`, 1:1 with `BOW-NN`) → Story / Bug (`type:story` / `type:bug`)**. For `BOW-10+`, do not duplicate per-BoW task checklists in Markdown files—keep details in the linked GitHub Feature Issue (durable PRDs stay in `apps/<app>/docs/specs/` and ADRs in `docs/adr/`).
  - Never put personal emails, real amounts, card/account digits, or raw bank SMS in GitHub Issues (this is a public repo).
- For ADR and Book of Work template requirements and index maintenance, follow `.agents/rules/docs-templates.md` and the `new-adr` / `new-bow` skills in `.agents/skills/`.
- New feature modules follow the `new-module` skill (PRD from `docs/templates/spec-template.md` → Module Epic + `BOW-NN` Feature Issue → code).

## 7. Commands & Git Conventions

- **Commands:** `pnpm install` (root), `pnpm verify` (full gate). App-specific commands live in each `apps/<app-name>/AGENTS.md`.
- **Commits:** Conventional Commits (`feat(mobile): ...`, `docs(adr): ...`, `chore: ...`), at least one commit per completed phase/story, referencing the BoW ID and GitHub Issue in the body (e.g., `Refs: BOW-09`, `Closes #10`).
- **Branching:** Trunk-based on `main` with short-lived branches/PRs per BoW phase or story; CI must be green before merging.
