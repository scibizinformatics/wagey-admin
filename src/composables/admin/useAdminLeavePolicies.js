import { ref, watch } from 'vue'
import { api } from 'src/boot/axios'
import { useCompany } from 'src/composables/page/useCompany'
import { useToast } from 'src/composables/useToast'
import { extractErrorMessage } from 'src/composables/utils/http'
import { createRequestToken } from 'src/composables/utils/requestToken'
import {
  findScopeConflict,
  normalizePolicy,
  policyPayload,
  scopeConflictMessage,
  validatePolicyDraft,
} from 'src/composables/utils/leaveTypes'

/**
 * The per-department policies attached to one leave type.
 *
 *   GET    /attendance/leave-policies/leave-type/{leave_type_id}/
 *   POST   /attendance/leave-policies/assign/
 *   GET    /attendance/leave-policies/{id}/
 *   PATCH  /attendance/leave-policies/{id}/
 *   DELETE /attendance/leave-policies/{id}/
 *
 * Separate from `useAdminLeaveTypes` for the same reason
 * `useAdminSitePositionRequirements` is separate from `useAdminSites`: it is a
 * sub-resource with its own endpoints, read by one dialog, and the list it
 * fetches is keyed by leave type rather than by company.
 *
 * Two things shape it. The policy payload **carries no company field** — it is
 * reached through a leave type, which is already company-scoped — so the guard
 * here is against a stale *leave type*, not a stale company; the cache is still
 * dropped when the workspace changes, since type ids do not carry across.
 *
 * The conflict check before a write is a courtesy, not a substitute for the
 * server's: one policy per leave type per department and at most one
 * company-wide, and being told that beside the form beats reading it off a 400.
 * The server also refuses a delete once leave has been filed against the
 * policy's departments, which is why the delete failure message is its own and
 * is given longer on screen than a routine one.
 */
export function useAdminLeavePolicies() {
  const { companyId } = useCompany()
  const toast = useToast()

  /** Normalized policies for the type named by `loadedLeaveTypeId`. */
  const policies = ref([])
  const loadedLeaveTypeId = ref(null)
  const loading = ref(false)
  /** The create form's own in-flight state. */
  const saving = ref(false)
  /** The row whose edit or delete is in flight, for that row's spinner. */
  const busyPolicyId = ref(null)

  const listGuard = createRequestToken()

  watch(companyId, () => {
    policies.value = []
    loadedLeaveTypeId.value = null
    busyPolicyId.value = null
  })

  // ─── Fetch ─────────────────────────────────────────────────────────────────

  async function fetchPolicies(leaveTypeId) {
    if (leaveTypeId == null) {
      policies.value = []
      loadedLeaveTypeId.value = null
      return []
    }
    const token = listGuard.next()
    loading.value = true
    try {
      const response = await api.get(`/attendance/leave-policies/leave-type/${leaveTypeId}/`)
      if (!listGuard.isCurrent(token)) return policies.value
      const rows = response.data?.data ?? response.data ?? []
      policies.value = (Array.isArray(rows) ? rows : []).map(normalizePolicy)
      loadedLeaveTypeId.value = leaveTypeId
      return policies.value
    } catch (error) {
      console.error(`Error fetching policies for leave type ${leaveTypeId}:`, error)
      if (listGuard.isCurrent(token)) {
        policies.value = []
        loadedLeaveTypeId.value = leaveTypeId
        toast.error(extractErrorMessage(error, 'Failed to load leave policies'))
      }
      return []
    } finally {
      if (listGuard.isCurrent(token)) loading.value = false
    }
  }

  // ─── Create ────────────────────────────────────────────────────────────────

  /**
   * Attach a policy to an existing leave type.
   *
   * @returns {Promise<boolean>} whether it was saved, so the dialog knows to
   *   reset its form rather than guessing from a changed list length.
   */
  async function createPolicy(leaveTypeId, draft) {
    if (leaveTypeId == null) {
      toast.error('No leave type selected')
      return false
    }

    const invalid = validatePolicyDraft(draft, { leaveTypeId })
    if (invalid) {
      toast.warning(invalid)
      return false
    }

    const conflict = findScopeConflict(draft, policies.value)
    if (conflict) {
      toast.warning(scopeConflictMessage(conflict), { timeout: 7000 })
      return false
    }

    saving.value = true
    try {
      await api.post('/attendance/leave-policies/assign/', {
        leave_type: Number(leaveTypeId),
        ...policyPayload(draft),
      })
      toast.success('Policy added')
      await fetchPolicies(leaveTypeId)
      return true
    } catch (error) {
      console.error('Error creating leave policy:', error)
      toast.error(extractErrorMessage(error, 'Failed to add policy'), { timeout: 6000 })
      return false
    } finally {
      saving.value = false
    }
  }

  // ─── Update / delete ───────────────────────────────────────────────────────

  /**
   * Save an existing policy's settings.
   *
   * `leave_type` is deliberately not sent: the policy is reached through its
   * type and the API does not move one between types, so sending it would be a
   * field nobody can change dressed up as an edit. The local guard still needs
   * the type, both to validate a self-fallback and to refetch the right list —
   * hence the fallback to `loadedLeaveTypeId` when a row arrived without one.
   *
   * @returns {Promise<boolean>} whether it was saved.
   */
  async function updatePolicy(policy, draft) {
    if (policy?.id == null) {
      toast.error('No policy selected')
      return false
    }

    const leaveTypeId = policy.leaveTypeId ?? loadedLeaveTypeId.value

    const invalid = validatePolicyDraft(draft, { leaveTypeId })
    if (invalid) {
      toast.warning(invalid)
      return false
    }

    const conflict = findScopeConflict(draft, policies.value, policy.id)
    if (conflict) {
      toast.warning(scopeConflictMessage(conflict), { timeout: 7000 })
      return false
    }

    busyPolicyId.value = policy.id
    try {
      await api.patch(`/attendance/leave-policies/${policy.id}/`, policyPayload(draft))
      toast.success('Policy updated')
      await fetchPolicies(leaveTypeId)
      return true
    } catch (error) {
      console.error('Error updating leave policy:', error)
      toast.error(extractErrorMessage(error, 'Failed to update policy'), { timeout: 6000 })
      return false
    } finally {
      busyPolicyId.value = null
    }
  }

  /**
   * Remove a policy outright.
   *
   * The server may refuse this once leave has been filed against the policy's
   * departments, and that refusal is the whole answer the admin needs — so the
   * fallback message says what failed and the toast is given longer on screen
   * than a routine one, since the server's own explanation is longer too.
   *
   * @returns {Promise<boolean>} whether it was removed.
   */
  async function deletePolicy(policy) {
    if (policy?.id == null) {
      toast.error('No policy selected')
      return false
    }

    busyPolicyId.value = policy.id
    try {
      await api.delete(`/attendance/leave-policies/${policy.id}/`)
      toast.success('Policy removed')
      await fetchPolicies(policy.leaveTypeId ?? loadedLeaveTypeId.value)
      return true
    } catch (error) {
      console.error('Error deleting leave policy:', error)
      toast.error(extractErrorMessage(error, 'Failed to remove policy'), { timeout: 6000 })
      return false
    } finally {
      busyPolicyId.value = null
    }
  }

  return {
    policies,
    loadedLeaveTypeId,
    loading,
    saving,
    busyPolicyId,
    fetchPolicies,
    createPolicy,
    updatePolicy,
    deletePolicy,
  }
}
