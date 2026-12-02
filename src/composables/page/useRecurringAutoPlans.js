import { ref } from 'vue'
import { api } from 'src/boot/axios'
import { useCompany } from 'src/composables/page/useCompany'
import { createRequestToken } from 'src/composables/utils/requestToken'
import {
  planForRecurring,
  planWarningText,
  recordCompanyId,
} from 'src/composables/utils/recurringAutoPlans'

const PLANS_PATH = '/organization/recurring-auto-plans/'

// ── Shared state, on purpose ────────────────────────────────────────────────
// The Schedule page reads the list to answer "is this template already
// automated?" and to badge its toolbar, while the management dialog is the only
// writer. Two factories would be two copies of one truth, and the copy that
// missed a write would offer a create the backend then refuses.
//
// Module-level rather than per-call, following the precedent set by
// `balancesRevision` in `useEmployeeBalances.js`: the reader and the writer are
// different components. Unlike a Pinia store this is not persisted and is not
// global application state — it is one feature's cache, and it is cleared the
// moment the active company changes.
const plans = ref([])
const loading = ref(false)
const saving = ref(false)
const loadedCompany = ref(null)

// Two callers (the page and the dialog) can overlap a fetch, and a shared
// boolean would be cleared by whichever answered first — dropping the other
// caller's skeleton while its request was still in flight.
let pendingLoads = 0

// One guard for the published list: the company switch and the post-write
// refresh can overlap, and only the most recently asked-for response may land.
const commitGuard = createRequestToken()

function rowsFrom(data) {
  const rows = data?.data ?? data?.results ?? data
  return Array.isArray(rows) ? rows : []
}

export function useRecurringAutoPlans() {
  const { companyId } = useCompany()

  /**
   * Load the active company's plans.
   *
   * Always asks with `?company=` — without it the endpoint answers for every
   * company the reader is linked to. The rows are filtered by their own
   * `company` field before publishing too, because a workspace switch must not
   * paint one company's automation onto another's board.
   *
   * Throws so the management dialog can say the list failed; the page's own
   * mount call catches and leaves the board alone.
   */
  async function fetchPlans() {
    if (!companyId.value) {
      plans.value = []
      loadedCompany.value = null
      return []
    }

    const askedFor = String(companyId.value)
    // Drop the previous workspace immediately rather than leaving its rows on
    // screen until this request answers.
    if (loadedCompany.value !== askedFor) {
      plans.value = []
      loadedCompany.value = askedFor
    }

    const token = commitGuard.next()
    pendingLoads += 1
    loading.value = true
    try {
      const response = await api.get(PLANS_PATH, { params: { company: askedFor } })
      const rows = rowsFrom(response.data)
      if (!commitGuard.isCurrent(token)) return rows

      plans.value = rows.filter((plan) => {
        const company = recordCompanyId(plan)
        return company == null || String(company) === askedFor
      })
      return plans.value
    } finally {
      pendingLoads -= 1
      loading.value = pendingLoads > 0
    }
  }

  /**
   * Create a plan. `employee_ids` is the whole roster, as employee UUIDs.
   *
   * Returns `{ plan, warning }`. The create response body is not documented and
   * some deployments answer `201`/`204` with nothing at all, so the refreshed
   * list is the reliable source for the plan that now exists. `warning` carries
   * the server's advisory about generation (a shift with no site, a missing OFF
   * shift type) — a successful write, not a failure.
   */
  async function createPlan(payload) {
    saving.value = true
    try {
      const response = await api.post(PLANS_PATH, payload)
      // The write is what the caller needs to hear about; a refresh that fails
      // afterwards is a stale list, not a failed create. The dialog refetches on
      // open, so it corrects itself without claiming the plan was not made.
      await fetchPlans().catch(() => {})
      return {
        plan: planForRecurring(plans.value, payload?.recurring),
        warning: planWarningText(response.data),
      }
    } finally {
      saving.value = false
    }
  }

  /**
   * Update a plan. Send only the fields that change — `employee_ids` replaces
   * the whole roster, and omitting someone is how the API is told to remove them
   * (their future auto-generated shifts are cancelled, past months are kept).
   */
  async function updatePlan(id, payload) {
    saving.value = true
    try {
      const response = await api.patch(`${PLANS_PATH}${id}/`, payload)
      await fetchPlans().catch(() => {})
      return response.data
    } finally {
      saving.value = false
    }
  }

  /**
   * Delete a plan and its generation records. Shifts it already generated are
   * **not** cancelled by the API, which is what the confirm wording says.
   */
  async function deletePlan(id) {
    saving.value = true
    try {
      await api.delete(`${PLANS_PATH}${id}/`)
      await fetchPlans().catch(() => {})
    } finally {
      saving.value = false
    }
  }

  return {
    plans,
    loading,
    saving,
    fetchPlans,
    createPlan,
    updatePlan,
    deletePlan,
  }
}
