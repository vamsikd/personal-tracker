# Repository AI Constitution (`personal-tracker`)

## 1. Core Mandate

This is a **public GitHub polyglot monorepo** hosting a personal, single-user production-grade app on a **₹0 infrastructure budget**.

- Never introduce paid-tier infrastructure (e.g., Firebase Blaze / Cloud Functions, paid SaaS APIs) without explicit approval and a corresponding ADR.

## 2. Strict Structural Boundaries

- **Zero root feature leakage:** Never place feature specs, domain models, or module code at the repository root. Scope them inside `apps/<app-name>/`.
- **Root `docs/` is system-wide only:** Use `docs/arch/`, `docs/adr/`, `docs/design/`, `docs/runbooks/`, and `docs/templates/` strictly for cross-cutting concerns.
- **App-level rules extend root rules:** Always read the nearest `apps/<app-name>/AGENTS.md` before modifying files inside that app. App-level rules may specialize stack conventions but can never relax Section 3 (Security).
- **Polyglot isolation:** `pnpm-workspace.yaml` must only include `apps/mobile` and `packages/*`. Never let Node/pnpm touch `apps/api`.

## 3. Public Repository Security (Non-Negotiable)

- NEVER commit `.env`, `.env.*` (except `.env.example`), `google-services.json`, `*.keystore`, `*.jks`, service account JSONs, or personal email addresses in tracked source files.
- Before finishing any phase, run `git status` and verify no sensitive files are staged or untracked outside `.gitignore`.
- Every Firestore rule must deny by default and restrict access strictly to the owner's authenticated Firebase Auth UID (never hardcode a personal email address in tracked rule files).

## 4. Tooling & Shell Conventions

- Default to Windows PowerShell-compatible commands and scripts; avoid bash-only syntax unless explicitly inside Linux CI workflows.
- For GitHub operations (`gh` CLI, no GitHub MCP, destructive git/remote confirmations), follow `.agents/rules/github-cli.md`.

## 5. Execution & Verification Discipline

- Work in Plan Mode for multi-file or structural changes and wait for approval before modifying code.
- Do not mark a phase complete until type-checking, linting, and boundary checks pass cleanly.

## 6. Architecture Decision Records & Books of Work

- Any significant stack, dependency, budget, or structural change requires a new numbered ADR (`NNNN-kebab-case.md`) in `docs/adr/`.
- For ADR and Book of Work template requirements and index maintenance, follow `.agents/rules/docs-templates.md` and the `new-adr` / `new-bow` skills in `.agents/skills/`.
