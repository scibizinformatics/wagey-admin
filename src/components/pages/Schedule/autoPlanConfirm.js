/**
 * The wording behind the automatic-plan confirmations.
 *
 * Three decisions live here, and each one exists because the API's own
 * behaviour is easy to misread:
 *
 *   - deleting a plan removes its generation records but leaves the shifts it
 *     already produced on the calendar;
 *   - deactivating stops future generation and removes nothing;
 *   - dropping someone from the roster cancels their **future** plan-generated
 *     shifts and clears their generation records for this month and later, while
 *     past months and days with real attendance survive.
 *
 * A dialog that said "this cannot be undone" over all three would be wrong about
 * two of them, which is how people learn to click through confirms. The builders
 * are shaped like `dayOffConfirm.js` so `ConfirmDialog.vue` renders them without
 * a slot or a branch of its own.
 */

import { formatDateTime } from '@/composables/utils/format'
import {
  planMembers,
  planName,
  planRosterSummary,
  planWindowLabel,
} from '@/composables/utils/recurringAutoPlans'

/**
 * One fact entry per thing worth restating, with an absent value simply left
 * out — the tolerance `dayOffConfirm.js` documents, repeated here so a plan with
 * no `created_at` does not print an empty row.
 */
const facts = (...pairs) =>
  pairs
    .filter((pair) => Array.isArray(pair))
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([label, value]) => ({ label, value }))

function createdLabel(plan) {
  return plan?.created_at ? formatDateTime(plan.created_at) : ''
}

/** "Ana Cruz", "Ana Cruz and Ben Reyes", or "Ana Cruz, Ben Reyes and 2 more". */
function nameList(names) {
  const list = (names || []).filter(Boolean)
  if (!list.length) return 'The selected employees'
  if (list.length === 1) return list[0]
  if (list.length === 2) return `${list[0]} and ${list[1]}`
  return `${list[0]}, ${list[1]} and ${list.length - 2} more`
}

/**
 * Deleting the plan itself.
 *
 * The note is the important half: the plan is gone, but the shifts it generated
 * are not, so an admin looking for "the thing that made these shifts" has to
 * clear them from the grid rather than expect them to vanish.
 */
export function buildPlanDeleteConfirm(plan) {
  return {
    title: 'Delete this automatic plan?',
    sub: [planName(plan), planWindowLabel(plan)].filter(Boolean).join(' · '),
    icon: 'o_delete_outline',
    tone: 'danger',
    name: planName(plan),
    sentence: 'will stop generating shifts. Shifts it has already generated stay on the calendar.',
    facts: facts(
      ['Window', planWindowLabel(plan)],
      ['Employees', planRosterSummary(plan)],
      ['Created', createdLabel(plan)],
    ),
    note: 'The plan and its generation records are deleted. Deleting the plan does not cancel or remove the shifts it already placed.',
    actionLabel: 'Delete plan',
    buttonClass: 'dash-modal__danger',
    cancelable: true,
  }
}

/**
 * Turning generation off.
 *
 * Reversible, so the note says so rather than warning about permanence — and it
 * promises that no shift disappears, which is the fear that stops people using
 * this control.
 */
export function buildPlanDeactivateConfirm(plan) {
  return {
    title: 'Deactivate this automatic plan?',
    sub: [planName(plan), planWindowLabel(plan)].filter(Boolean).join(' · '),
    icon: 'o_pause_circle_outline',
    tone: 'warn',
    name: planName(plan),
    sentence: 'will stop adding new shifts. Everything it has already generated stays on the calendar.',
    facts: facts(
      ['Window', planWindowLabel(plan)],
      ['Employees', planRosterSummary(plan)],
    ),
    note: 'You can activate the plan again at any time. Deactivating removes nothing.',
    actionLabel: 'Deactivate plan',
    buttonClass: 'dash-modal__danger',
    cancelable: true,
  }
}

/**
 * Saving an edited roster that drops one or more people.
 *
 * `removedNames` is resolved by the caller from the plan's own roster, so the
 * dialog names the people being removed instead of a count. The roster edit is a
 * single `PATCH` — the API documents omitting a UUID from `employee_ids` as the
 * same cleanup the per-employee `DELETE` performs — so this confirm also covers
 * the other fields being saved with it.
 */
export function buildPlanRosterConfirm({ plan, removedNames = [] } = {}) {
  const subject = nameList(removedNames)
  const remaining = Math.max(0, planMembers(plan).length - removedNames.length)
  return {
    title:
      removedNames.length === 1
        ? 'Remove this employee from the plan?'
        : 'Remove these employees from the plan?',
    sub: planName(plan),
    icon: 'o_group_remove',
    tone: 'warn',
    name: subject,
    sentence:
      'will be removed, and their future shifts created by this plan are cancelled. Days they already worked are kept.',
    facts: facts(
      ['Plan', planName(plan)],
      ['Window', planWindowLabel(plan)],
      ['Removing', subject],
      ['Staying', `${remaining} ${remaining === 1 ? 'employee' : 'employees'}`],
    ),
    note: 'Their generation records for this month and later are cleared, so they can be added to a plan again later. Past months and days with real attendance are not touched.',
    actionLabel: 'Save plan',
    buttonClass: 'dash-modal__approve',
    cancelable: true,
  }
}
