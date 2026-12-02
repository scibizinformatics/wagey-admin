/**
 * Per-employee leave accrual — the shared reading of
 * `GET/POST/PATCH /attendance/employee-leave-accrual-configs/{company_id}/`.
 *
 * An `EmployeeLeaveAccrualConfig` is the **only** source of monthly and annual
 * leave credits: an employee without one receives none, which is why the dialog
 * states that in words rather than leaving an empty list to imply it. One row is
 * one (employee, leave type) pair — the API enforces that uniqueness, and
 * `availableLeaveTypes` below keeps the create picker from offering a pair that
 * already exists so the rule is honoured before the round trip.
 *
 * Three things about the payload drive what is here.
 *
 * First, `grant_amount` arrives as a **decimal string** (`"1.50"`, `"15.00"`)
 * and is measured in **days**, not pesos — so it renders through `formatDays`
 * (which trims trailing zeros and answers `—` for an unreadable value) and never
 * through `formatCurrency`.
 *
 * Second, the list endpoint **filters by `employee_id` but does not return it**.
 * A response row carries `employee_name` only, so rows are never reconciled back
 * to an employee id; the scoping happened on the way in.
 *
 * Third, `is_enabled` is optional on the row and its documented default is
 * `true`. Reading it truthily would turn a missing flag into "disabled" and hide
 * an active config, so it is compared with `!== false`.
 */
import { fromIso, longLabel } from 'src/composables/utils/calendarDate'
import { formatDays, sameId } from 'src/composables/utils/leaveTypes'

/** The two cycles the API accepts. Order is the order the toggle renders. */
export const GRANT_TYPES = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'annual', label: 'Annual' },
]

/**
 * `monthly` → "Monthly". An unrecognised value prints itself rather than being
 * folded into one of the two known cycles, so a backend addition is visible
 * instead of mislabelled.
 */
export function grantTypeLabel(value) {
  if (value === null || value === undefined || value === '') return '—'
  const match = GRANT_TYPES.find((option) => option.value === value)
  return match ? match.label : String(value)
}

/** "Dec 2026" from an ISO date, or `''` when it will not parse. */
function monthLabel(iso) {
  if (!iso) return ''
  const date = fromIso(iso)
  if (isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
}

/**
 * One API row into the shape the dialog reads.
 *
 * `grantAmountRaw` is kept as the decimal string for the edit form and
 * `grantAmountLabel` is the display figure; the two are separate so an edit
 * cannot send a rounded number back to a server that holds more decimals.
 */
export function normalizeAccrualConfig(raw) {
  const amountRaw =
    raw?.grant_amount === null || raw?.grant_amount === undefined ? '' : String(raw.grant_amount)

  return {
    id: raw?.id ?? null,
    leaveTypeId: raw?.leave_type ?? raw?.leave_type_id ?? null,
    leaveTypeName: raw?.leave_type_name || 'Leave',
    grantType: raw?.grant_type == null ? '' : String(raw.grant_type),
    grantAmountRaw: amountRaw,
    startDate: raw?.start_date || '',
    isEnabled: raw?.is_enabled !== false,
    notes: raw?.notes || '',
    employeeName: raw?.employee_name || '',
  }
}

/**
 * The credit in days, with the noun: `"1 day"`, `"1.5 days"`, `—` when the
 * figure cannot be read. `null` is not `0` here — an unreadable amount must not
 * print as a zero-day credit.
 */
export function accrualAmountLabel(row) {
  const days = Number(row?.grantAmountRaw)
  if (!Number.isFinite(days)) return '—'
  return `${formatDays(days)} ${days === 1 ? 'day' : 'days'}`
}

/** One line per configured row: `1.5 days · Monthly · from Dec 1, 2026`. */
export function accrualSummary(row) {
  const start = longLabel(row?.startDate)
  return [
    accrualAmountLabel(row),
    grantTypeLabel(row?.grantType),
    start ? `from ${start}` : 'no start date',
  ].join(' · ')
}

/**
 * The behaviour the picked cycle will have, in the words of the API contract:
 * monthly credits in the start date's month and every month after, annual
 * credits on or after the start date and then every 1 January.
 *
 * Deliberately says nothing about proration — the API credits the amount in full
 * each cycle regardless of weekly hours.
 */
export function accrualCadenceHint(grantType, startIso) {
  if (grantType === 'annual') {
    const start = longLabel(startIso)
    return start
      ? `First credit on or after ${start}, then every 1 January.`
      : 'First credit on or after the start date, then every 1 January.'
  }

  const month = monthLabel(startIso)
  return month
    ? `First credit in ${month}, then every month.`
    : 'First credit in the month of the start date, then every month.'
}

/**
 * Leave-type ids that already carry a config for this employee.
 *
 * `editingId` keeps the row being edited out of the set, so its own type stays
 * selectable (and visible) while the form is in edit mode.
 */
export function configuredLeaveTypeIds(configs, editingId = null) {
  return new Set(
    (configs || [])
      .filter((row) => editingId === null || !sameId(row.id, editingId))
      .map((row) => String(row.leaveTypeId)),
  )
}

/**
 * The leave types the create form may still offer: the types that keep a
 * balance (the caller fetches only those) minus the ones already configured
 * here. One row per employee + leave type is the API's rule, so this is what
 * makes it a picker constraint rather than a 400.
 */
export function availableLeaveTypes(types, configs, editingId = null) {
  const used = configuredLeaveTypeIds(configs, editingId)
  return (types || []).filter((type) => !used.has(String(type.id)))
}
