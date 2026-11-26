---
name: Wagey Admin Settings
description: Conventions for the Admin Settings panels in the Wagey admin — retire-not-delete, upsert writes, flag defaults, id comparisons, panel layout and confirm wording. Load for any Admin Settings, company configuration, employment status, identity document, allowance, compensable time, holiday or payroll group task.
---

# Admin Settings panels

## Shape of the feature

`AdminSettingsPage.vue` is a single static page (not lazy) that hosts one panel component per tab,
under `components/pages/AdminSettings/`. Each panel has a matching composable in `composables/admin/`
and a shared reading module in `composables/utils/`. Panels are not marked `dash-page-body`, so their
empty state is `.modern-table-container > .dash-empty`.

The page is reused by the router across tabs, so it **watches `route.query`** — `onMounted` alone
misses a deep link aimed at an already-open settings tab. It consumes the deep link before the first
fetch and then clears it.

## Retire, do not delete

Several of these resources have no working `DELETE`. The pattern is a flag flip, and the exact flag
differs per feature:

| Feature | Write | Reads as active when |
|---|---|---|
| Employment statuses | `DELETE` retires (`is_selectable: false`), `PATCH { is_selectable: true }` restores | `is_selectable` |
| Identity document types | no `DELETE` at all — retire with `is_active: false` | `is_active` |
| Payroll groups | row menu `PATCH`es `is_active` | `is_active` |
| Compensable time categories | `is_active` | **absent means active** |
| Allowance types | `is_active` | **absent means active** |
| Holidays | `is_active` | `is_active` |
| Devices | `PATCH` `is_active: false` — one-way, no reactivate | — |

Rules:

1. Test flags with `!== false`, not truthiness. A row carrying no flag at all is active, and a truthy
   test drops every such row.
2. The **default** employment status cannot be retired, and is changed only from the row menu
   (`{ is_default: true }`), because the API refuses to unset it.
3. Retiring keeps the row, its `employee_count` and the employees on it. Say so in the confirm — the
   user is worried about the people, not the record.
4. Writes invalidate the relevant downstream cache. Employment-status writes must invalidate the
   Employees row menu's `useEmploymentStatuses` cache.

## Upserts

The per-employee identity-document `POST` is an **upsert keyed by `document_type`**:

- `201` with `replaced: true` — the value changed
- `200` with `unchanged: true` — same value, nothing happened

Its `PATCH` carries only `is_verified` / `is_active`. Changing a number is another `POST`, not a PATCH.
`utils/identityDocuments.js` owns the normalisers and builds the request body as JSON unless a file is
attached. An absent `is_active` means active.

## Ids and option lists

- `default_allowance_types` on a compensable-time category is a **list of ids, not objects**.
- Ids compare as strings — use `sameId` from `utils/compensableTime.js`, because the payload mixes
  numeric and string ids.
- `utils/compensableTime.js` is the single reading shared by the panel, the subcategory dialog and the
  Request page's compensable tab. Extend it rather than reading the payload in a component.
- Contract terms: `utils/contractTerms.js` is the single source (`PAY_TYPE_OPTIONS`,
  `WORK_HOURS_BOUNDS`, `workHoursDefaultFor`, `normaliseWorkHours`). `pay_type` is
  `monthly | daily | hourly`, all three sharing the 8–48 hours-per-week span.
- Work-hours **mode** is not a field; it is one of two payroll eligibilities
  (`Work Hours Flexible` / `Work Hours Strict`).
- CTO eligibility is **monthly-only**: `eligibilitiesForPayType()` strips it — plus ids the catalogue
  cannot resolve — from any non-monthly write. Without that, a hidden checkbox sends an id the user
  cannot see and the backend rejects the write.

## Confirm wording

Wording is computed from live reactive state, so each feature owns a builder beside the panel:
`AdminSettings/payrollGroupConfirm.js`, `employmentStatusConfirm.js`, `holidayConfirm.js`, and
siblings.

Rules:

1. The builder returns a plain object: `title` / `sub` / `icon` / `tone` / `name` / `sentence` /
   `note` / `actionLabel` / `buttonClass` / `cancelable` / `facts`.
2. `ConfirmDialog.vue` renders it with no slot and no branch. If the wording needs a new shape, extend
   the builder, not the component.
3. `note` is optional and must be truthful: terminate has no note because it is reversible; retire
   carries one because the row survives.
4. `cancelable: false` is an alert, and is why notices use `buildNotice` rather than a confirm.
5. `ReviewPage` left the bare `$q.dialog` list by taking `ConfirmDialog` + `reviewConfirm.js`.
   Thirteen decision-confirms still use bare `$q.dialog`, all in `composables/admin/*` plus
   `EmployeeContributionsPanel`. That is the exception, not a pattern to copy — converting one needs an
   imperative host that is not built yet.

## Tables and forms

- Filters and row actions come from the panel's shared reading module so the table, the card list and
  the tiles cannot disagree.
- Row menus are `q-menu` + `q-list`; the destructive item goes last and is styled as such.
- Fields use `__field` + `__field-label`; never a floating label.
- Money in a settings panel still goes through `formatCurrency` / `formatCurrencyPrecise`.
- Empty states: `.dash-empty` inside `.modern-table-container`.
