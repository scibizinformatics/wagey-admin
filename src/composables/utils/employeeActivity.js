/**
 * One employee's activity feed, as the audit page reads it.
 *
 * `GET /audit/employees/{company_id}/{employee_id}/activity/` answers what one
 * person did inside a company — approvals, requests, schedule edits, payroll
 * actions — grouped by module:
 *
 *   {
 *     employee: "Juan Dela Cruz",
 *     date_from: null,
 *     date_to: null,
 *     modules: {
 *       attendance: [{ action, message, created_at }],
 *       leave:      [{ action, message, created_at }],
 *     },
 *   }
 *
 * Only non-empty modules appear, each list is newest first, and there are **no
 * record ids** anywhere in the payload — so every row key is composed here.
 *
 * ── This is an actor feed, not a record history ───────────────────────────────
 * The endpoint returns events where the employee is the actor. A change somebody
 * else made *to* the employee is deliberately absent. That is why the empty state
 * has to say so: a short list is the endpoint working, not the page failing.
 *
 * ── The sentence is the event ────────────────────────────────────────────────
 * `message` is composed by the server — "Approved Maria Santos's Vacation Leave
 * leave from Dec 15, 2026 to Dec 16, 2026." — and is shown verbatim. Splitting it
 * into person / kind / dates on the client would invent four fields the endpoint
 * does not send, and the next wording change would quietly empty a column. Search
 * still finds everything, because the whole sentence is in the haystack.
 *
 * ── The action is the row's "change" ─────────────────────────────────────────
 * The payload classifies each event itself (`action`), so nothing is derived from
 * a before/after pair — there is no pair here. The enum is open-ended: an action
 * the app does not know still renders, neutral, under a humanised label, because
 * hiding a recorded event is the worse failure. The vocabulary itself lives with
 * the descriptor in `auditSources.js`, like every other source's.
 *
 * ── `created_at` is a true instant ───────────────────────────────────────────
 * Unlike the shift and contract trails' pre-formatted `updated_at`, this is ISO
 * with a zone, so it is printed through `formatDateTime()` in the reader's own
 * timezone, and its local day (`instantDay`) is what the page's date span filters
 * on. It is also the only date this payload carries: there is no "day the action
 * concerns", so the recorded day is the day there is.
 */

import { formatDateTime } from 'src/composables/utils/format'
import { AUDIT_SORTS, buildAuditEntry, instantDay, text } from 'src/composables/utils/auditRows'
import { ACTIVITY_MODULES, activityModuleLabel, auditSource } from 'src/composables/utils/auditSources'

const SOURCE = auditSource('employeeActivity')

/**
 * The most events the endpoint will return **per module**. It caps at 500, and
 * the page fetches once and filters client-side like every other trail, so this
 * is also the figure that decides when `truncated` is honest.
 */
export const ACTIVITY_LIMIT = 500

/**
 * How an action reads: `CREATE` → "Created", `REJECT` → "Rejected", and so on.
 *
 * Unknown actions fall back to the neutral "Changed" kind with their own humanised
 * text, so an action the enum grows beyond this map still says what it was. The
 * chip keys come from the descriptor's vocabulary, which is the single source.
 */
const ACTION_KINDS = {
  CREATE: 'created',
  UPDATE: 'updated',
  DELETE: 'deleted',
  APPROVE: 'approved',
  REJECT: 'rejected',
  RECOMMEND: 'recommended',
  CANCEL: 'cancelled',
  ACKNOWLEDGE: 'acknowledged',
  TRANSFER: 'transferred',
  CLAIM: 'claimed',
  RECEIVED: 'received',
  PAUSE: 'paused',
  RESUME: 'resumed',
}

/** `compensable_time` → "Compensable time". Only for an action the app has not seen. */
function humanise(value) {
  const raw = text(value)
  if (!raw) return ''
  return raw.replace(/[_-]+/g, ' ').replace(/^./, (character) => character.toUpperCase())
}

/** How this entry reads. */
export function actionKind(entry) {
  const key = ACTION_KINDS[text(entry?.action).toUpperCase()]
  if (key) return SOURCE.changeKinds[key]
  return {
    ...SOURCE.changeKinds.other,
    label: humanise(entry?.action) || SOURCE.changeKinds.other.label,
  }
}

