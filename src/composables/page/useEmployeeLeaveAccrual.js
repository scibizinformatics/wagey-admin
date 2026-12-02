import { ref } from 'vue'
import { api } from 'src/boot/axios'
import { createRequestToken } from 'src/composables/utils/requestToken'

/**
 * One employee's leave accrual configs — the rows behind the employee 3-dot
 * menu's "Leave accrual" entry on the Employees page.
 *
 *   GET    /attendance/employee-leave-accrual-configs/{company_id}/?employee_id=<uuid>
 *   POST   /attendance/employee-leave-accrual-configs/{company_id}/
 *   PATCH  /attendance/employee-leave-accrual-configs/{company_id}/{id}/
 *   DELETE /attendance/employee-leave-accrual-configs/{company_id}/{id}/
 *
 * Three notes that are easy to get wrong here.
 *
 * The create body's `employee_id` is the **employee UUID** the page already
 * holds (not an employee-company id), and `leave_type` is the LeaveType id of the
 * same company. The response echoes `employee_name` but **not** `employee_id`,
 * so nothing downstream may reconcile a row back to an employee — the
 * `employee_id` query parameter is the whole of the scoping.
 *
 * The list envelope is not documented as paginated while the rest of this API
 * mixes bare arrays, `{ results }` and `{ data }`; `readList` accepts all three
 * rather than picking one and showing an empty dialog against a backend that
 * chose another.
 *
 * A config is written in full, so the list is always refetched after a write
 * instead of being patched in memory — the server owns the computed stamps
 * (`created_at` / `updated_at`) and the caller renders them.
 */
export function useEmployeeLeaveAccrual() {
  const fetching = ref(false)
  const savingCreate = ref(false)
  /** id of the config currently being patched (toggle or full edit). */
  const savingId = ref(null)
  /** id of the config currently being removed. */
  const deletingId = ref(null)

  /** See `requestToken.js`: only the newest list response may publish. */
  const listGuard = createRequestToken()

  const basePath = (companyId, suffix = '') =>
    `/attendance/employee-leave-accrual-configs/${companyId}/${suffix}`

  function readList(payload) {
    if (Array.isArray(payload)) return payload
    const rows = payload?.results ?? payload?.data ?? payload?.configs ?? []
    return Array.isArray(rows) ? rows : []
  }

  const fetchConfigs = async (companyId, employeeId) => {
    if (!companyId || !employeeId) return []
    const token = listGuard.next()
    fetching.value = true
    try {
      const res = await api.get(basePath(companyId), { params: { employee_id: employeeId } })
      // `null`, not `[]`, when a newer fetch already claimed the state: an empty
      // array is a real answer ("this employee has no config") and publishing it
      // over a fresher list would empty the dialog for a moment.
      if (!listGuard.isCurrent(token)) return null
      const rows = readList(res.data)
      // The `employee_id` filter is not declared in the generated schema (the
      // view filters in `get_queryset`, which spectacular cannot see), so it is
      // taken from the API contract. If a backend change ever drops it, the
      // dialog would list other people's configs — that is worth a line in the
      // diagnostic trail this app keeps instead of an error reporter.
      const names = new Set(rows.map((row) => row?.employee_name).filter(Boolean))
      if (names.size > 1) {
        console.warn(
          '[useEmployeeLeaveAccrual] filtered list answered with',
          names.size,
          'employee names — the employee_id filter may not be applied',
        )
      }
      return rows
    } catch (e) {
      console.error('[useEmployeeLeaveAccrual] fetchConfigs ✖ error', {
        status: e?.response?.status,
        data: e?.response?.data,
        message: e?.message,
      })
      throw e
    } finally {
      if (listGuard.isCurrent(token)) fetching.value = false
    }
  }

  const createConfig = async (companyId, payload) => {
    if (!companyId) throw new Error('No active company')
    savingCreate.value = true
    try {
      const res = await api.post(basePath(companyId), payload)
      return res.data
    } catch (e) {
      console.error('[useEmployeeLeaveAccrual] createConfig ✖ error', {
        status: e?.response?.status,
        data: e?.response?.data,
        message: e?.message,
      })
      throw e
    } finally {
      savingCreate.value = false
    }
  }

  const updateConfig = async (companyId, id, payload) => {
    if (!companyId) throw new Error('No active company')
    if (!id) throw new Error('No accrual config id')
    savingId.value = id
    try {
      const res = await api.patch(basePath(companyId, `${id}/`), payload)
      return res.data
    } catch (e) {
      console.error('[useEmployeeLeaveAccrual] updateConfig ✖ error', {
        status: e?.response?.status,
        data: e?.response?.data,
        message: e?.message,
      })
      throw e
    } finally {
      savingId.value = null
    }
  }

  const deleteConfig = async (companyId, id) => {
    if (!companyId) throw new Error('No active company')
    if (!id) throw new Error('No accrual config id')
    deletingId.value = id
    try {
      const res = await api.delete(basePath(companyId, `${id}/`))
      return res.data
    } catch (e) {
      console.error('[useEmployeeLeaveAccrual] deleteConfig ✖ error', {
        status: e?.response?.status,
        data: e?.response?.data,
        message: e?.message,
      })
      throw e
    } finally {
      deletingId.value = null
    }
  }

  return {
    fetching,
    savingCreate,
    savingId,
    deletingId,
    fetchConfigs,
    createConfig,
    updateConfig,
    deleteConfig,
  }
}
