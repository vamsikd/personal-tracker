# Validation Triage (During Phase 2 & Phase 3)

Shared triage rules for findings discovered during Story Dev Validation or Feature-Level E2E sign-off.

Reason about each finding with the user before creating an issue—never log every tiny fix as a GitHub issue by default:

| Finding Type | Action | GitHub Issue |
| :--- | :--- | :--- |
| **Simple / in-scope fix** (obvious bug in active PR, spacing/token tweak, minor edge case) | Fix immediately inside the current Story PR, re-verify, and merge. | None |
| **Approach change, confusing UX, or cross-story bug** (non-trivial or would bloat/muddy the active PR) | Create a `type:bug` (matching `.github/ISSUE_TEMPLATE/bug.yml`) or `type:story` sub-issue directly under the **Feature (`BOW-NN`)** (preserve 3-tier `Epic -> Feature -> Story/Bug` hierarchy—never nest bugs under a Story), citing `Found during validation of #S`. Tackle next if blocking downstream stories, or in a **Polish / Stabilization pass** at the end of Phase 2 using the same one-branch-per-PR loop. | Sub-issue under **Feature** |
| **Unrelated / nice-to-have** (pre-existing defect or future idea that should not block this release) | Log under the **parent Module Epic** backlog so it does not stall the current release. | Sub-issue under **Epic** |
