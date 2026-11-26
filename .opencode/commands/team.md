---
description: Route a task through the full multi-agent pipeline (plan -> implement -> review -> verify)
agent: orchestrator
---

Run this task through the supervised multi-agent pipeline:

$ARGUMENTS

Start with the Intake Classifier, then route to the smallest valid path. Do not implement anything yourself: every file change goes to `coder`, `designer` or `debugger`, and every non-trivial change passes review and verification before you report back.

If no task was supplied, report the current pipeline state instead: which agents are configured, which models they use, and what the recommended next step is.
