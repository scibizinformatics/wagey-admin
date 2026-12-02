/**
 * Leave types and their per-department policies — the shared reading of
 * `GET /attendance/leave-types/` and `GET /attendance/leave-policies/…`.
 *
 * A leave type is what somebody files ("Sick Leave"); a *policy* is a set of
 * balance settings for that type, scoped to a department set or to the whole
 * company. One type can carry a company-wide policy plus a policy per
 * department, and the leave-type payload embeds them, so the Admin Settings
 * table, the policies dialog and the create form all read the same rows — which
 * is why the wording and the arithmetic live here rather than in each of them.
 *
 * Six things about the payload drive the helpers below.
 *
 * First, **`departments: []` means company-wide, not "no departments"**. An
 * empty scope is the widest policy there is, so a renderer that prints the
 * array length says "0 departments" about a rule covering everyone. Use
 * `policyScopeLabel`.
 *
 * Second, **`max_balance: null` means no cap** — that is the absence of a limit,
 * not a limit of zero, and the API never sends `0` to mean "unset". It is kept
 * null all the way through the draft, the payload and the labels so a renderer
 * cannot turn "uncapped" into "0.00 days".
 *
 * Third, **`allows_auto_cto` has three states, not two**: `true`, `false` and
 * `null`, where null is "not configured" and must survive a round trip. Coercing
 * it to a boolean turns an unset field into an explicit "off", which is a
 * decision the admin never made. `??` rather than `||` everywhere it is read.
 *
 * Fourth, **decimals arrive as strings** (`"1.50"`, `"15.00"`). `formatDays`
 * trims the trailing zeros for display and `formatMaxBalance` prints the null as
 * words.
 *
 * Fifth, **one policy per leave type per department**, with at most one
 * company-wide policy per type. A company-wide row and department rows do
 * coexist: the department row *overrides* the baseline for its department rather
 * than being a duplicate of it. That is why `findScopeConflict` only blocks a
 * company-wide draft against another company-wide row, and never lets a
 * company-wide row block a department draft.
 *
 * Sixth, **`uses_balance` may be absent**, and its documented default is
 * `is_paid || is_cto` rather than `false`. Defaulting a missing value to false
 * would hide a type from every balance-granting screen in the app, so
 * `normalizeLeaveType` applies the real default and records whether the server
 * actually said so.
 *
 * Monthly and annual accrual are **not** here any more: they moved to a
 * per-employee `EmployeeLeaveAccrualConfig`, and nothing in this module reads,
 * derives or sends an accrual interval, amount or anchor.
 */

/** Who pays for the leave. */
export const FUNDERS = [
  { value: 'employer', label: 'Employer' },
  { value: 'government', label: 'Government' },
  { value: 'social_insurance', label: 'Social insurance' },
  { value: 'other', label: 'Other' },
]

/** Ids cross the wire as numbers here and as strings elsewhere. */
export function sameId(a, b) {
  if (a == null || b == null) return false
  return String(a) === String(b)
}

function labelFor(options, value, fallback) {
  const match = options.find((option) => option.value === value)
  return match ? match.label : value ? String(value) : fallback
}

export function funderLabel(value) {
  return labelFor(FUNDERS, value, 'Employer')
}

/**
 * A decimal string as a person would write it: `"1.50"` → `1.5`, `"10.00"` →
 * `10`. Anything unparseable comes back as an em dash rather than `NaN`.
 */
export function formatDays(value) {
  if (value === null || value === undefined || value === '') return '—'
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '—'
  return String(Math.round(parsed * 100) / 100)
}

/** `null` is no cap at all, which is a different answer from a cap of zero. */
export function formatMaxBalance(value) {
  if (value === null || value === undefined || value === '') return 'No cap'
  return `${formatDays(value)} days`
}

/** A balance value the admin actually set, as opposed to an unset one. */
function isSet(value) {
  return value !== null && value !== undefined && value !== ''
}

