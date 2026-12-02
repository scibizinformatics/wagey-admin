/**
 * Payroll-transfer audit rows, as the audit page reads them.
 *
 * `GET /audit/payroll-transfers/history/{company_id}/` answers one entry per
 * payslip moved between payroll groups:
 *
 *   { message, transferred_by_name, created_at }
 *
 * ── The thinnest payload on this page, and it is deliberately not parsed ─────
 * There is no `employee_name`, no before/after pair, no `company` field and no
 * id. The whole event is the server-composed sentence — "Maria Santos' payslip
 * for Nov 16-30, 2026 was transferred from Main Payroll to Second Payroll." —
 * so the row carries that sentence verbatim and draws no "move". Splitting it
 * into employee / period / source group / target group on the client would
 * invent four fields the endpoint does not send, and the sentence is not a
 * contract: the next wording change would quietly empty a column. Search still
 * finds the person, because the message is in the haystack
 * (`matchesPayrollTransferSearch`) — which is why this source also offers no
 * "Employee A–Z" sort.
 *
 * ── The two readings that are not shared ────────────────────────────────────
 *   - `transferred_by_name`, not `updater_name`, so the actor is declared through
 *     `buildAuditEntry`'s `readUpdater` rather than assumed.
 *   - `created_at` is a true instant, so it is printed through `formatDateTime()`
 *     in the reader's own timezone, and its local day (`instantDay`) is what the
 *     page's date span filters on. The payload has no "day the change concerns",
 *     so the recorded day is the only day there is.
 *
 * `employeeName` is blanked on purpose. `buildAuditEntry` would otherwise fill it
 * with "Unknown employee", which is a claim this payload cannot make; the card
 * renderer omits the person entirely for a `rowLayout: 'message'` source.
 */

import { formatDateTime } from 'src/composables/utils/format'
import { AUDIT_SORTS, buildAuditEntry, instantDay, text } from 'src/composables/utils/auditRows'
import { auditSource } from 'src/composables/utils/auditSources'

const SOURCE = auditSource('payrollTransfers')

/**
 * One payload entry to the transfer row both renderers read.
 *
 * @see buildAuditEntry for the shared row shape and the traps in the payload.
 */
export function normalisePayrollTransferEntry(entry, index = 0) {
  const message = text(entry?.message)
  const createdAt = text(entry?.created_at)
  const day = instantDay(createdAt)

  return {
    ...buildAuditEntry(entry, index, {
      kinds: SOURCE.changeKinds,
      // This payload has neither side of a before/after pair, and no value cell.
      readPrevious: () => '',
      readNext: () => '',
      readDate: () => day,
      // A true instant, so it goes through the app's instant formatter; the
      // shared builder splits the result into the day and the clock time.
      readStamp: () => formatDateTime(createdAt),
      readUpdater: (e) => text(e?.transferred_by_name),
      // The entry classifies itself as one fact: this endpoint only records
      // transfers, so there is nothing to derive and nothing to colour apart.
      readChange: () => SOURCE.changeKinds.transferred,
      // No id in this payload, so the key is composed from the fields that
      // identify the entry, plus the index: two transfers recorded in the same
      // second must still be two rows.
      readKey: () => `${createdAt}|${message}|${index}`,
    }),
    // See the module header: this payload names no employee, and a row must not
    // claim it does.
    employeeName: '',
    message,
  }
}

/** The whole response to rows, in the order the server sent them. */
export function normalisePayrollTransferHistory(entries) {
  return (Array.isArray(entries) ? entries : []).map(normalisePayrollTransferEntry)
}

/**
 * Does this row match what was typed?
 *
 * The message is the whole event, so it is the haystack. A payroll-group name or
 * a person's name is in there as text, and the date is searchable as the reader
 * sees it.
 *
 * @param {object} row   a normalised row
 * @param {string} term  already lowercased and trimmed by the caller
 */
export function matchesPayrollTransferSearch(row, term) {
  if (!term) return true
  const haystack = [row.message, row.updaterName, row.dateLabel, row.dateValue]
    .filter(Boolean)
    .join(' ')
  return haystack.toLowerCase().includes(term)
}

/**
 * Sort comparators.
 *
 * Shared with every other source on the page (`AUDIT_SORTS`); this one simply
 * does not offer the `employee` option, because the payload carries no person to
 * order by. The `date` key orders by `created_at`'s local day, which is what the
 * descriptor calls "Recorded date".
 */
export const PAYROLL_TRANSFER_SORTS = AUDIT_SORTS