/**
 * One payload entry to the row both renderers read.
 *
 * @param {object} entry       a `modules[<module>][]` item
 * @param {number} index       running position across every module, so the
 *                             composed key is unique even for two identical
 *                             events filed in the same second
 * @param {object} options
 * @param {string} options.employeeName  the feed's subject, for the search
 *                                       haystack; no renderer draws a person
 * @param {string} options.moduleKey     which module the event came from
 * @see buildAuditEntry for the shared row shape and the traps in the payload.
 */
export function normaliseEmployeeActivityEntry(entry, index, { employeeName, moduleKey }) {
  const createdAt = text(entry?.created_at)
  const message = text(entry?.message)
  // `created_at`'s local day — the only date this payload carries, and the day
  // the page's date span narrows on.
  const day = instantDay(createdAt)

  return {
    ...buildAuditEntry(entry, index, {
      kinds: SOURCE.changeKinds,
      // No before/after pair and no value cell: the sentence is the event.
      readPrevious: () => '',
      readNext: () => '',
      readDate: () => day,
      // A true instant, so it goes through the app's instant formatter; the
      // shared builder then splits the result into the day and the clock time.
      readStamp: () => formatDateTime(createdAt),
      readUpdater: () => employeeName,
      // The payload classifies itself, so the change comes from `action` rather
      // than from a pair of values.
      readChange: () => actionKind(entry),
      // No ids in this payload, so the key is composed from what identifies the
      // event, plus the running index.
      readKey: () => `activity:${moduleKey}:${createdAt}|${message}|${index}`,
    }),
    employeeName,
    moduleKey,
    moduleLabel: activityModuleLabel(moduleKey),
    message,
    action: text(entry?.action),
    actionLabel: actionKind(entry).label,
  }
}

/**
 * The whole response to rows, in a predictable order.
 *
 * Modules are walked in `ACTIVITY_MODULES` order rather than object insertion
 * order, so the index tiebreaker is stable between two fetches that returned the
 * same events. A module the app has no descriptor for is walked after them, under
 * its own humanised label, rather than dropped.
 *
 * `truncated` is per module, because `limit` is: one module can hit the cap while
 * the rest are complete, and saying "older events are missing" without saying
 * where would be misleading.
 *
 * @param {object} payload   the endpoint's response
 * @param {number} [limit]   the `limit` that was requested
 * @returns {{ rows: Array, truncated: boolean, employeeName: string }}
 */
export function readEmployeeActivity(payload, limit = ACTIVITY_LIMIT) {
  const employeeName = text(payload?.employee)
  const modules = payload?.modules
  const buckets = modules && typeof modules === 'object' && !Array.isArray(modules) ? modules : {}

  const known = ACTIVITY_MODULES.map((module) => module.key)
  const extra = Object.keys(buckets).filter((key) => !known.includes(key))
  const order = [...known, ...extra]

  const rows = []
  let truncated = false

  for (const moduleKey of order) {
    const entries = Array.isArray(buckets[moduleKey]) ? buckets[moduleKey] : []
    if (!entries.length) continue
    if (entries.length >= limit) truncated = true
    for (const entry of entries) {
      rows.push(normaliseEmployeeActivityEntry(entry, rows.length, { employeeName, moduleKey }))
    }
  }

  return { rows, truncated, employeeName }
}

/**
 * Does this row match what was typed?
 *
 * The sentence is the event, so it is the haystack — a person's name, a leave
 * type, a peso figure and a module all appear in it as text. The module and
 * action labels are added so "payroll" and "approved" work even where the server
 * worded the sentence differently.
 *
 * @param {object} row   a normalised row
 * @param {string} term  already lowercased and trimmed by the caller
 */
export function matchesEmployeeActivitySearch(row, term) {
  if (!term) return true
  const haystack = [
    row.message,
    row.moduleLabel,
    row.actionLabel,
    row.employeeName,
    row.dateLabel,
    row.dateValue,
  ]
    .filter(Boolean)
    .join(' ')
  return haystack.toLowerCase().includes(term)
}

/**
 * Sort comparators, shared with every other source on the page.
 *
 * The descriptor offers only newest/oldest — the feed names one employee and has
 * one date, so "Employee A–Z" and "the day the change concerns" have nothing to
 * order by.
 */
export const EMPLOYEE_ACTIVITY_SORTS = AUDIT_SORTS