/**
 * One policy row into the shape every renderer reads.
 *
 * `departments` comes back as objects (`[{ id, name }]`) on both the leave-type
 * payload and the policy list endpoint, but a create body sends bare ids — so
 * the normalized row carries both `departments` (the objects, for display) and
 * `departmentIds` (for a form).
 *
 * `maxBalance` and `allowsAutoCto` are read with `??` and kept null: the first
 * because "no cap" is not zero, the second because "not configured" is not
 * "off". See the header notes.
 */
export function normalizePolicy(raw) {
  const departments = Array.isArray(raw?.departments) ? raw.departments : []
  // `departments_display` is the server's own list of names; it stands in when
  // the objects came through without one.
  const display = Array.isArray(raw?.departments_display) ? raw.departments_display : []

  const asObjects = departments.map((department, index) => {
    const id = typeof department === 'object' && department !== null ? department.id : department
    const name =
      (typeof department === 'object' && department !== null ? department.name : null) ||
      display[index] ||
      `Department ${id}`
    return { id: id ?? null, name }
  })

  return {
    id: raw?.id ?? null,
    leaveTypeId: raw?.leave_type ?? null,
    leaveTypeName: raw?.leave_type_name || '',
    companyName: raw?.company_name || '',
    departments: asObjects,
    departmentIds: asObjects.map((department) => department.id).filter((id) => id != null),
    // No departments is the widest scope there is, not the narrowest.
    companyWide: asObjects.length === 0,
    maxBalance: raw?.max_balance ?? null,
    fallbackLeaveTypeId: raw?.fallback_leave_type ?? null,
    // Empty rather than null: every renderer treats a missing name as "there is
    // no name to print" and supplies its own wording.
    fallbackLeaveTypeName: raw?.fallback_leave_type_name || '',
    allowsAutoCto: raw?.allows_auto_cto ?? null,
  }
}

/**
 * One leave type into the shape every renderer reads.
 *
 * `usesBalance` applies the documented default when the server omits the field,
 * and `usesBalanceStated` records that it did so — a form that sent the derived
 * value back as though the admin had chosen it would silently freeze a default
 * that is meant to follow the paid/CTO flags.
 */
export function normalizeLeaveType(raw) {
  const isPaid = raw?.is_paid ?? true
  const isCto = raw?.is_cto ?? false
  const statedUsesBalance = raw?.uses_balance

  return {
    id: raw?.id ?? null,
    name: raw?.name || 'Leave',
    description: raw?.description || '',
    companyId: raw?.company ?? null,
    isPaid,
    isCto,
    isPictureRequired: raw?.is_picture_required ?? false,
    isStatutory: raw?.is_statutory ?? false,
    isConvertibleToCash: raw?.is_convertible_to_cash ?? false,
    funder: raw?.funder || 'employer',
    usesBalance: statedUsesBalance ?? (isPaid || isCto),
    usesBalanceStated: statedUsesBalance !== undefined && statedUsesBalance !== null,
    policies: Array.isArray(raw?.policies) ? raw.policies.map(normalizePolicy) : [],
  }
}

export function normalizeLeaveTypes(raw) {
  const rows = Array.isArray(raw) ? raw : (raw?.results ?? raw?.data ?? [])
  return (Array.isArray(rows) ? rows : []).map(normalizeLeaveType)
}

/**
 * An id-keyed lookup over already-normalized types, for the record that carries
 * a bare id and the list that carries the name — an attendance row naming its
 * leave type, most often.
 *
 * Keys are stringified because the two sides disagree: the list arrives with
 * numeric ids and the record referencing one may hold it as a string.
 */
export function buildLeaveTypeIndex(types) {
  const index = new Map()
  for (const type of Array.isArray(types) ? types : []) {
    if (type?.id == null) continue
    index.set(String(type.id), type)
  }
  return index
}

