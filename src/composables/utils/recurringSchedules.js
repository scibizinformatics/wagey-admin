/**
 * Recurring schedules — the shared normaliser.
 *
 * `/organization/recurring-schedules/` is documented with `rules` (one per
 * weekday, each pointing at a shift template), but two payload shapes are in
 * circulation: the documented `rules` array, and an older `weekdays` string/array
 * plus a single `shift_template` on the schedule. The admin panel has normalised
 * the second into the first for a long time; the schedule page did not, so it
 * built an empty `recurring` array and posted a request that could only create
 * nothing.
 *
 * Keeping the conversion here means the admin panel, the schedule page and the
 * automatic-plan editor all read the same array rather than each guessing at the
 * payload.
 */

import { toIso } from '@/composables/utils/calendarDate'

const WEEKDAY_KEYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
]

/** Abbreviated forms the API has used, mapped to the full lowercase name. */
const ABBR_TO_FULL = {
  mon: 'monday',
  tue: 'tuesday',
  wed: 'wednesday',
  thu: 'thursday',
  fri: 'friday',
  sat: 'saturday',
  sun: 'sunday',
}

function normaliseWeekday(value) {
  const key = String(value ?? '')
    .trim()
    .toLowerCase()
  return ABBR_TO_FULL[key] || key
}

/**
 * A weekday list from either shape: an array, a comma-separated string, or a
 * JSON-encoded array held in a string. Anything that is not a real weekday is
 * dropped, so a junk value cannot become a rule the API then refuses.
 */
function parseWeekdayList(raw) {
  if (!raw) return []

  let days = raw
  if (typeof days === 'string') {
    const text = days.trim()
    if (text.startsWith('[')) {
      try {
        days = JSON.parse(text)
      } catch {
        days = text.split(',')
      }
    } else {
      days = text.split(',')
    }
  }

  if (!Array.isArray(days)) return []

  return [
    ...new Set(
      days
        .map(normaliseWeekday)
        .filter((day) => WEEKDAY_KEYS.includes(day)),
    ),
  ]
}

/**
 * One recurring schedule in the `rules` shape.
 *
 * A non-empty `rules` array is authoritative. Otherwise the older `weekdays` +
 * `shift_template` pair is expanded into one rule per day. A schedule with
 * neither keeps an empty `rules` array so callers can tell "no rules" apart from
 * "not normalised".
 */
export function normaliseRecurringSchedule(schedule) {
  if (!schedule) return schedule

  const existingRules = Array.isArray(schedule.rules) ? schedule.rules : []
  if (existingRules.length) {
    // The weekday spelling varies (`Mon`, `monday`) even in the documented
    // shape. Normalising it here keeps the assignment payload and the calendar
    // preview on one vocabulary.
    return {
      ...schedule,
      rules: existingRules.map((rule) =>
        rule?.weekday == null ? rule : { ...rule, weekday: normaliseWeekday(rule.weekday) },
      ),
    }
  }

  const weekdays = parseWeekdayList(schedule.weekdays)
  if (!weekdays.length) return { ...schedule, rules: existingRules }

  return {
    ...schedule,
    rules: weekdays.map((weekday) => ({
      weekday,
      shift_template: schedule.shift_template ?? null,
      // Some older rows point at a shift type rather than a template.
      shift_type: schedule.shift_type ?? null,
    })),
  }
}

/** A whole list, safe to map over. */
export function normaliseRecurringSchedules(rows) {
  return (Array.isArray(rows) ? rows : []).map(normaliseRecurringSchedule).filter(Boolean)
}

/** The schedule's rules, normalised. */
export function recurringRules(schedule) {
  return normaliseRecurringSchedule(schedule)?.rules || []
}

/**
 * The weekdays a schedule covers, for the range picker's preview.
 *
 * Derived from the rules rather than from `weekdays` when rules exist, so the
 * calendar, the manual expansion and the automatic plan all describe the same
 * days.
 */
export function recurringWeekdays(schedule) {
  const rules = recurringRules(schedule)
  if (rules.length) {
    return [
      ...new Set(
        rules
          .map((rule) => normaliseWeekday(rule?.weekday))
          .filter((day) => WEEKDAY_KEYS.includes(day)),
      ),
    ]
  }
  return parseWeekdayList(schedule?.weekdays)
}

/**
 * The first day on or after `startIso` that the schedule actually covers.
 *
 * The add flow used to jump to the calendar week containing the start date. When
 * a template starts on a day it does not cover (or carries historical validity
 * dates), that week can legitimately contain no shifts, which reads as "nothing
 * was created". Jumping to the first covered day makes the generated work
 * visible and gives the post-create check something meaningful to look at.
 *
 * Returns `startIso` when it is missing/unparseable or no weekday matches.
 */
export function firstOccurrenceIso(startIso, weekdays = []) {
  if (!startIso) return startIso

  const start = new Date(`${startIso}T00:00:00`)
  if (Number.isNaN(start.getTime())) return startIso

  const wanted = new Set((weekdays || []).map(normaliseWeekday))
  if (!wanted.size) return startIso

  for (let offset = 0; offset < 7; offset += 1) {
    const cursor = new Date(start)
    cursor.setDate(start.getDate() + offset)
    if (wanted.has(WEEKDAY_KEYS[cursor.getDay()])) return toIso(cursor)
  }

  return startIso
}
