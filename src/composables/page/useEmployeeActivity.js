/**
 * One employee's activity feed — `GET /audit/employees/{company_id}/{employee_id}/activity/`.
 *
 * The fifth sibling of `useAssignmentHistory.js`, `useContractHistory.js`,
 * `useAttendanceHistory.js` and `usePayrollTransferHistory.js`, and it keeps the
 * same public surface so the page can hold it in the same map and drive both
 * renderers from one descriptor. It is deliberately **not** built on
 * `createHistorySource`, for three reasons that are all in the payload:
 *
 *   - the path is keyed by an employee, so the call takes an id and refuses to
 *     issue one without it;
 *   - the response is one envelope (`{ employee, date_from, date_to, modules }`)
 *     rather than a page of `results`, so there is no page walk to share;
 *   - `limit` is per module, not per request, so the truncation cap means
 *     something different from the other four.
 *
 * ── Why no roster scoping ────────────────────────────────────────────────────
 * The company and the employee are both in the path, so a response cannot contain
 * another workspace's rows. `companyScoped` is true whenever a response landed,
 * which is a statement of fact rather than a guess.
 *
 * ── Why the date span is not sent ────────────────────────────────────────────
 * The endpoint accepts `date_from` / `date_to`, but the page's contract on every
 * other tab is that a filter narrows the complete loaded set, and it says so in
 * its truncation note. Fetching once at the documented maximum and filtering here
 * keeps that true. The cap is per module (`ACTIVITY_LIMIT`), and `truncated`
 * reports it honestly rather than letting a capped list look complete.
 *
 * The payload's readings — the modules, the actions, the sentence and the day —
 * live in `composables/utils/employeeActivity.js`.
 */
import { computed, ref } from 'vue'
import { api } from 'src/boot/axios'
import { useCompany } from 'src/composables/page/useCompany'
import { createRequestToken } from 'src/composables/utils/requestToken'
import { extractErrorMessage } from 'src/composables/utils/http'
import { ACTIVITY_LIMIT, readEmployeeActivity } from 'src/composables/utils/employeeActivity'
import { auditSource } from 'src/composables/utils/auditSources'

// The endpoint is declared once, with the descriptor, so this composable and the
// page cannot disagree about the path.
const SOURCE = auditSource('employeeActivity')

export function useEmployeeActivity() {
  const { companyId } = useCompany()

  const rows = ref([])
  const loading = ref(false)
  const error = ref('')

  // The number of activities loaded. The payload has no count, so this is the
  // rows themselves — there is nothing else to say.
  const totalCount = ref(null)

  // True when any module hit the endpoint's per-module cap. See the module
  // header: this is not "the request was cut short", it is "a module has more
  // events than the page loaded".
  const truncated = ref(false)

  // Reported by the other sources when their rows could not be narrowed to the
  // workspace. This path is company-scoped, so it is true whenever a response
  // landed; false only while there is nothing to describe.
  const companyScoped = ref(false)

  // Responses do not arrive in the order they were sent, and this feed can be
  // refetched by a picker change landing on top of a slow first load. One guard
  // for the one piece of state published here.
  const guard = createRequestToken()

  const hasRows = computed(() => rows.value.length > 0)

  /**
   * Load one employee's activity for the company currently selected in the
   * workspace switcher.
   *
   * The company is resolved per call rather than captured when the composable
   * was created, so a switch mid-session cannot leave one workspace's feed on
   * screen under another's name. The employee is an argument for the same reason:
   * the picker can change faster than the API answers.
   *
   * @param {string|number} employeeId  the employee uuid (or id) the path wants
   * @returns {Promise<Array>} the rows published, or [] when nothing was asked
   */
  async function fetchHistory(employeeId) {
    const company = companyId.value
    if (!company) {
      rows.value = []
      totalCount.value = null
      truncated.value = false
      companyScoped.value = false
      error.value = 'No company selected.'
      return []
    }

    // No subject, no request. An empty path segment is a 404 from the router, not
    // a statement about the employee — the page shows its "choose an employee"
    // prompt for this instead.
    if (employeeId == null || employeeId === '') {
      rows.value = []
      totalCount.value = null
      truncated.value = false
      companyScoped.value = false
      error.value = ''
      return []
    }

    const token = guard.next()
    loading.value = true
    error.value = ''

    try {
      const response = await api.get(SOURCE.urlFor(company, employeeId), {
        params: { limit: ACTIVITY_LIMIT },
      })

      // A newer call has already answered; drop this one rather than letting an
      // older feed overwrite it.
      if (!guard.isCurrent(token)) return rows.value

      const { rows: next, truncated: capped } = readEmployeeActivity(
        response.data,
        ACTIVITY_LIMIT,
      )

      rows.value = next
      totalCount.value = next.length
      truncated.value = capped
      companyScoped.value = true
      return rows.value
    } catch (err) {
      if (!guard.isCurrent(token)) return rows.value

      const status = err?.response?.status
      // Permission is the one failure worth its own wording: an admin without the
      // audit role should be told they lack it, not that the feed is broken.
      // Everything else goes through the shared extractor, which passes the
      // server's own `detail` through — including its 404 "Employee not found in
      // this company."
      error.value =
        status === 401 || status === 403
          ? "You do not have permission to view this employee's activity."
          : extractErrorMessage(err, "Could not load this employee's activity.")
      rows.value = []
      totalCount.value = null
      truncated.value = false
      companyScoped.value = false
      return []
    } finally {
      if (guard.isCurrent(token)) loading.value = false
    }
  }

  function clearError() {
    error.value = ''
  }

  /**
   * Drop everything and invalidate any request still in the air.
   *
   * Called on a company switch, on a source switch and on a picker change: a
   * sentence, a module or a filter from the previous choice means nothing in the
   * next one, and a response for the old choice must not land after the reset.
   */
  function reset() {
    guard.next()
    rows.value = []
    totalCount.value = null
    truncated.value = false
    companyScoped.value = false
    error.value = ''
    loading.value = false
  }

  return {
    // state
    rows,
    hasRows,
    loading,
    error,
    totalCount,
    truncated,
    companyScoped,
    // methods
    fetchHistory,
    clearError,
    reset,
  }
}
