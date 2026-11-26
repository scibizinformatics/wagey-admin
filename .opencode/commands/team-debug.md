---
description: Reproduce, diagnose and fix a concrete bug through the debugger
agent: orchestrator
---

Diagnose and fix this concrete failure:

$ARGUMENTS

Rules:

1. Route to `debugger` with whatever reproduction detail exists. A failure without a reproduction is not a debugger task — route to `planner` instead so the missing repro can be specified.
2. The debugger must load `wagey-verification` for the gates and any domain skill the failure touches (e.g. `wagey-payroll-domain`, `wagey-api-auth`).
3. After the fix, run independent review and then `verifier`. Do not close on a self-assessed fix.
4. Report the root cause, the minimal fix, and the verification output.
