/**
 * Wording for the leave policy's one decision.
 *
 * Deleting a policy removes a balance setting, not any leave. That distinction
 * is the whole reason this gets the shared `dash-modal--confirm` chrome through
 * `components/common/ConfirmDialog.vue` instead of a message typed inline in the
 * dialog: the sentence has to say what stops applying, and the note has to say
 * what does not happen, before the admin agrees.
 *
 * The facts restate the four fields the policy actually sets, because the row
 * being deleted is named by its leave type and its scope only — someone deleting
 * "Vacation Leave" for Operations should be able to see the cap and the fallback
 * they are about to lose without scrolling back a page.
 */

import { formatMaxBalance, policyScopeLabel } from '@/composables/utils/leaveTypes'

/**
 * Deleting one leave policy.
 *
 * `allows_auto_cto` is printed as On or Off and **left out entirely when it is
 * null**: null is "not configured", and a fact reading "Auto CTO: Off" would tell
 * the reader they set something they never answered. `policyScopeLabel` says
 * "All departments" for a company-wide row, so the scope fact never prints an
 * empty scope.
 *
 * @param {object} policy     a normalized row from `normalizePolicy`
 * @param {object} [leaveType] the normalized type the policy belongs to, so the
 *   reader is not asked to recognise an id when the row carries no name
 * @returns {{title: string, sub: string, icon: string, tone: string, name: string,
 *   sentence: string, facts: Array<{label: string, value: string}>, note: string,
 *   actionLabel: string, buttonClass: string, cancelable: boolean}}
 */
export function buildLeavePolicyDeleteConfirm(policy, leaveType) {
  const leaveTypeName = leaveType?.name || policy?.leaveTypeName || 'This leave type'
  const scopeLabel = policyScopeLabel(policy)

  const facts = [
    { label: 'Applies to', value: scopeLabel },
    { label: 'Maximum balance', value: formatMaxBalance(policy?.maxBalance) },
  ]
  if (policy?.fallbackLeaveTypeId != null) {
    facts.push({
      label: 'Falls back to',
      value: policy?.fallbackLeaveTypeName || 'Another leave type',
    })
  }
  if (policy?.allowsAutoCto === true || policy?.allowsAutoCto === false) {
    facts.push({ label: 'Auto CTO', value: policy.allowsAutoCto ? 'On' : 'Off' })
  }

  return {
    title: 'Delete this leave policy?',
    // No `sub`: the leave type is already named, quoted, in `name`. Printing it
    // in the head as well is the duplication `holidayConfirm.js` avoids.
    sub: '',
    icon: 'o_remove_circle',
    // `warn`, not `danger`: nothing is destroyed and the same setting can be
    // recreated, which is exactly why `buildHolidayPolicyRemoveConfirm` chose
    // warn for a sibling row. A red head would overclaim against the note below.
    tone: 'warn',
    // The leave type is quoted so it reads as a record's name while the scope
    // does not: the gate is opened from the policies dialog's own row action,
    // and this line is the only place the two are named together.
    name: `"${leaveTypeName}" — ${scopeLabel}`,
    sentence:
      'loses this policy. Employees keep the leave already filed; only the balance setting stops applying.',
    facts,
    note: 'You can create the policy again at any time. Leave already filed is not affected.',
    actionLabel: 'Delete policy',
    buttonClass: 'dash-modal__danger',
    cancelable: true,
  }
}
