# Skill catalog

Skills are discovered by OpenCode V2 from `.agents/skills/<id>/SKILL.md`. The ID is the directory
name. The `skill` tool loads a skill on demand, so this list is a routing aid, not a prompt.

Pick the **narrowest** skill that covers the task. When two apply, the repository-specific one wins.

## Repository skills (this project)

| Skill | Load it when |
|---|---|
| `wagey-quasar-vue` | Writing any component, page, dialog, stylesheet or table. Design tokens, dialog chrome, empty states, toasts, avatars, deep links. |
| `wagey-api-auth` | Touching a request, a response, the axios instance, the 401 flow, company scoping, or the dev proxy. |
| `wagey-payroll-domain` | Any payroll, disbursement, cash-advance, contribution, tax, adjustment, payslip or payout-group work. |
| `wagey-time-and-money` | Any date, shift time, duration, timesheet total, leave span, or peso figure. |
| `wagey-verification` | Before declaring a change done; also the verifier's gate list. |
| `wagey-review-checklist` | Reviewing a diff in this repo. Pairs with `review-core`. |
| `wagey-admin-settings` | Admin Settings panels and company configuration (statuses, document types, allowances, compensable time, holidays, payroll groups). |

## Orchestration and process

| Skill | Load it when |
|---|---|
| `planning-structure` | Planning tracks, epics/feature slices, readiness gate, plan delta. |
| `research-discovery` | Broad-to-narrow read-only discovery. |
| `memory-management` | Deciding what belongs in `.agent-memory/` versus session memory. |
| `git-worktree` | Parallel work needing filesystem isolation. |
| `review-orchestration` | Choosing single vs multi-model review; post-implementation review gates. |
| `review-core` | Mandatory contract for every reviewer. |
| `multi-model-review` | Consensus scoring and consolidation for the review trio. |

## Engineering quality

| Skill | Load it when |
|---|---|
| `code-quality` | Implementation or review heuristics across the stack. |
| `testing-qa` | Validation strategy. In this repo the only automated gate is lint; see `wagey-verification`. |
| `security-best-practices` | Auth, input validation, data handling, defense in depth. |
| `api-design` | Designing or evolving an endpoint contract. |
| `frontend-architecture` | Structure, state, performance, maintainability. |
| `frontend-design` | Non-trivial visual design work. |
| `web-design-reviewer` | Site-level visual/accessibility review. |

## Bounded self-improvement

| Skill | Load it when |
|---|---|
| `self-improvement-governance` | Before routing anything to `improvement-analyst` / `improvement-evaluator`. |
| `self-improvement-evaluation` | Reviewing an evaluator decision. |
| `task-summary-reuse` | The only auto-mutable overlay; additive prompt/skill reuse. |

## Deliberately absent

`android`, `ios`, `kotlin`, `swift`, `typescript-patterns`, `data-transformation-etl` and
`database-optimization` ship in the upstream workflow repo but were not installed: this is a
JavaScript-only Vue SPA with no mobile target and no database layer. Installing them would advertise
irrelevant instructions to the model on every step.
