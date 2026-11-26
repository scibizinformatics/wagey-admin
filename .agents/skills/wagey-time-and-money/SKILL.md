---
name: Wagey Time and Money
description: Dates, instants, timesheets, decimal hours, currency and time formats in the Wagey admin. Load whenever a task touches a date, a shift time, a duration, a timesheet total, a leave span, or a peso figure — this repo has four different time shapes and conflating them produces silent wrong numbers.
---

# Time and money in the Wagey admin

## Four different shapes — never convert between them by hand

| Shape | Example | Reader | Writer |
|---|---|---|---|
| Calendar date (`YYYY-MM-DD`) | `2026-09-02` | `toIso`, `fromIso`, `longLabel` | `shiftIso`, `todayIso` |
| Wall-clock time (`HH:mm`) | `08:00` | `parseClockTime`, `formatClockTime` | stored as `HH:mm` |
| Instant (ISO with offset) | `2026-07-01T15:00:00Z` | `formatDateTime` in `utils/format.js` | server-provided |
| Duration (decimal hours / seconds) | `1.02`, `3720` | `decimalHoursLabel`, `durationToSeconds` | backend figure first |

- Calendar dates: `composables/utils/calendarDate.js`. **Never** `toISOString().slice(0,10)` and
  **never** `new Date('2026-09-02')` parsing (UTC shift).
- Call `todayIso()` per use. Caching it in a `ref` leaves an overnight tab reporting yesterday.
- Instants print through `formatDateTime()`, which renders in the reader's timezone and returns an
  unparseable value verbatim rather than blanking it. The disbursement step-5 stamps used to print
  raw `2026-07-01T15:00:00Z` into a table cell.
- `formatClockTime` / `parseClockTime` in `composables/utils/timezone.js` are **wall-clock**, not
  instants. Never route a bare shift time through `formatInTimezone` — it turns 08:00 into 16:00 west
  of Greenwich. `parseClockTime` accepts `6:00 PM`, `0600` and `18:00`.

## Decimal hours — one decision, three consumers

`decimalHoursLabel` in `composables/utils/format.js` is the **only** place the app rounds a decimal
hour. Attendance, card taps and the access-cards monthly total all quote it. Do not reimplement it.

- It rounds on the **scaled integer**, not via `toFixed`. A hundredth of an hour is 36 seconds, so
  exact ties arrive every 36 seconds, and `toFixed` prints `1.02` for a genuine `1.025`.
- **Sum in the base unit and round once at the end.** Three one-minute days are `0.05`, not `0.06`.
- **`null` is not `0`.** "We could not read this" must never print `0.00`.
- Attendance works in **exact milliseconds, backend-first**: `DURATION_UNIT` in
  `composables/utils/attendance.js` pins the undocumented unit in one constant, and
  `attendanceDurationOf` prefers the backend's figure over a re-derivation. The `h/m` label is the
  hover companion to that same number, not a contradiction.
- Card taps and access cards work in **seconds** (`durationToSeconds` in `utils/cardTaps.js`).
  The server's raw duration string is read for seconds but shown verbatim on hover.

## `time_format` is a display setting

`admin/useAdminLaborRuleSettings.js` reads `GET /payroll/admin/company-labor-rule-settings/{id}/` and
takes `time_format` through `data.data ?? data` — the envelope is not uniform, and a wrapped payload
read as a bare one looks like "no setting", i.e. 12h, silently wrong. `expectedStatuses: [404]` makes
"no settings row" a configuration state. `formatCache` is keyed by company.

`AttendanceTimeField.vue` prints 12h or 24h but **stores `HH:mm` under both branches** — nothing on
the write path knows the component exists, which is why the native 12h branch passes its value
straight through. The 24h branch delegates to `components/common/TimeField.vue`, never
`<input type="time">` (no browser draws 24h on request). `TimeField` is **two** typeable dropdowns
(hour `00–23`, minute `00–59`), not one list of whole `HH:mm` strings — otherwise the minute can only
change by picking a different time.

Neither punch is **prefilled**: `openAddDialog()` opens both blank, so a forgotten Time In is caught
by the `Required` rule and the disabled Save rather than filed as a guess.

## Leave

- `/attendance/leave-list/` reports a half day as `total_days: 1` with `total_day_value: "0.50"`.
  Render the **value**, not the count, via `leaveRequestDurationLabel` in `utils/leaveRequests.js`
  (it keeps the `total_days` / `hours` / `N/A` fallbacks). The write side is `leaveDayValue` /
  `leaveDayValueLabel`.
- Cutoff narrowing is **derived client-side** (`utils/leaveCutoffs.js`); the endpoint returns a span
  and accepts no query param.
  - **Overlap, not containment** — a span straddling two cutoffs lists under both.
  - Alias every undocumented field (`NAME_FIELDS` / `START_FIELDS` / `END_FIELDS` accept 7/5/5
    spellings).
  - The option key prefers `id`, falling back to `name:<lower>@<startIso>` so a year of "Semi-monthly"
    cannot collapse into one option.
  - The cutoff cache is keyed by company; a failed fetch degrades silently to the un-narrowed queue.
- Bulk leave decisions are the four-case one: `bulkLeaveOutcome` counts `updated` / `skipped` /
  `failed` and `bulkLeaveOutcomeToast` adds the all-skipped message — `skipped` is not `failed`.

## Money

- `composables/utils/format.js` hardcodes **₱** and is the app-wide formatter. There is no `₦`
  anywhere in the tree.
- `formatCurrencyPrecise` is the third formatter, for money that is not whole centavos: statutory
  contributions and hand-entered adjustments routinely carry more than two decimals (one contribution
  read `319.0033`), and rounding to 2dp makes the figure disagree with the payroll score behind it.
  It renders at least 2, up to 4, trailing zeros past the second trimmed, and rounds on the scaled
  integer so `0.1 + 0.2` prints `0.30`.
- `composables/utils/locale.js` has a **second** `formatCurrency` taking a `countryCode`; it is used
  only by `stores/company.js`.
- `toAmount` returns `null` for unreadable input. `null` never prints `₱0.00`.

## Attendance filtering

`include_unassigned=true` pulls in records orphaned by shift reassignment. The month endpoint carries
year/month in the path. The `employee` param is **probed**, not assumed: `useAttendance.js` latches
`employeeFilterSupported = false` once the backend rejects it.
