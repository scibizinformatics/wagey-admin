/**
 * Payroll-transfer audit trail — `GET /audit/payroll-transfers/history/{company_id}/`.
 *
 * The fourth sibling of `useAssignmentHistory.js`, `useContractHistory.js` and
 * `useAttendanceHistory.js`, and shaped the same way: the page switches trails
 * with a dropdown and drives both renderers from one descriptor, so a difference
 * in the public surface would surface as a blank table on one tab rather than as
 * a compile error.
 *
 * ── Why it narrows by company rather than by the roster ──────────────────────
 * The path already carries the company id, and the payload has no `company` field
 * to check it against — but it has no `employee_name` either. The factory's
 * default roster pass would therefore drop *every* row: the roster is keyed by
 * name, and these entries name nobody. `scopeEntriesToCompany` is the reading for
 * a path-scoped payload: it keeps the rows, flags them scoped, and its own
 * `company` check is a no-op over entries the backend never stamps.
 *
 * For the same reason the server's `count` is the right figure
 * (`countFrom: 'server'`): the path already scoped it, and the client-side
 * narrowing removed nothing.
 *
 * The payload's readings — the message, the actor, the stamp and the day — are in
 * `composables/utils/payrollTransferHistory.js`.
 */
import { normalisePayrollTransferHistory } from 'src/composables/utils/payrollTransferHistory'
import { scopeEntriesToCompany } from 'src/composables/utils/auditRows'
import { createHistorySource } from 'src/composables/utils/historySource'

export const usePayrollTransferHistory = createHistorySource({
  urlFor: (company) => `/audit/payroll-transfers/history/${company}/`,
  normalise: normalisePayrollTransferHistory,
  scope: (entries, employees, company) => scopeEntriesToCompany(entries, company),
  countFrom: 'server',
  subject: 'the payroll transfer history',
  permission: 'the payroll transfer history',
})
