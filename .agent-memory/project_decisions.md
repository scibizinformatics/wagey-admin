---
last_updated: 2026-03-10
purpose: "Durable project decisions and invariants. Template file for downstream projects."
---

# Project Decisions

## How to Use

- Add entries only when a decision is durable and likely to matter in future sessions.
- Prefer linking to code/paths and stating invariants/constraints over narrative.
- If a decision is superseded, append an "Update" note to the original entry.
- Keep runtime scratch notes out of this file.
- Separate verified repo facts from assumptions or interpretations.

## Entry Template

```md
## <Decision Title> — YYYY-MM-DD

### Facts
- Verified repo facts with file/path references.

### Inferences
- Assumptions or interpretations that still need validation.

### Decision
- The durable rule, invariant, or operating choice.

### Consequences
- What this changes, constrains, or requires going forward.
```

## Onboarding Snapshot Template

Use this after project familiarization / onboarding runs:

```md
## Onboarding Snapshot — YYYY-MM-DD

### Facts
- Major modules / packages
- Run / build / test commands
- Key conventions and invariants
- Top risks or TODOs worth remembering

### Inferences
- Only if necessary, clearly marked
```

## Entries

<!-- Add project-specific durable decisions below. -->

## Leave policies are per-department balance settings — 2026-12-02

### Facts
- `LeavePolicy` no longer grants credits. Its fields are `leave_type` (int), `departments` (int[],
  `[]` = company-wide), `max_balance` (decimal string or null = no cap), `fallback_leave_type`
  (int or null) and `allows_auto_cto` (true / false / **null** = not configured).
  `grant_type` / `grant_amount` / `grant_anchor` / `service_length_required` are gone.
- Endpoints now include read/update/delete: `POST /attendance/leave-policies/assign/`,
  `GET /attendance/leave-policies/leave-type/{leave_type_id}/`,
  `GET|PATCH|DELETE /attendance/leave-policies/{id}/`.
- Rules: one policy per leave type per department, at most one company-wide per type; a
  department-scoped row overrides the company-wide baseline for its departments.
- Rewritten Phase 1 modules: `src/composables/utils/leaveTypes.js`,
  `src/composables/admin/useAdminLeavePolicies.js` (`createPolicy` / `updatePolicy` /
  `deletePolicy`, `busyPolicyId`), `src/composables/admin/useAdminLeaveTypes.js`
  (`saveLeaveType()` takes no arguments; no `policies` key on create or update), and the new
  `src/components/pages/AdminSettings/leavePolicyConfirm.js`.
- Monthly/annual accrual moved to a per-employee `EmployeeLeaveAccrualConfig` and is not read
  anywhere in `leaveTypes.js`.

### Inferences
- Still broken until Phase 2 lands (they import removed exports): `LeaveTypePoliciesDialog.vue`,
  `AdminSettingsPanelLeaveTypes.vue`, and `HolidayTypePoliciesDialog.vue` (the last was not in
  the Phase 1 file list but imports `policyGrantLabel` and reads `policy.isOverlay`).

### Decision
- `max_balance: null` and `allows_auto_cto: null` are preserved verbatim through normalise →
  draft → payload. `??` never `||` for either, and `Boolean()` is never applied to
  `allows_auto_cto`: "no cap" is not zero and "not configured" is not "off".
- `departments: []` is the widest scope, so it must be sent as an empty list, never omitted.

### Consequences
- Any new leave-policy surface reads scope/labels from `leaveTypes.js`
  (`policyScopeLabel`, `policySettingsLabel`, `summarizePolicies`, `findScopeConflict`), not
  from the payload.
- The pre-flight conflict check is a courtesy; the server still owns uniqueness, and a delete
  may legitimately fail once leave has been filed.

### Citations
- `src/composables/utils/leaveTypes.js`
- `src/composables/admin/useAdminLeavePolicies.js`
- `src/composables/admin/useAdminLeaveTypes.js`
- `src/components/pages/AdminSettings/leavePolicyConfirm.js`

### memory_meta
- timestamp: 2026-12-02
- author: DeepSeek V4.1 Flash 1017 (Phase 1 implementer subagent)

## Leave-policy settings UI rebuilt on the new policy shape — 2026-12-02

