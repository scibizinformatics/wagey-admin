---
name: Wagey Review Checklist
description: Repo-specific review checks for the Wagey admin — the failure modes that already exist here, so a review finds real regressions instead of generic style notes. Load alongside review-core for any diff in this repository.
---

# Wagey review checklist

Run these in order. Each one corresponds to a failure that has actually happened in this codebase,
not a generic best practice.

## 1. Is the file even live?

Superseded modules remain on disk and plans name files that no longer exist. Before flagging or
praising a file, find its importers:

```bash
git grep -l ComponentName src
```

Known dead: `AnnouncementsPanel`, `NeedsYourAttentionPanel`, `NotificationsPanel`,
`PayrollReadinessPanel`, `PayrollStatusPanel`, `PendingSwapsPanel`, `RecentActivityPanel`,
`SiteStatusPanel`, `QuickActionsBar` (all under `components/pages/Dashboard/`),
`composables/disbursement/stubData.js`, `composables/payroll/usePayoutData.js`,
`composables/page/useSwapRequests.js`, `constants/payoutSteps.js`, `composables/admin/index.js`,
`pages/IndexPage.vue`, `src/index.template.html`. `src/services/` must stay empty.

Reviewing a dead file is a false positive. Reviewing a **live** file that duplicates a dead one is a
finding.

## 2. Money and null

- Figures go through `formatCurrency` / `formatCurrencyPrecise` from `composables/utils/format.js`.
  A hand-rolled `toFixed(2)` or a literal `$` / `₦` is a defect — the app is ₱-only.
- Contribution and adjustment figures that carry more than two decimals must use
  `formatCurrencyPrecise`, or they will disagree with the payroll score behind them.
- `null` must never render as `₱0.00`. "Unreadable" and "zero" are different facts.
- Totals on adjustments are the **server's** (`manual_additions`, `manual_deductions`,
  `total_deductions`, `net_pay`). A client-side re-sum is a defect, because it can disagree about
  whether a reverted row counts.

## 3. Dates, instants, hours

- `toISOString().slice(0,10)` anywhere is a defect; use `calendarDate.js`.
- A bare shift time routed through `formatInTimezone` is a defect (it shifts by the offset).
- A `ref` holding `todayIso()` is a defect; call it per use.
- A decimal hour rounded anywhere except `decimalHoursLabel`, or a `toFixed` used to round one, is a
  defect. Summing pre-rounded values is also a defect.
- A `null` duration printed as `0.00` is a defect.

## 4. Data flow and races

- Every fetcher that publishes into shared state needs a guard: `createRequestToken()` +
  `isCurrent(token)`, or a per-key `AbortController` in `usePayroll.js` style. One guard per
  published ref.
- Every module-level cache must be keyed by **company**. A bare string key serves the previous
  workspace's data after a switch. This already broke the disbursement cutoff cache.
- Bulk writes must use `Promise.allSettled` (or per-item try/catch), count outcomes, and refetch.
  Bare `Promise.all` for writes, or one try/catch around a loop, is a defect. `skipped` is not
  `failed`.
- Cross-page invalidation goes through `invalidateEmployeeBalances()` / `balancesRevision`, not a
  local ref.

## 5. Irreversible actions

- A `commit*` writer must be reachable **only** from a confirm's `@confirm`, so `:loading` can cover it
  and block a second click. Writing from the opener handler is a defect.
- Wording must come from a builder module (`*Confirm.js`, `confirmWording.js`), rendered by
  `ConfirmDialog.vue`. Re-typing head/footer, or `$q.dialog({ html: true })`, is a defect.
- A decision requiring **input** (a rejection reason) needs a bespoke dialog, not `ConfirmDialog`.
- A destructive payroll action without a confirm gate is a finding regardless of how small it looks.

## 6. HTTP and auth

- `import { api } from 'boot/axios'` only. A token read from storage is a defect.
- `companyId` must be re-resolved per request from `useCompany()` (a computed), not snapshotted.
- Errors go through `extractErrorMessage`. A hand-rolled `detail || message` chain is a defect unless
  the site is one of the two commented exceptions.
- A genuinely-answer status (e.g. "no settings row") should use `expectedStatuses: [404]` instead of
  a swallowing `catch`.
- A new top-level endpoint prefix must be added to the general proxy array in `quasar.config.js`; a
  new `/payroll/<subpath>` must be added to the payroll allowlist. Otherwise it works in prod and
  404s in dev.

## 7. Vue / Quasar specifics

- `<script setup>` with plain JS; a `.ts` file or type annotation is a defect.
- `--dash-*` tokens, not legacy `$primary` / `$gray-*`.
- Dialog fields use `__field` + `__field-label`, never a floating label.
- `dash-page-body` must not carry a `min-height`.
- New toast call sites use `useToast`, not `$q.notify`.
- Employee avatars come from a shared `employeeIndex`, not a per-row lookup.
- A new route in `routes.js` without a `navGroups` entry in `MainLayout.vue` is unreachable — flag it
  and say whether that is intended (deep-link-only pages exist).

## 8. Verification claim

- "Tests pass" is impossible here: there is no test suite. The claim must be `npm run lint` (or
  `npx eslint <file>`) plus a named manual check.
- "Ran `npm run format`" is a defect: it rewrites ~150 unrelated files.
- A build claim that cites `Conflicting order` CSS warnings as a failure is wrong — they are
  pre-existing noise.

## Output

Order findings by severity. For each: file:line, what breaks, and why it matters **in this app**
(a wrong peso on a payroll outranks a naming preference). Separate consensus findings from
single-model findings when running in the multi-model path. Do not restate the diff back to the
author.