/** The type an id names in an index from `buildLeaveTypeIndex`, or null. */
export function leaveTypeFromIndex(index, id) {
  // Checked rather than assumed: this is the one function here a caller could
  // hand a plain list to by mistake, and `.get` on an array throws mid-render.
  if (id == null || typeof index?.get !== 'function') return null
  return index.get(String(id)) ?? null
}

/**
 * The chips the table prints for one type.
 *
 * Paid/unpaid is always shown because it is the fact people open the table for.
 * Everything else appears only when it is *not* the default — a row of "no"
 * chips is width spent saying nothing, and the exceptional states are the ones
 * worth seeing. Two of them are therefore inverted: a ledger is the norm for a
 * paid type, so the chip names its absence, and the employer funds leave unless
 * told otherwise, so only another funder is named. This is also why the funder
 * is not a column of its own — it would read "Employer" on nearly every row.
 */
export function leaveTypeAttributes(type) {
  if (!type) return []
  const chips = [
    type.isPaid
      ? { key: 'paid', label: 'Paid', tone: 'good' }
      : { key: 'unpaid', label: 'Unpaid', tone: 'neutral' },
  ]
  if (type.isCto) chips.push({ key: 'cto', label: 'CTO', tone: 'info' })
  if (type.isStatutory) chips.push({ key: 'statutory', label: 'Statutory', tone: 'info' })
  if (type.funder && type.funder !== 'employer') {
    chips.push({ key: 'funder', label: `${funderLabel(type.funder)}-funded`, tone: 'info' })
  }
  if (type.isPictureRequired) chips.push({ key: 'photo', label: 'Photo required', tone: 'warn' })
  if (type.isConvertibleToCash)
    chips.push({ key: 'cash', label: 'Convertible to cash', tone: 'neutral' })
  if (!type.usesBalance) chips.push({ key: 'no-ledger', label: 'No balance', tone: 'neutral' })
  return chips
}

/** How a policy's scope reads. An empty department list is the widest scope. */
export function policyScopeLabel(policy) {
  if (!policy || policy.companyWide) return 'All departments'
  const names = (policy.departments || []).map((department) => department.name).filter(Boolean)
  if (!names.length) return 'All departments'
  return names.join(', ')
}

/**
 * What one policy actually sets, on one line:
 * `Cap 15 days · Falls back to Vacation Leave · Auto CTO on`.
 *
 * The cap is always stated, because "no cap" is a setting and a reader scanning
 * a column needs to see it said rather than infer it from silence. The other two
 * are printed only when they carry an answer: a fallback that is not set has
 * nothing to fall back to, and `allowsAutoCto === null` means the question was
 * never answered — printing "Auto CTO off" for it would invent a setting.
 */
export function policySettingsLabel(policy) {
  if (!policy) return 'No settings'

  const parts = [isSet(policy.maxBalance) ? `Cap ${formatDays(policy.maxBalance)} days` : 'No cap']

  if (policy.fallbackLeaveTypeId != null) {
    parts.push(`Falls back to ${policy.fallbackLeaveTypeName || 'another leave type'}`)
  }
  if (policy.allowsAutoCto === true) parts.push('Auto CTO on')
  if (policy.allowsAutoCto === false) parts.push('Auto CTO off')

  return parts.length ? parts.join(' · ') : 'No settings'
}

/**
 * What the table's policy column says about a type.
 *
 * There is no accrual/overlay split any more — a policy either caps a balance or
 * it does not, and every row counts the same way. `capped` is the figure worth
 * reporting: a department covered by an uncapped policy is not accruing
 * anything, it simply has no ceiling.
 */
export function summarizePolicies(policies = []) {
  const rows = Array.isArray(policies) ? policies : []

  const departmentIds = new Set()
  for (const policy of rows) {
    if (policy.companyWide) continue
    for (const id of policy.departmentIds || []) departmentIds.add(String(id))
  }

  return {
    total: rows.length,
    hasAny: rows.length > 0,
    companyWide: rows.some((policy) => policy.companyWide),
    departmentsCovered: departmentIds.size,
    capped: rows.filter((policy) => isSet(policy.maxBalance)).length,
  }
}

