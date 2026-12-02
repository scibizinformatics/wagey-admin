/**
 * Recurring auto plans — the shared reading.
 *
 * A recurring schedule (`/organization/recurring-schedules/`) is a weekly
 * pattern: one rule per weekday, each rule pointing at a shift template. It
 * generates nothing by itself. An **auto plan** attaches to one of those
 * schedules and lets the backend generate the shifts, one calendar month at a
 * time, from a nightly job.
 *
 * The plan payload is asymmetric on purpose: `employee_ids` is write-only and
 * `employees` is read-only, so the roster is read from `employees[].employee_id`
 * (an employee UUID) and never written back. That distinction is why the helpers
 * below exist rather than each screen reading the payload its own way — the add
 * flow, the management dialog and the confirm wording have to agree about who is
 * in a plan and which template is already automated.
 */

import { getFullName, isTerminated } from '@/composables/utils/employee'
import { longLabel } from '@/composables/utils/calendarDate'

/**
 * Unwraps an id that may arrive as the bare value or as an object.
 *
 * The documented payloads carry numbers, but a serializer that nests a related
 * object (`company: { id: 12 }`) would otherwise be compared as the literal
 * string `[object Object]` — a list that silently filters every plan away, or a
 * duplicate guard that never fires.
 */
function idOf(value) {
  if (value && typeof value === 'object') return value.id ?? value.value ?? null
  if (value == null || value === '') return null
  return value
}

/**
 * Ids arrive as numbers from some endpoints and strings from others — a route
 * param is a string, a payload field is usually a number. `compensableTime.js`,
 * `leaveTypes.js` and three other feature modules each carry a copy of this for
 * the same reason: comparing them with `===` silently stops matching as soon as
 * one side changes shape.
 */
export function sameId(a, b) {
  const left = idOf(a)
  const right = idOf(b)
  if (left == null || right == null) return false
  return String(left) === String(right)
}

/**
 * The company a plan or recurring schedule belongs to, under either spelling the
 * payloads use, unwrapped from the object form.
 */
export function recordCompanyId(record) {
  return idOf(record?.company ?? record?.company_id)
}

/**
 * What the nightly job actually does, in the one place the copy lives.
 *
 * It is repeated in the add-flow note, the management dialog and the create
 * toast, and the three would otherwise drift — the two facts people get wrong
 * are that generation is a month at a time and that it never touches today.
 */
export const AUTO_PLAN_GENERATION_NOTE =
  'Shifts are generated each night for the rest of this month and next month. Nothing is generated for today or earlier.'

/** The recurring schedule's name, falling back to the plan's own id. */
export function planName(plan) {
  const name = plan?.recurring_name
  if (name) return name
  return plan?.id != null ? `Plan ${plan.id}` : 'Recurring plan'
}

/** A plan is active unless the payload says otherwise. */
export function planIsActive(plan) {
  return plan?.is_active !== false
}

/** "Sep 1, 2026 – Aug 31, 2027", or the one date the payload carries. */
export function planWindowLabel(plan) {
  const start = longLabel(plan?.start_date)
  const end = longLabel(plan?.end_date)
  if (start && end) return `${start} – ${end}`
  return start || end || 'No window set'
}

/** The read-only roster rows, safe to map over. */
export function planMembers(plan) {
  return Array.isArray(plan?.employees) ? plan.employees : []
}

/**
 * The roster as employee UUIDs — the same values `employee_ids` expects.
 *
 * `employee_company_id` is deliberately not used: it is the membership pk, not
 * the employee, and sending it is the documented way to get a 400.
 */
export function planEmployeeUuids(plan) {
  return planMembers(plan)
    .map((member) => member?.employee_id)
    .filter(Boolean)
    .map(String)
}

/** The roster as display names. */
export function planEmployeeNames(plan) {
  return planMembers(plan)
    .map((member) => member?.full_name)
    .filter(Boolean)
}

/** "12 employees", for the list row and the confirm facts. */
export function planRosterSummary(plan) {
  const count = planMembers(plan).length
  return `${count} ${count === 1 ? 'employee' : 'employees'}`
}

/**
 * The plan attached to a recurring schedule, if any. One plan per schedule is an
 * API rule, so this is a lookup rather than a filter — and the add flow uses it
 * to say "this template is already automated" instead of letting the POST fail.
 */
export function planForRecurring(plans, recurringId) {
  if (recurringId == null) return null
  return (plans || []).find((plan) => sameId(plan.recurring, recurringId)) || null
}

