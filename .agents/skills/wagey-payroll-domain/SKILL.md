---
name: Wagey Payroll Domain
description: The payroll and money flows in the Wagey admin — disbursement and cash-advance run lifecycles, step pages and carried query, funding/settled/short, contributions and withholding tax, manual adjustments, payslips and disputes, salary breakdown, payout groups. Load for any payroll, disbursement, contribution, payslip or money task.
---

# Wagey payroll domain

## Naming drift — read this first

- `pages/Disbursement/*` is served at **`/app/payroll`**. Its components live in
  `components/pages/Payroll/`.
- The parallel cash-advance flow is `components/pages/CashAdvance/`.
- `DeductionsPage.vue` renders a page titled **Contributions**; its helpers are in
  `composables/utils/contributions.js`.
- Search all three names before concluding a feature does not exist.

## Run lifecycle

`constants/pgiStatus.js` is the live stepper source (`constants/payoutSteps.js` is dead). Step pages
are shells that **carry** the run query — `useCarriedRunQuery()` — rather than consuming it, because
no step endpoint returns the run's name, cutoff or status. Do not apply the "consume the deep link
once" rule to these pages.

`useDisbursementApi.js` is the live API surface. `resetReview` / `resetRelease` are the undo verbs:
whole-run unless given `epi_ids`, offered in the cash-advance run menu behind `reviewConfirm.js`, and
refused once the run has moved past that stage.

**Funding** distinguishes three states, and only two are errors: **short** is a legitimate instalment,
**settled** is exact, **over** is a mistake. Wording lives in `components/pages/Payroll/fundingConfirm.js`.
**Disbursement** must state how many cash payouts a bulk release **excludes** — "Disburse all"
otherwise reads as "everything".

## Contributions and withholding tax

`EmployeeContributionsDialog.vue` is chrome only; the work is in `EmployeeContributionsPanel.vue`
(statutory + tax) and `EmployeeAdjustmentsPanel.vue`, each with its own service
(`useEmployeeContributions.js`, `useEmployeeAdjustments.js`). Do not merge them.

Rules that are easy to get wrong:

- **A mid-month cutoff never carries a tax month.** 16–30 carries `YYYY-MM`; 1–15 carries `null`. Read
  the split from `epi-tax`'s `cutoff.start_date` / `end_date` (`isMidMonthCutoff`), never by parsing
  `cutoffName`.
- A 1st–15th cutoff says "contributions settle on the closing cutoff" and suppresses the server's 404
  line. A **closing** cutoff with `tax_month: null` keeps the configuration wording — that one really
  is unset. No endpoint in this API writes a tax month.
- Before accepting a 404, the panel asks the same route for the run's month (`?year=&month=`, taken
  from `cutoff.end_date`). If that 404s too, it falls back to the read-only month report
  `GET /payroll/employee-contributions/{company_id}/{year}/{month}/` through `useDeductions`.
- That report sends **no `employee_id`**, only `employee_name` / `department_name` — match by uuid
  when present, otherwise exact name, and **refuse a name held by two rows**. Its field names are
  `contributions[].amount` / `monthly_contribution_total` / `total_deducted` / `balance` /
  `deducted_from` / `status`, **not** the `..._employee_share` spellings. Read them through
  `contributionDueOf` / `contributionDeductedOf` / `contributionBalanceOf` /
  `contributionComponentsOf`.
- Report rows are **display-only**: no contribution ids, no per-row deduction state. Nothing there can
  be selected or deducted.
- `tax` comes back as `{ total: "0.00", details: {}, monthly_gross_for_tax: null }` even when never
  applied. Treat it as evidence only when a bracket, a gross figure or a non-zero total accompanies it
  (`taxHeldHere`). Never let `??` prefer that `"0.00"` over the month row's real `tax_amount`.
- Ownership is read from the payload: populated `tax` means the money is on this item; a month-level
  `has_tax`, populated `monthly_tax`, a marker (`applied_to`, `applied_cutoff`, `settled_on`,
  `deducted_from`) or a foreign `epi_id` mean the month is settled elsewhere. That run reads
  **Applied**, names the cutoff, and offers neither Apply nor Revert.

## Manual adjustments

`utils/payrollAdjustments.js` reads `manual_additions` / `manual_deductions` / `total_deductions` /
`net_pay` **straight off the payload**. Never re-sum the rows: a client that re-added them would
eventually disagree with the server about whether a reverted row counts, and that is a wrong number
on a payroll.

Rows are already newest-first — do not reorder. `reverted` is the only documented end state, so
`isApplied` treats anything unrecognised as **applied**: quietly hiding money that was taken is the
worse mistake.

## Payslips and disputes

- The row's `dispute_status` is only a fallback (`PayslipDisputeCell.vue`). The reason text and
  attachment come from a **separate** endpoint, which is why the cell has its own skeleton.
- `PayslipRowMenu.vue` renders only on a disputed row (`isDisputed` in `PayslipsPage.vue`).
- Both decisions are gated: `resolve` / `reject` are openers; `commitResolve` / `commitReject` sit
  behind `ConfirmDialog` and `PayslipRejectDialog`. Rejection requires an admin reason and
  `processIssue(row, action, adminNotes)` applies it to **every open issue** on the payslip —
  `openIssuesOf()` counts only undecided ones, and an absent `status` means open.
- A close watcher drops the pending snapshot, so a reopened dialog cannot resend a stale decision.

## Salary breakdown

`GET /payroll/admin/employee-payroll-item/{id}/earnings/` answers `entries` with `hours` / `gross` /
`ut` / `ut_amount` / `net`, while its documented schema calls the same fields `daily_earnings` /
`total_hours` / `gross_pay` / `undertime_amount` / `net_pay`. `components/pages/Payroll/salaryBreakdown.js`
reads each figure under **both** names via `amountFrom`. A third shape means extending `amountFrom`,
not adding a sweep. Money goes through `toAmount`; `null` never prints `₱0.00`.

## Payout groups

Groups are **deactivated, not deleted**: the row menu `PATCH`es `is_active` (wording in
`AdminSettings/payrollGroupConfirm.js`), and the edit form still carries `is_active` so saving an edit
cannot silently reactivate one.

## Employee balances

Writers call `invalidateEmployeeBalances()` from `composables/page/useEmployeeBalances.js`; mounted
readers `watch(balancesRevision)`. The counter is module-level because the writing page and the
reading page are never mounted at the same time. Its leave-type lookup filters on `uses_balance`, not
`is_paid`.

## Review table contribution column

`EmployeeReviewSummaryItem` carries `contribution` / `contribution_status` for every run and has **no
tax field at all**. A tax figure on a first-half cutoff cannot be read from the table — only from a
month-scoped `epi-tax`.
