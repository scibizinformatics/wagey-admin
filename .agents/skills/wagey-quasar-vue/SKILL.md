---
name: Wagey Quasar Vue
description: Quasar 2 / Vue 3 JavaScript conventions for the Wagey Web Admin — design-system tokens, dialogs, empty states, toasts, tables, and the Vue patterns this repo actually uses. Load before writing any component, page, or stylesheet here.
---

# Wagey Quasar / Vue conventions

The app is **Quasar 2 + Vue 3 with plain JavaScript** on `@quasar/app-webpack`. No TypeScript, no
Vite, no Composition API `setup` sugar beyond `<script setup>`. Read `AGENTS.md` first; this skill
is the working subset.

## Non-negotiables

1. **JavaScript only.** No `.ts`, no type annotations, no generics. `jsconfig.json` is editor hints.
2. **Hash router** (`vueRouterMode: 'hash'`). Links are `#/app/...`. A hash-to-hash `location.href`
   is a same-document navigation and will **not** reload the page.
3. **Aliases:** `@/*` -> `src/*`; bare `boot/`, `pages/`, `layouts/`, `components/`, `stores/` also
   resolve. Follow whatever the surrounding file already imports; both styles exist.
4. **Stores are only for small persisted global state** (`stores/company.js`, `boot/auth.js`).
   Feature data lives in `composables/page/*.js` exporting refs and async functions.
5. `src/services/` is empty **on purpose**. Do not add files there.

## Design system

- The live design system is `src/css/dashboard.scss` (imported last by `app.scss`). It owns the
  `--dash-*` tokens, `dash-modal` dialog chrome, `dash-qtable` tables and `PageShell.vue`.
- The legacy SCSS `$primary` / `$gray-*` variables are used by **no component**. Use tokens.
- `--q-primary` is re-pointed to `--dash-brand` inside `.q-date` / `.q-time` only. Quasar date/time
  pickers therefore read the brand colour; ordinary buttons do not.
- QBtn compiles `color="primary"` into the **`bg-primary` utility**, not `q-btn--primary`. A
  `.q-btn--primary` override never applies. Target the utility class.
- `material-icons-outlined` in `quasar.config.js` extras backs the `o_*` icon prefix. Removing it
  blanks outlined icons with no build error.

## Dialogs

- Frame: `dash-modal` + `__head` / `__body` / `__foot`. Fields are `__field` + `__field-label`
  above the control. **Never** a Quasar floating label inside a dialog.
- Dialog widths are written twice, compounded with `.q-card`, because Quasar caps a dialog card
  with a two-class selector.
- **Decision confirms:** `components/common/ConfirmDialog.vue` (`v-model` + `@confirm`, `loading`
  owned by the caller; no slot, no branches) rendering `components/common/ConfirmCard.vue`. Wording
  comes from a plain object built by a per-feature module (`Request/decisionConfirm.js`,
  `Payroll/fundingConfirm.js`, `AdminSettings/*Confirm.js`, or `composables/utils/confirmWording.js`).
- **Irreversible writes live behind the gate.** The `commit*` function is reachable only from the
  dialog's `@confirm`, so `:loading` can cover it and block a double click. Never write from the
  handler that merely opens the dialog.
- `cancelable: false` renders a single OK — that is an alert, and it is why the two "No shift on
  this day" notices use `buildNotice` rather than a confirm.
- A confirm that must **collect input** is a bespoke dialog, not `ConfirmDialog`
  (`PayslipRejectDialog.vue` needs a required reason; `DeviceDeactivateDialog.vue` too).
- **Never** `$q.dialog({ html: true })` — no call site uses it and it cannot be styled or made
  accessible.

## Toasts

Use `import { useToast } from 'src/composables/useToast'` and `toast.success/.error/.warning/.info/.loading`.
No new `$q.notify` call sites: `boot/toast.js` keeps it callable as a compatibility shim only.

## Lists, tables, empty states

- A page-level list region carries `dash-page-body`, which exists **only** as a selector prefix for
  the empty-state rules. Never give it a `min-height`.
- Two empty-state vocabularies: `.dash-empty` (most pages, 580px floor) and `.grid-empty` (Request
  tabs, `requestGrid.css`). Admin Settings panels are not `dash-page-body`; they use
  `.modern-table-container > .dash-empty`.
- `TableSkeleton`'s default `rows` is 16, sized to that 580px floor — almost every call site passes
  no `:rows`.
- Employee avatars: build the index **once** with `buildEmployeeNameIndex()` and pass it down as
  `employeeIndex`; read with `avatarFor()` / `employeeByName()` from `composables/utils/employee.js`.
  A name shared by two employees maps to `null` on purpose — fall back to `getInitials()`.

## Composables that are easy to misuse

- Bulk writes: `Promise.allSettled` (or per-item try/catch), count `updated`/`skipped`/`failed`,
  **always refetch**, one message per outcome. Never bare `Promise.all`, never one try/catch around
  a loop.
- Stale responses: `createRequestToken()` from `composables/utils/requestToken.js`, then
  `guard.next()` before the request and `guard.isCurrent(token)` before publishing. One guard per
  published ref. `usePayroll.js` uses a per-key `AbortController` instead when cancelling is worth
  it.
- Cross-page invalidation: `invalidateEmployeeBalances()` / `balancesRevision` in
  `composables/page/useEmployeeBalances.js` is module-level; writers raise it, mounted readers
  `watch` it.
- localStorage: `composables/utils/storage.js` (`readStoredJson`, `readStoredObject`, `writeStored`).
  Four hand-rolled `JSON.parse` sites exist on purpose (`useCompany`, `stores/company`,
  `useWebSocket`, `MainLayout`).

## Deep links

`applyDeepLink()` in `AttendancePage`, `DisbursementListPage`, `AccessCardsPage`,
`AdminSettingsPage`, `ManningPage` and `RequestPage` runs **before the first fetch**, lands the
value in a visible, clearable control, then `router.replace({ query: {} })`. Payroll and
cash-advance **step** pages are the exception: they carry the query via `useCarriedRunQuery()`.

## Routing and navigation

Adding a route to `src/router/routes.js` does **not** add a sidebar entry. `navGroups` in
`src/layouts/MainLayout.vue` is hand-maintained. Page components are lazy `() => import(...)`;
`AdminSettingsPage` is static and ships in the initial bundle.

## Production logging

`console.log/debug/trace` are stripped in production; `console.warn/error` are kept. There is no
error reporting service, so `.warn`/`.error` is the only diagnostic trail.