/**
 * The leave types a policy may fall back to.
 *
 * A fallback has to be something the employee can draw on, so it must be paid
 * and keep a balance — an unpaid type would approve the day and deduct nothing,
 * and a type with no ledger has no balance to deduct from. `usesBalance` is read
 * off the normaliser, which applies the documented `is_paid || is_cto` default
 * to a payload that omits `uses_balance` instead of treating it as false.
 *
 * The type being edited is excluded: a fallback pointing at itself is a loop,
 * and `validatePolicyDraft` refuses it anyway.
 */
export function fallbackLeaveTypeOptions(leaveTypes = [], currentTypeId = null) {
  const rows = Array.isArray(leaveTypes) ? leaveTypes : []
  return rows
    .map((type) => (type && type.usesBalance === undefined ? normalizeLeaveType(type) : type))
    .filter((type) => type?.isPaid && type?.usesBalance && !sameId(type.id, currentTypeId))
    .map((type) => ({ value: type.id, label: type.name }))
}

/**
 * An empty policy form.
 *
 * The three optional fields start unset rather than at a value: `max_balance`
 * null is no cap, `fallback_leave_type` null is no fallback, and
 * `allows_auto_cto` null is "not configured" — a draft that defaulted that last
 * one to `false` would write a decision nobody made.
 */
export function emptyPolicyDraft() {
  return {
    departments: [],
    max_balance: null,
    fallback_leave_type: null,
    allows_auto_cto: null,
  }
}

/**
 * An existing policy as the edit form reads it.
 *
 * The cap is turned back into a number because the form's input holds a number
 * and compares against one; an unset cap stays null. Departments become bare ids
 * because that is what the multi-select is bound to, and `Number` is applied
 * because the multi-select's options carry numeric values while `departmentIds`
 * inherits whatever the payload sent.
 */
export function policyToDraft(policy) {
  const cap = isSet(policy?.maxBalance) ? Number(policy.maxBalance) : null
  return {
    departments: (policy?.departmentIds || [])
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id)),
    max_balance: Number.isFinite(cap) ? cap : null,
    fallback_leave_type: policy?.fallbackLeaveTypeId ?? null,
    allows_auto_cto: policy?.allowsAutoCto ?? null,
  }
}

/** An empty leave-type form. `uses_balance` starts where the API default is. */
export function emptyLeaveTypeForm() {
  return {
    id: null,
    name: '',
    description: '',
    is_paid: true,
    is_picture_required: false,
    is_cto: false,
    funder: 'employer',
    is_statutory: false,
    is_convertible_to_cash: false,
    uses_balance: true,
    // False while `uses_balance` is still following `is_paid || is_cto`, which
    // is the server's own default. Once an admin moves the toggle it stops
    // following, so a deliberate "paid but no ledger" survives a later change
    // to the paid flag.
    uses_balance_touched: false,
  }
}

/** An existing type as the edit form reads it. */
export function leaveTypeToForm(type) {
  return {
    id: type.id,
    name: type.name,
    description: type.description,
    is_paid: type.isPaid,
    is_picture_required: type.isPictureRequired,
    is_cto: type.isCto,
    funder: type.funder,
    is_statutory: type.isStatutory,
    is_convertible_to_cash: type.isConvertibleToCash,
    uses_balance: type.usesBalance,
    // An existing type was saved with whatever value it holds, so the toggle is
    // no longer following the default.
    uses_balance_touched: true,
  }
}

/** What `uses_balance` defaults to while the admin has not set it themselves. */
export function defaultUsesBalance(form) {
  return Boolean(form?.is_paid || form?.is_cto)
}

