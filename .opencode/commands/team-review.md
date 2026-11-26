---
description: Review the current changes with the multi-model review path
agent: orchestrator
---

Review the current changes. Scope: $ARGUMENTS

If no scope was supplied, review the uncommitted working tree against `HEAD` (`git diff HEAD`).

Rules:

1. Use the `review-orchestration` skill to decide single vs multi-model review. Default to multi-model for anything beyond a trivial diff.
2. Run `reviewer-a`, `reviewer-b` and `reviewer-c` in parallel, then `multi-reviewer` to consolidate.
3. Every reviewer loads `review-core` plus `wagey-review-checklist`.
4. Do not fix anything during review. If findings justify a fix, present them and wait for approval before routing to `coder` or `debugger`.
5. Report findings by severity with file and line references, and mark consensus vs single-model findings.
