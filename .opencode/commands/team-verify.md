---
description: Run the independent verifier against a claimed change
agent: orchestrator
---

Run acceptance verification for the following claim. Do not modify any file:

$ARGUMENTS

Rules:

1. Route to `verifier` with the claim, the changed files (or diff summary) and the verification scope.
2. The verifier must execute the project gates, not inspect code: `npm run lint` or `npx eslint <changed files>`, plus `npm run build` only when bundling, imports or global CSS order can change.
3. `npm test` is a no-op and must never be reported as a pass. There is no test suite.
4. Report `Verification Verdict: PASS` or `BLOCKED` with the exact command output that decided it.