/**
 * Roster options for the plan editor, keyed by employee UUID.
 *
 * Someone already in another plan is **disabled**, not hidden: the admin needs
 * to see that the person exists and why they cannot be picked, or the roster
 * reads as if the employee had left. `caption` is what carries that reason —
 * Quasar renders it under the label.
 *
 * The plan being edited is excluded from the "taken" lookup, so its own members
 * stay selectable.
 *
 * @param {Array} employees - the company roster (`useEmployees`)
 * @param {Array} plans     - every plan for the company
 * @param {number|string|null} planId - the plan being edited
 */
export function planRosterOptions(employees = [], plans = [], planId = null) {
  const takenByOtherPlan = new Map()
  for (const plan of plans || []) {
    if (planId != null && sameId(plan.id, planId)) continue
    for (const member of planMembers(plan)) {
      if (member?.employee_id) {
        takenByOtherPlan.set(String(member.employee_id), planName(plan))
      }
    }
  }

  return (employees || [])
    .filter((employee) => employee && !isTerminated(employee))
    .map((employee) => {
      const value = employee.uuid || employee.employee_id
      if (!value) return null

      const otherPlan = takenByOtherPlan.get(String(value))
      return {
        label: employeeLabel(employee),
        value: String(value),
        disable: Boolean(otherPlan),
        caption: otherPlan ? `Already in ${otherPlan}` : undefined,
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.label.localeCompare(b.label))
}

/** A person's name for a dropdown, without ever printing "N/A" or a uuid. */
function employeeLabel(employee) {
  const direct = employee?.full_name || employee?.name
  if (direct) return direct
  const derived = getFullName(employee)
  if (derived && derived !== 'N/A') return derived
  return employee?.email || 'Employee'
}

/**
 * What stands in the way of creating a plan for this schedule and roster.
 *
 * `existingPlan` is a hard stop (the ask is "one per schedule"); the employee
 * clashes are the API's "already belongs to another plan" rule, surfaced before
 * the round trip so the message can name the plan the person is already on.
 *
 * @returns {{ existingPlan: object|null, employeesInOtherPlans: Array<{employeeId: string, name: string, planName: string}> }}
 */
export function planConflicts(plans, recurringId, employeeUuids = []) {
  const existingPlan = planForRecurring(plans, recurringId)
  const wanted = new Set((employeeUuids || []).map(String))
  const employeesInOtherPlans = []

  for (const plan of plans || []) {
    if (existingPlan && sameId(plan.id, existingPlan.id)) continue
    for (const member of planMembers(plan)) {
      if (!member?.employee_id || !wanted.has(String(member.employee_id))) continue
      employeesInOtherPlans.push({
        employeeId: String(member.employee_id),
        name: member.full_name || 'This employee',
        planName: planName(plan),
      })
    }
  }

  return { existingPlan, employeesInOtherPlans }
}

/**
 * Server advisories raised while creating or updating a plan.
 *
 * The generation rules are server-side (a shift with no site is skipped, an OFF
 * day needs the company's OFF shift type), so the API answers with a warning
 * rather than failing the write. Re-deriving those rules from partial payloads
 * here would be a second opinion, not a check — this only carries the server's
 * own words to a toast.
 */
export function planWarningText(response) {
  const root = response?.data ?? response
  const raw = root?.warning ?? root?.warnings
  const list = Array.isArray(raw) ? raw : raw ? [raw] : []

  return list
    .map((item) => (typeof item === 'string' ? item : item?.message || item?.detail || ''))
    .filter(Boolean)
    .join(' ')
}

/**
 * The weekdays a recurring schedule covers, for the plan editor's calendar.
 *
 * Rules are the documented shape; the older `weekdays` string/array is still in
 * circulation. Both are accepted for the same reason the template list normalises
 * them — a template created before rules landed must still preview correctly.
 */
export function recurringWeekdays(schedule) {
  if (!schedule) return []

  if (Array.isArray(schedule.rules) && schedule.rules.length) {
    return [
      ...new Set(
        schedule.rules
          .map((rule) => String(rule?.weekday || '').toLowerCase())
          .filter(Boolean),
      ),
    ]
  }

  const raw = schedule.weekdays
  if (Array.isArray(raw)) return raw.map((day) => String(day).toLowerCase()).filter(Boolean)
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(',')
      .map((day) => day.trim().toLowerCase())
      .filter(Boolean)
  }
  return []
}

/**
 * A short warning when the plan's template is no longer generating.
 *
 * A plan whose recurring schedule was deleted or switched off stays in the list
 * but silently stops producing shifts — the nightly job skips it. Saying so on
 * the row is the difference between "nothing happened yet" and "this was turned
 * off months ago".
 */
export function planTemplateWarning(plan, schedules) {
  const schedule = (schedules || []).find((row) => sameId(row.id, plan?.recurring))
  if (!schedule) return 'Template not found'
  if (schedule.is_active === false) return 'Template inactive'
  return ''
}
