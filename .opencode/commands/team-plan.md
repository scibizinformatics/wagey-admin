---
description: Plan a task with the team planner, no implementation
agent: orchestrator
---

Plan the following with `planner`. Do not implement, and do not start execution:

$ARGUMENTS

Requirements:

1. Return the plan in the mandatory format (Clarification Status, Planning Track, Objective, Scope, epics or feature slices, ordered steps with owner and file scope, dependencies, Verification, Implementation Readiness, Memory Update, Parallelization Decision, Gaps and Proposed Defaults).
2. Verification must name `npm run lint` (or `npx eslint <file>`) — this repo has no test suite.
3. Stop at the approval gate and wait for the user.
4. If the user later asks for a copy, delegate the write to `coder` at `.opencode/plans/team/<slug>.md`.
