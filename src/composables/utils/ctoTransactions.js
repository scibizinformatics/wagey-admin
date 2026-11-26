/**
 * Reading one employee's CTO ledger from
 * `GET /attendance/cto-transactions/<company_id>/?employee_id=<uuid>`.
 *
 * The endpoint answers a bare array of rows:
 *
 *   { id, amount, transaction_type, transaction_type_display,
 *     overtime_record, leave_application, date, reason,
 *     created_by_name, created_at }
 *
 * `amount` is decimal hours, the same unit `Add CTO balance` writes and the
 * Employees table prints beside the `h` suffix. A row is normally signed: earned
 * CTO arrives positive, a usage negative. The sign is the row's own; this module
 * never derives it from `transaction_type`, because the type list is the backend's
 * and an unrecognised one must still print its figure rather than disappear.
 *
 * `date` is a calendar day and goes through `longLabel`; `created_at` is an
 * instant and goes through `formatDateTime`, which prints the reader's timezone.
 * Neither is parsed by hand.
 */
import { decimalHoursLabel, formatDateTime } from 'src/composables/utils/format'
import { longLabel } from 'src/composables/utils/calendarDate'
import { describeCtoReason } from 'src/composables/utils/ctoReason'

export const CTO_EM_DASH = '\u2014'

/** A decimal string (or number) into a number, or `null` when it is unreadable. */
function amountOf(value) {
  if (value === null || value === undefined || value === '') return null
  const amount = Number(value)
  return Number.isFinite(amount) ? amount : null
}

/** A payload string without surrounding whitespace; absent becomes ''. */
function textOf(value) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

/** `earned` -> `Earned`, for a row whose server display name is missing. */
function prettifyType(value) {
  const raw = textOf(value)
  if (!raw) return ''
  const spaced = raw.replace(/_/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/** One parsed reason fact as display text: hours, Yes/No, or the value itself. */
function reasonFactValue(fact) {
  if (fact.kind === 'boolean') return fact.value ? 'Yes' : 'No'
  if (fact.kind === 'hours') {
    const hours = decimalHoursLabel(fact.value)
    return hours ? `${hours}h` : CTO_EM_DASH
  }
  if (fact.value && typeof fact.value === 'object') return JSON.stringify(fact.value)
  return textOf(fact.value) || CTO_EM_DASH
}

/**
 * One row, in the shape the dialog renders.
 *
 * Nothing is re-summed or re-signed here. An unreadable amount stays `null` so
 * the cell can print an em dash rather than claim the ledger said zero.
 */
function normaliseCtoTransaction(row, index) {
  const id = row?.id ?? null
  const amount = amountOf(row?.amount)
  const date = textOf(row?.date)
  const reason = textOf(row?.reason)
  const described = describeCtoReason(reason)

  const overtimeRecord = textOf(row?.overtime_record) || null
  const leaveApplication = textOf(row?.leave_application) || null

  return {
    key: id !== null ? `id:${id}` : `row:${index}`,
    id,
    amount,
    typeLabel:
      textOf(row?.transaction_type_display) ||
      prettifyType(row?.transaction_type) ||
      'Transaction',
    date,
    dateLabel: date ? longLabel(date) : CTO_EM_DASH,
    // The raw string is kept for anything that needs to see the server's own
    // words; the dialog renders the three derived fields below instead.
    reason,
    reasonTag: described.tag,
    reasonText: described.text,
    reasonFacts: described.facts.map((fact) => ({
      ...fact,
      value: reasonFactValue(fact),
    })),
    overtimeRecord,
    leaveApplication,
    sourceLabel: overtimeRecord
      ? 'Overtime record'
      : leaveApplication
        ? 'Leave application'
        : '',
    sourceIcon: overtimeRecord ? 'o_schedule' : leaveApplication ? 'o_event_busy' : '',
    createdByName: textOf(row?.created_by_name),
    createdAtLabel: formatDateTime(row?.created_at),
  }
}

/**
 * The payload as rows, newest first.
 *
 * Newest first is a ledger's reading order, not the server's guarantee. Ties on
 * `date` fall back to `created_at`, so several adjustments made on one day still
 * read downward in the order they were recorded. A row carrying neither sorts
 * after the dated ones and keeps its arrival order, which is all that can be said
 * about it.
 */
export function normaliseCtoTransactions(payload) {
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.results)
      ? payload.results
      : Array.isArray(payload?.data)
        ? payload.data
        : []

  return [...rows]
    .sort((a, b) => {
      const aKey = `${textOf(a?.date)}|${textOf(a?.created_at)}`
      const bKey = `${textOf(b?.date)}|${textOf(b?.created_at)}`
      return bKey.localeCompare(aKey)
    })
    .map(normaliseCtoTransaction)
}

/**
 * `+3.00h` / `-1.50h` / `—`.
 *
 * The `h` suffix matches the balance cell the reader clicked, so the ledger and
 * the figure behind it are visibly the same unit. A positive row names its sign
 * because "earned" and "used" should be distinguishable without reading the type
 * chip.
 */
export function ctoAmountLabel(row) {
  if (row?.amount === null || row?.amount === undefined) return CTO_EM_DASH
  const hours = decimalHoursLabel(row.amount)
  if (!hours) return CTO_EM_DASH
  return `${row.amount > 0 ? '+' : ''}${hours}h`
}

/**
 * Which way the amount moved, for tone only: `in`, `out`, `zero`, or `unknown`
 * when the payload carried no readable figure.
 *
 * Spending CTO is normal, so `out` is not a warning colour. This only lets an
 * earned row read as a gain and a zero row recede.
 */
export function ctoAmountDirection(row) {
  const amount = row?.amount
  if (amount === null || amount === undefined) return 'unknown'
  if (amount > 0) return 'in'
  if (amount < 0) return 'out'
  return 'zero'
}
