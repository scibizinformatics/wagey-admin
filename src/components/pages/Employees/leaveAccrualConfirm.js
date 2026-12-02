/**
 * The wording for removing one employee's leave accrual config.
 *
 * Same shape every `ConfirmDialog` renders — `{ title, sub, icon, tone, name,
 * sentence, facts, note, actionLabel, buttonClass, cancelable }` — so the card
 * needs no slot and no branch. It is written here rather than inline in
 * `EmployeeLeaveAccrualDialog.vue` because the sentence is computed from the row
 * being removed (its leave type, cycle and credit), which is the sibling-module
 * convention the `AdminSettings/*Confirm.js` files follow.
 *
 * `buildDeleteConfirm` is not used directly: its fixed note says "This cannot be
 * undone", which is untrue of a config — removing it stops future credits but
 * reverses none already granted, and the same config can be created again. The
 * note here says exactly that instead.
 */
import { longLabel } from 'src/composables/utils/calendarDate'
import { accrualAmountLabel, grantTypeLabel } from 'src/composables/utils/leaveAccrual'

/**
 * @param {object} row the normalized config row (`normalizeAccrualConfig`)
 * @param {object} [options]
 * @param {string} [options.employeeName] the employee the dialog is open for,
 *   used when the row itself carries no `employee_name`
 */
export function buildRemoveAccrualConfirm(row, { employeeName = '' } = {}) {
  const cycle = row?.grantType === 'annual' ? 'annual' : 'monthly'
  const subject = employeeName || row?.employeeName || 'this employee'

  return {
    title: 'Remove this leave accrual?',
    sub: '',
    icon: 'o_delete',
    tone: 'danger',
    name: `"${row?.leaveTypeName || 'Leave'}"`,
    sentence: `is removed and ${subject} stops receiving ${cycle} credits for it.`,
    facts: [
      { label: 'Credit per cycle', value: accrualAmountLabel(row) },
      { label: 'Cycle', value: grantTypeLabel(row?.grantType) },
      { label: 'Starts', value: longLabel(row?.startDate) || '—' },
    ],
    note: 'Credits already granted stay on the balance. You can add the accrual again later.',
    actionLabel: 'Remove accrual',
    buttonClass: 'dash-modal__danger',
    cancelable: true,
  }
}
