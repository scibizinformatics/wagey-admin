import { normaliseAttendanceHistory } from 'src/composables/utils/attendanceHistory'
import { scopeEntriesToCompany } from 'src/composables/utils/auditRows'
import { createHistorySource } from 'src/composables/utils/historySource'

/**
 * Attendance audit trail — `GET /audit/attendance/history/{company_id}/`.
 *
 * The third sibling of `useAssignmentHistory.js` and `useContractHistory.js`,
 * and shaped the same way: the page switches trails with a dropdown and drives
 * both renderers from one descriptor, so a difference in the public surface
 * would surface as a blank table on one tab rather than a compile error.
 *
 * Three things are genuinely different here, and each is stated where it happens:
 *
 *   - the company is part of the **path**, so the factory is given `urlFor`
 *     rather than a plain `url`;
 *   - the rows are narrowed by the payload's own `company` field, **not** against
 *     the local employee roster. This trail denormalises `employee_id` and
 *     `employee_name` precisely so a row survives the deletion of the attendance
 *     record and, with it, the employee. A roster pass would hide exactly the
 *     history those snapshots exist to keep;
 *   - the server's `count` is already scoped to the company by the path, so the
 *     header uses it (`countFrom: 'server'`) instead of treating it as a
 *     company-wide figure the way the other two sources must.
 *
 * The payload's readings — action, reason, details, times, stamps — are in
 * `composables/utils/attendanceHistory.js`.
 */
export const useAttendanceHistory = createHistorySource({
  urlFor: (company) => `/audit/attendance/history/${company}/`,
  normalise: normaliseAttendanceHistory,
  scope: (entries, employees, company) => scopeEntriesToCompany(entries, company),
  countFrom: 'server',
  subject: 'the attendance history',
  permission: 'the attendance history',
})
