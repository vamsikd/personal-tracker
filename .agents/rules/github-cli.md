---
trigger: model_decision
description: Use whenever interacting with GitHub (repos, issues, PRs, Actions/CI logs) or running destructive git/remote commands (force-push, branch or repo deletion).
---

## GitHub Operations
- Always use the installed GitHub CLI (`gh`) via terminal commands for repository creation, issues, pull requests, and inspecting GitHub Actions workflows (`gh run list`, `gh run view --log-failed`).
- Do NOT request or configure a GitHub MCP server.
- Before running destructive remote commands (deleting repos/branches or force-pushing), ask for explicit confirmation.
