---
trigger: model_decision
description: Use whenever interacting with GitHub (repos, issues, PRs, releases, Actions/CI logs) or running destructive git/remote commands (force-push, branch or repo deletion).
---

## GitHub Operations
- Always use the installed GitHub CLI (`gh`) via terminal commands for repository creation, issues, pull requests, and inspecting GitHub Actions workflows (`gh run list`, `gh run view --log-failed`).
- Do NOT request or configure a GitHub MCP server.
- Before running destructive remote commands (deleting repos/branches or force-pushing), ask for explicit confirmation.

## GitHub Releases
- **Title:** Use the exact tag name only (e.g., `mobile/v0.7.0`) — no subtitle, dash, or extra text after the tag.
- **Notes (Body):** Never use `--generate-notes` (no raw PR/commit dumps or internal story titles/IDs). Draft a concise, human-readable `### Highlights` bullet list summarizing the high-level user-facing features and improvements, using a PowerShell single-quoted here-string (`@'...'@`) with `--notes $notes`.
- **Public-Repo Safety:** Never include personal emails, real amounts, account/card digits, or raw bank SMS in release notes.
