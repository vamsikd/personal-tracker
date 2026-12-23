# Pre-Commit Review Gate (`--auto-review` | `--manual-review`)

Shared review gate run before committing, pushing, or opening a PR in Phase 1 and Phase 2.

## Step A — Automated Standards Self-Review (Runs in BOTH `--auto-review` and `--manual-review`)

1. Inspect changed files (`git status --short` and `git diff --name-only`) and load every matching canonical standards doc listed in [standards-map.md](../standards-map.md) that exists in the repository.

2. Review the full `git diff` against every loaded standard: architecture and layer boundaries, security and zero PII/secrets, ₹0 budget guardrails, design tokens and UX states, domain/schema invariants, error handling, test coverage, and strict scope.
3. Fix any findings immediately and re-run the applicable verification gates (`pnpm verify`, `pnpm --filter mobile test:rules`, `dotnet test`, etc.) until clean.

## Step B — Mode Routing

- **`--auto-review`:** Once Step A passes cleanly, proceed directly to commit, push, open the PR (noting which standards docs were checked in the PR body), and watch CI.
- **`--manual-review` (default when omitted):** After Step A passes cleanly, **stop before committing** and present:
  1. **High-Level Summary** of the implementation changes;
  2. **Files Added / Modified** — each added, modified, or deleted file and the purpose of the changes in it; and
  3. **Auto-Review Summary** — which standards docs were checked based on changed files and any issues caught/fixed.
  Handle any user questions or review comments, apply requested adjustments (re-running verification + Step A if files change), and wait for explicit user consent before committing, pushing, opening the PR, and watching CI.