/** The leave-type half of a create/update body. */
export function leaveTypePayload(form, companyId) {
  const payload = {
    name: (form.name || '').trim(),
    description: (form.description || '').trim(),
    is_paid: Boolean(form.is_paid),
    is_picture_required: Boolean(form.is_picture_required),
    is_cto: Boolean(form.is_cto),
    funder: form.funder || 'employer',
    is_statutory: Boolean(form.is_statutory),
    is_convertible_to_cash: Boolean(form.is_convertible_to_cash),
    uses_balance: Boolean(form.uses_balance),
  }
  if (companyId != null) payload.company = Number(companyId)
  return payload
}

/**
 * A policy draft as the API takes it.
 *
 * An empty scope is sent as an empty list — that *is* the company-wide scope, so
 * dropping the key would be a different request. `allows_auto_cto` passes
 * through verbatim: `null` is a documented answer here, and `Boolean(null)`
 * would file "off" on an admin's behalf.
 */
export function policyPayload(draft) {
  const cap = draft?.max_balance
  const fallback = draft?.fallback_leave_type
  return {
    departments: (Array.isArray(draft?.departments) ? draft.departments : []).map((id) =>
      Number(id),
    ),
    max_balance: isSet(cap) ? Number(cap) : null,
    fallback_leave_type: isSet(fallback) ? Number(fallback) : null,
    allows_auto_cto: draft?.allows_auto_cto ?? null,
  }
}

/**
 * Why a policy draft cannot be saved, or `null`.
 *
 * Returns a sentence, not a field name: these are raised as toasts beside a form
 * whose fields are all visible, so naming the rule beats naming the input.
 *
 * A fallback of `0` is refused along with a non-numeric one. No leave type has
 * id 0 — the backend uses it elsewhere as "no category" — and a form that
 * cleared its picker to zero should be told to choose, not have the write fail
 * on the server.
 */
export function validatePolicyDraft(draft, { leaveTypeId = null } = {}) {
  const cap = draft?.max_balance
  if (isSet(cap)) {
    const parsed = Number(cap)
    if (!Number.isFinite(parsed)) {
      return 'Enter the maximum balance as a number of days, or leave it blank for no cap.'
    }
    if (parsed < 0) return 'A maximum balance must be 0 days or more.'
  }

  const fallback = draft?.fallback_leave_type
  if (isSet(fallback)) {
    const parsed = Number(fallback)
    if (!Number.isFinite(parsed) || parsed <= 0) return 'Choose a leave type for the fallback.'
    if (sameId(fallback, leaveTypeId)) return 'A leave type cannot fall back to itself.'
  }

  return null
}

/**
 * The existing policy a draft would collide with, or `null`.
 *
 * `ignoreId` is what makes this usable from an edit form: without it the row
 * being edited is its own conflict, and every save would be refused by the
 * courtesy check before the request was even made.
 *
 * A company-wide draft competes only with the existing company-wide row, and a
 * company-wide row never blocks a department draft — the department row is an
 * override of that baseline, which is exactly what the API allows beside it.
 */
export function findScopeConflict(draft, policies = [], ignoreId = null) {
  const rows = (Array.isArray(policies) ? policies : []).filter(
    (policy) => policy && !(ignoreId != null && sameId(policy.id, ignoreId)),
  )

  const wanted = (Array.isArray(draft?.departments) ? draft.departments : []).map(String)

  if (!wanted.length) {
    return rows.find((policy) => policy.companyWide) || null
  }
  return (
    rows.find(
      (policy) =>
        !policy.companyWide &&
        (policy.departmentIds || []).some((id) => wanted.includes(String(id))),
    ) || null
  )
}

/** Why a draft lost the scope check, said once so every caller says it the same. */
export function scopeConflictMessage(conflict) {
  return `${policyScopeLabel(conflict)} already has a policy for this leave type. A department can hold only one policy per leave type — edit the existing one instead.`
}
