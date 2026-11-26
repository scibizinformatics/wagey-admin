import { ref } from 'vue'
import { api } from 'src/boot/axios'
import { createRequestToken } from 'src/composables/utils/requestToken'
import { extractErrorMessage } from 'src/composables/utils/http'
import { normaliseCtoTransactions } from 'src/composables/utils/ctoTransactions'

/**
 * One employee's CTO ledger, for the read-only dialog opened from the CTO figure
 * on the Employees page.
 *
 * The dialog owns one employee at a time, so this holds no module-level cache:
 * two employees opened in sequence must not show each other's transactions, and
 * opening the dialog again should re-read after an "Add CTO balance" write rather
 * than serve a list that predates it.
 *
 * The request is guarded with `createRequestToken()` because the figure can be
 * clicked on a second row before the first response lands. Without the guard the
 * slower answer would publish over the newer one and the header would name one
 * employee while the rows belonged to another.
 */
export function useCtoTransactions() {
  const transactions = ref([])
  const loading = ref(false)
  const error = ref('')
  const guard = createRequestToken()

  async function fetchTransactions(companyId, employeeId) {
    transactions.value = []
    error.value = ''
    loading.value = false
    if (!companyId || !employeeId) return []

    const token = guard.next()
    loading.value = true

    try {
      const response = await api.get(`/attendance/cto-transactions/${companyId}/`, {
        params: { employee_id: employeeId },
      })
      if (!guard.isCurrent(token)) return transactions.value

      transactions.value = normaliseCtoTransactions(response.data)
      return transactions.value
    } catch (e) {
      if (!guard.isCurrent(token)) return transactions.value
      error.value = extractErrorMessage(e, 'Could not load this employee’s CTO transactions')
      return []
    } finally {
      if (guard.isCurrent(token)) loading.value = false
    }
  }

  return {
    transactions,
    loading,
    error,
    fetchTransactions,
  }
}