### Facts
- Phase 2 rewrote the three components that consumed the removed grant exports:
  `LeaveTypePoliciesDialog.vue` (now a settings editor: departments / max balance / fallback
  leave type / auto CTO, plus a row table with edit and delete),
  `AdminSettingsPanelLeaveTypes.vue` (the create dialog no longer carries a "first grant policy";
  column 3 is labelled Settings and reads `policySettingsLabel`), and
  `HolidayTypePoliciesDialog.vue` (picker captions read `usesBalance` / `isPaid`, not a grant rule).
- `useAdminLeaveTypes.saveLeaveType()` takes no arguments; the create body carries no policies.
- `useAdminLeavePolicies` reports a create through `saving` and an update/delete through
  `busyPolicyId` — two different refs for two different spinners.
- Deleting a policy opens `ConfirmDialog` with `buildLeavePolicyDeleteConfirm(policy, leaveType)`;
  that builder returns wording only, so the pending row is held in a separate `pendingRemoval` ref.

### Decision
- The auto-CTO field is a `q-btn-toggle` mapped `unset | yes | no` <-> `null | true | false`;
  a select holding `null` renders as nothing selected and cannot be told apart from a control
  that never loaded.
- A policy write refreshes two views before the dialog closes: the composable list and the
  leave-type rows (`fetchLeaveTypes` + `leaveTypeById`), because the table prints the same policies.
- The dialog raises no policy toasts of its own: `createPolicy` / `updatePolicy` / `deletePolicy`
  already report validation, scope conflicts and failures.

### Consequences
- The Phase 1 inference that these three components were still broken by removed exports is
  resolved; nothing in the tree imports `GRANT_TYPES`, `policyGrantLabel`, `assignPolicy` or
  `includeFirstPolicy` for leave types any more (the holiday `assignPolicy` is a different
  resource).
- Adding a policy field means extending `emptyPolicyDraft` / `policyToDraft` / `policyPayload` in
  `leaveTypes.js` and the controls in the dialog — the table and the preview read the same draft.

### Citations
- `src/components/pages/AdminSettings/LeaveTypePoliciesDialog.vue`
- `src/components/pages/AdminSettings/AdminSettingsPanelLeaveTypes.vue`
- `src/components/pages/AdminSettings/HolidayTypePoliciesDialog.vue`
- `src/composables/admin/useAdminLeavePolicies.js`

### memory_meta
- timestamp: 2026-12-02
- author: DeepSeek V4.1 Flash 1017 (Phase 2 implementer subagent)

## Payroll transfers are the fourth audit trail, and are not roster-scoped — 2026-12-02

### Facts
- `GET /audit/payroll-transfers/history/{company_id}/` returns a paginated `{ count, next, previous,
  results }` whose rows carry only `message`, `transferred_by_name` and `created_at` — no
  `employee_name`, no `company`, no before/after pair, no `id`.
- `createHistorySource` defaults to `scopeEntriesToRoster`, which keys on `entry.employee_name`; that
  payload has none, so the default would drop every row.
- The endpoint caps `page_size` at 100 while the factory asks for 200; the page walk works either way.

### Inferences
- Server-side query params (`action`, `payroll_group_id`, date span) exist but are not echoed in the
  payload, so the page filters the loaded set client-side like its three siblings.

### Decision
- The source uses `scopeEntriesToCompany` + `countFrom: 'server'` (as attendance does), because the
  path is company-scoped and the client-side pass must not remove anything.
- The row is drawn as `rowLayout: 'message'`: the server-composed sentence verbatim, with
  `employeeName` blanked and no avatar/employee column. Parsing "X's payslip for P was transferred
  from A to B" into fields is rejected — the endpoint does not send them and the wording is not a
  contract.
- One change kind (`transferred`); the toolbar now hides a kind filter whose `kindFilters` has a
  single option, because a no-op dropdown reads as broken.

### Consequences
- A new source on this page needs a descriptor with a full vocabulary and columns, a composable built
  from `createHistorySource`, and an entry in `HISTORY_SOURCES` / `SEARCHES` / `SORTERS` in
  `AuditPage.vue`; nothing in the renderers names a source key.
- Adding an employee column or "Employee A–Z" sort to payroll transfers would require a backend
  change, not a client parse.

### Citations
- `src/composables/utils/auditSources.js`
- `src/composables/utils/payrollTransferHistory.js`
- `src/composables/page/usePayrollTransferHistory.js`
- `src/composables/utils/historySource.js`
- `src/pages/AuditPage.vue`

### memory_meta
- timestamp: 2026-12-02
- author: DeepSeek V4.1 Flash 1017 (implementer)

