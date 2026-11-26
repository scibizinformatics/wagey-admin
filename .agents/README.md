# Shared agent assets

This directory is the canonical home for reusable agent-facing assets that should be shared across LLM tooling.

## Structure

- `.agents/skills/` — canonical reusable skill catalog and skill definitions for OpenCode and compatible agents
- `.agents/skills/README.md` — human-readable catalog for selecting the narrowest relevant skill
- `.agents/self-improvement/` — bounded self-improvement policy, schemas, scenarios and Python scripts

## Compatibility

OpenCode V2 discovers project skills directly from `.agents/skills` as a project compatibility source
(in addition to `.opencode/skills`). There is **no symlink** here on purpose: a symlink checked out on
Windows becomes a stray text file, and V2 does not need one.

Skill IDs are path-derived: `.agents/skills/<id>/SKILL.md` has the ID `<id>`. Keep the directory name
and the frontmatter `name` aligned, and give every skill a `description` or the model will never see it.

If you add or rename skills, update `.agents/skills/README.md` in the same change.

## The team workflow

The multi-agent control plane lives in `.opencode/agents/` with per-agent models in `opencode.json`.
`orchestrator` is a **primary** agent, but it is not the default: `build` remains the default agent and
the pipeline is opt-in.

| Trigger | What happens |
|---|---|
| `/team <task>` | switches the session to `orchestrator`, which triages and routes (planner → coder → reviewer → verifier) |
| `/team-plan <task>` | routes to `planner`, returns an execution-ready plan, stops at the approval gate |
| `/team-review [scope]` | runs `reviewer-a/b/c` in parallel, then `multi-reviewer` consolidates |
| `/team-verify <claim>` | runs `verifier` against the claim; no source changes |
| `/team-debug <failure>` | routes to `debugger` with the repro, then review and verification |

A command switches the agent for the rest of that session; you do not need to repeat it.

### Agent models

Models are chosen by how much reasoning the role needs, not by role prestige:

| Agent | Model |
|---|---|
| `orchestrator`, `coder`, `reviewer-a` | `opencode/deepseek-v4.1-flash` (cheap output, ~free cached reads) |
| `planner`, `multi-reviewer` | `opencode/glm-5.3` (deepest reasoning per peso) |
| `debugger` | `opencode/deepseek-v4-pro` |
| `designer` | `opencode/qwen3.6-plus` |
| `reviewer`, `reviewer-c`, `verifier`, `improvement-*` | `opencode/glm-5.3-flash` |
| `reviewer-b` | `opencode/qwen3.8-flash` |
| `explore` | `opencode/deepseek-v4.1-flash-free` (zero-retention) |

Change a model by editing `opencode.json` only — the agent bodies live in `.opencode/agents/*.md` and
carry no model.

Avoid the free *stealth* models (Big Pickle, Tidepool, Seaglass, Iceman, Flint) for anything touching
payroll data: their free tier retains prompts and may train on them.

### Verification model

There is no test suite. The gate is `npm run lint`; the verifier is told this explicitly and must
never report `npm test` as a pass. See `wagey-verification`.

### Self-improvement

`.agents/self-improvement/scripts/*.py` need Python on `PATH`. The loop is narrow on purpose: only
`self-improvement-overlays/` is auto-mutable, and routing, permissions, core agents and policy are
protected.
