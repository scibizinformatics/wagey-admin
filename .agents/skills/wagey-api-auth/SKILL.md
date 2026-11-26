---
name: Wagey API and Auth
description: How the Wagey admin talks to the Django REST backend — the axios instance, bearer/CSRF headers, the 401 refresh, company scoping, error extraction, expected 404s, path style, and the dev-proxy allowlists that silently break endpoints. Load for any request/response work.
---

# Wagey API and auth

## The one client

```js
import { api } from 'boot/axios'
```

`src/boot/axios.js` owns the instance. Do not create another, do not use `fetch` for app data, and do
not import the deprecated `BASE` re-export from `composables/utils/http.js`.

- **Request interceptor** attaches the bearer token and the Django `X-CSRFToken` header. If the store
  holds no token it **refuses to send**, rejecting locally with `code: 'ERR_NO_SESSION'` — unless the
  path is in `PUBLIC_PATHS` or the caller passed its own `Authorization`.
- **Never** read the token from `localStorage`/`sessionStorage`. Use `useAuthStore().token` from
  `boot/auth`.
- The only hand-built `Authorization` headers are the three login-flow lookups in
  `composables/page/useAuth.js`. They are correct; the interceptor's `readAuthHeader` check exists to
  let them through. Do not "fix" them.

## Auth lifecycle

- Auth store lives in `src/boot/auth.js`, not `src/stores/`. Its `state()` runs during boot before
  mount and **must not throw**.
- **401 is recoverable:** the interceptor refreshes once (shared across a parallel wave so a rotating
  refresh token cannot be spent twice) and replays. Only a failed refresh ends the session.
- Ending a session must clear the **store**, then do a real page reload. A `location.href` from
  `#/app/...` to `#/login` is a same-document hash change that never reloads — the old JS keeps
  running with stale state.

## Company scoping

Every request is scoped by the active company:

```js
const { companyId } = useCompany()
```

`companyId` is a **computed**, not a snapshot. Re-resolve it per request, and verify the response's
company matches before publishing. The standalone `resolvedCompanyId()` is the localStorage fallback
— do not hand-roll another one.

Module-level caches must be **keyed by company**. A bare string key served the previous workspace's
rows after a company switch; this bit the disbursement cutoff cache in `useDisbursementApi.js`.

## Errors

```js
import { extractErrorMessage } from 'composables/utils/http.js'
catch (error) {
  toast.error(extractErrorMessage(error, 'Could not load payroll runs'))
}
```

No hand-rolled `data.detail || data.message || ...` chains. Two sites hand-roll on purpose and are
commented: `ReviewPage.vue`'s `serverMessage` (must return `''`) and `EmployeesPage.vue`'s
`addEmployeeErrorMessage` (prints every field error).

**A status that is genuinely an answer** gets `expectedStatuses: [404]` in the request config:

```js
await api.get(url, { expectedStatuses: [404] })
```

That only silences the error log — the promise still rejects, so the caller's own handling is
unchanged. It is used for "no settings row yet", payout-group dashboards, instance endpoints, and
cutoffs outside the company's cutoff type ("no runs here").

## Paths

Leading-slash absolutes everywhere: `/organization/...`, `/attendance/...`, `/payroll/...`. Three
call sites in `composables/useNotifications.js` omit the slash and resolve by accident — do not copy
them.

## Dev proxy (this bites only in dev)

`quasar.config.js` computes the proxy **before** Quasar parses `.env`, so a `.env` `API_BASE_URL` does
not move it. Three entries:

1. **General array** — every plain HTTP top-level prefix. A **new top-level prefix belongs in this
   array**, not as a fourth proxy object: http-proxy-middleware registers a `close` listener per
   entry and Node warns past ten listeners.
2. **`/payroll/*`** — a narrow enumerated allowlist so refreshing `/app/payroll` is not forwarded to
   Django. A new `/payroll/<subpath>` endpoint must be added **explicitly** or it 404s in dev and
   works in prod.
3. **`/ws/notifications`** — separate only for `ws: true`.

Known gap: `/payroll/employee/payslips/*` and `/employee/payslips/` are in neither list, so they fail
in dev only. Those functions currently have no callers; do not wire them up without fixing the proxy.

## Env and build defines

`.env` **is** loaded by `@quasar/app-webpack` and its values win over `webpack.DefinePlugin` in
`quasar.config.js` (the build warns about the conflict). The proxy target is the exception — export
`API_BASE_URL` on the shell for that. Only three places read the defines: `baseURL` in
`boot/axios.js`, the deprecated `BASE` re-export, and `composables/useWebSocket.js`. In dev `baseURL`
is `''` and everything goes through the proxy; the absolute base is production-only.

## Response-shape traps

This API does not use one envelope. Read defensively per endpoint, and prefer what the code already
does in that feature:

- `res.data?.data ?? res.data?.results ?? res.data` for list endpoints that wrap
- `data.data ?? data` for labor-rule settings
- `is_active !== false` (not truthy) for rows that omit the flag
- ids compare as strings (`sameId`) in compensable-time work

When a payload has two vocabularies for the same figure, extend the existing reader instead of adding
a new sweep — e.g. `amountFrom` in `components/pages/Payroll/salaryBreakdown.js`.
